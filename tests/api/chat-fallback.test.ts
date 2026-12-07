// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { existsSync } from "node:fs";
import {
  CHAT_AGENT_ERRORS,
  CHAT_AGENT_FIRST_TEXT_TIMEOUT_MS,
  MOCK_REPLY,
  MOCK_TRIGGERS,
} from "@/lib/chat/agent";
import { CHAT_RATE_LIMITS } from "@/lib/chat/limits";
import { CHAT_MAX_SOURCES, sanitizeChatSources, type ChatSource } from "@/lib/chat/sources";
import { STATIC_NAV_SOURCES } from "@/lib/chat/static-answers";

/**
 * Route-level tests for the automatic static chatbot fallback on `POST /api/chat` (#59): each
 * switch-over path (no agent URL, agent HTTP error, network failure, timeout, an error or empty
 * reply before any text, rate limit reached), what stays as before (a failure after text), the
 * answers' related pages, and privacy (no PII in answers, only the reason kind in logs).
 */

const BASE = "http://localhost:3000";
const AGENT_URL = "https://agent.internal.example/v1/chat";
const AGENT_KEY = "sk-test-agent-key-0123456789";
/** Values that identify a visitor; they must never be logged. */
const VISITOR_IP = "203.0.113.77";
const VISITOR_AGENT = "VisitorBrowser/9.9 (marker-ua)";

/** A parsed SSE event from the response. */
interface SseEvent {
  event: string;
  data: Record<string, unknown>;
}

/** Imports the route freshly so the server config and limiter are re-read. */
async function loadRoute() {
  vi.resetModules();
  return import("@/app/api/chat/route");
}

/** A `POST /api/chat` request with a one-message conversation from the visitor. */
function ask(content: string, signal?: AbortSignal): Request {
  return new Request(new URL("/api/chat", BASE), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": VISITOR_IP,
      "user-agent": VISITOR_AGENT,
    },
    body: JSON.stringify({ messages: [{ role: "user", content }] }),
    signal,
  });
}

/** Parses a complete SSE body into its events. */
function parseSse(text: string): SseEvent[] {
  return text
    .split("\n\n")
    .filter((frame) => frame.trim() !== "")
    .map((frame) => {
      const lines = frame.split("\n");
      const event = lines.find((line) => line.startsWith("event: "))?.slice(7) ?? "message";
      const data = lines.find((line) => line.startsWith("data: "))?.slice(6) ?? "{}";
      return { event, data: JSON.parse(data) as Record<string, unknown> };
    });
}

/** Joins the text of every `chunk` event. */
function joinedText(events: SseEvent[]): string {
  return events
    .filter((e) => e.event === "chunk")
    .map((e) => e.data.text)
    .join("");
}

/** An agent SSE response built from raw frames. */
function agentResponse(frames: string[]): Response {
  return new Response(frames.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

/** Points the route at a stubbed remote agent and returns the fetch mock. */
function useRemoteAgent(respond: (init: RequestInit) => Response | Promise<Response>) {
  vi.stubEnv("CHAT_AGENT_URL", AGENT_URL);
  vi.stubEnv("CHAT_AGENT_KEY", AGENT_KEY);
  const fetchMock = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(respond(init ?? {})),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/**
 * Asserts a response is a complete static chatbot answer: chunks with text, then one valid
 * `sources` event, then `done`, and no `error`.
 *
 * @returns The events, the joined text and the sources.
 */
async function expectStaticAnswer(res: Response) {
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
  const events = parseSse(await res.text());
  expect(events.some((e) => e.event === "error")).toBe(false);
  expect(events.slice(0, -2).every((e) => e.event === "chunk")).toBe(true);
  expect(events.at(-2)?.event).toBe("sources");
  expect(events.at(-1)).toEqual({ event: "done", data: {} });
  const text = joinedText(events);
  expect(text).toMatch(/\S/);
  const sources = events.at(-2)?.data.sources as ChatSource[];
  expect(sources.length).toBeGreaterThan(0);
  expect(sources.length).toBeLessThanOrEqual(CHAT_MAX_SOURCES);
  expect(sanitizeChatSources(sources)).toEqual(sources);
  return { events, text, sources };
}

/** The app source file that serves a site-relative path (query and hash ignored). */
function pageFileFor(href: string): string {
  const path = href.split(/[?#]/)[0]!;
  if (/^\/projects\/[a-z0-9-]+$/.test(path)) return "projects/[slug]/page.tsx";
  return `${path.slice(1)}/page.tsx`;
}

let consoleSpies: MockInstance[] = [];

beforeEach(() => {
  vi.stubEnv("CHAT_AGENT_URL", "");
  vi.stubEnv("CHAT_AGENT_KEY", "");
  vi.stubEnv("CHAT_RATE_LIMIT_STORE", "memory");
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Everything written to the console during the test, as one string. */
function loggedText(): string {
  return JSON.stringify(consoleSpies.flatMap((spy) => spy.mock.calls));
}

describe("POST /api/chat static fallback: switch-over paths", () => {
  it("no agent URL: answers statically and logs only the reason", async () => {
    const { POST } = await loadRoute();
    const { text } = await expectStaticAnswer(await POST(ask("What projects has he built?")));
    expect(text).toContain("projects");
    expect(loggedText()).toContain("[chat] static fallback: no_agent");
  });

  it("agent HTTP error before any text: answers statically", async () => {
    const fetchMock = useRemoteAgent(() => new Response("upstream down", { status: 503 }));
    const { POST } = await loadRoute();
    await expectStaticAnswer(await POST(ask("Who are you?")));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(loggedText()).toContain("HTTP 503");
    expect(loggedText()).toContain("[chat] static fallback: agent_error");
  });

  it("agent network failure: answers statically", async () => {
    useRemoteAgent(() => Promise.reject(new TypeError("fetch failed")));
    const { POST } = await loadRoute();
    await expectStaticAnswer(await POST(ask("hi")));
    expect(loggedText()).toContain("[chat] static fallback: agent_error");
  });

  it("agent error event before any text: answers statically, dropping the agent's sources", async () => {
    useRemoteAgent(() =>
      agentResponse([
        `event: sources\ndata: ${JSON.stringify({ sources: [{ kind: "source", title: "Agent page", href: "/agent-only" }] })}\n\n`,
        'event: error\ndata: {"message":"Model overloaded"}\n\n',
      ]),
    );
    const { POST } = await loadRoute();
    const { sources } = await expectStaticAnswer(await POST(ask("hi")));
    expect(sources.some((s) => s.href === "/agent-only")).toBe(false);
    expect(loggedText()).toContain("[chat] static fallback: agent_error");
  });

  it("agent stream that ends before any text: answers statically", async () => {
    useRemoteAgent(() => agentResponse([": ping\n\n"]));
    const { POST } = await loadRoute();
    await expectStaticAnswer(await POST(ask("hi")));
    expect(loggedText()).toContain("[chat] static fallback: agent_error");
  });

  it("agent reply with no text at all: answers statically", async () => {
    useRemoteAgent(() =>
      agentResponse(['event: chunk\ndata: {"text":""}\n\n', "event: done\ndata: {}\n\n"]),
    );
    const { POST } = await loadRoute();
    await expectStaticAnswer(await POST(ask("hi")));
    expect(loggedText()).toContain("[chat] static fallback: agent_empty");
  });

  it("agent sends no text within the first-text time limit: aborts it and answers statically", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let agentSignal: AbortSignal | undefined;
    useRemoteAgent(
      (init) =>
        new Promise<Response>((_resolve, reject) => {
          agentSignal = init.signal ?? undefined;
          // A hung agent: answers only when the call is aborted.
          agentSignal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    );
    const { POST } = await loadRoute();
    const res = await POST(ask("What skills does he have?"));
    const body = res.text();
    await vi.advanceTimersByTimeAsync(CHAT_AGENT_FIRST_TEXT_TIMEOUT_MS);

    const { text } = await expectStaticAnswer(new Response(await body, { headers: res.headers }));
    expect(agentSignal?.aborted).toBe(true);
    expect(text).toContain("skill map");
    expect(loggedText()).toContain("[chat] agent reply failed: timeout");
    expect(loggedText()).toContain("[chat] static fallback: agent_timeout");
  });

  it("agent sends only an empty chunk, then stalls: answers statically after the first-text limit", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    let agentSignal: AbortSignal | undefined;
    useRemoteAgent((init) => {
      agentSignal = init.signal ?? undefined;
      const encoder = new TextEncoder();
      // An empty chunk, then nothing until the call is aborted.
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode('event: chunk\ndata: {"text":""}\n\n'));
          agentSignal?.addEventListener("abort", () =>
            controller.error(new DOMException("aborted", "AbortError")),
          );
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    });
    const { POST } = await loadRoute();
    const res = await POST(ask("Who are you?"));
    const body = res.text();
    await vi.advanceTimersByTimeAsync(CHAT_AGENT_FIRST_TEXT_TIMEOUT_MS);

    const { text } = await expectStaticAnswer(new Response(await body, { headers: res.headers }));
    expect(agentSignal?.aborted).toBe(true);
    expect(text).toMatch(/I'm mochk\.ai/);
    expect(loggedText()).toContain("[chat] static fallback: agent_timeout");
  });

  it("rate limit reached: answers statically and never calls the agent", async () => {
    const fetchMock = useRemoteAgent(() =>
      agentResponse([
        'event: chunk\ndata: {"text":"From the LLM"}\n\n',
        "event: done\ndata: {}\n\n",
      ]),
    );
    const { POST } = await loadRoute();
    for (let i = 0; i < CHAT_RATE_LIMITS.shortLimit; i += 1) await (await POST(ask("hi"))).text();
    expect(fetchMock).toHaveBeenCalledTimes(CHAT_RATE_LIMITS.shortLimit);

    const { text } = await expectStaticAnswer(await POST(ask("How can I get in touch?")));
    expect(text).not.toContain("From the LLM");
    expect(text).toContain("Contact page");
    expect(fetchMock).toHaveBeenCalledTimes(CHAT_RATE_LIMITS.shortLimit);
    expect(loggedText()).toContain("[chat] static fallback: rate_limited");
  });
});

describe("POST /api/chat static fallback: what does not switch", () => {
  it("a healthy agent reply is relayed, with no fallback", async () => {
    useRemoteAgent(() =>
      agentResponse([
        'event: chunk\ndata: {"text":"From the LLM"}\n\n',
        "event: done\ndata: {}\n\n",
      ]),
    );
    const { POST } = await loadRoute();
    const events = parseSse(await (await POST(ask("hi"))).text());
    expect(events).toEqual([
      { event: "chunk", data: { text: "From the LLM" } },
      { event: "done", data: {} },
    ]);
    expect(loggedText()).not.toContain("static fallback");
  });

  it("an agent failure after text keeps the error event (no splicing)", async () => {
    useRemoteAgent(() =>
      agentResponse([
        'event: chunk\ndata: {"text":"Half a"}\n\n',
        'event: error\ndata: {"message":"The agent is busy, please retry."}\n\n',
      ]),
    );
    const { POST } = await loadRoute();
    const events = parseSse(await (await POST(ask("hi"))).text());
    expect(events).toEqual([
      { event: "chunk", data: { text: "Half a" } },
      { event: "error", data: { message: "The agent is busy, please retry." } },
    ]);
    expect(loggedText()).not.toContain("static fallback");
  });

  it("an agent stream cut off after text reports an interrupted reply", async () => {
    useRemoteAgent(() => agentResponse(['event: chunk\ndata: {"text":"Half a"}\n\n']));
    const { POST } = await loadRoute();
    const events = parseSse(await (await POST(ask("hi"))).text());
    expect(events).toEqual([
      { event: "chunk", data: { text: "Half a" } },
      { event: "error", data: { message: CHAT_AGENT_ERRORS.interrupted } },
    ]);
  });

  it("the mock agent still answers its test triggers when no agent URL is set", async () => {
    const { POST } = await loadRoute();
    const failing = parseSse(await (await POST(ask(`hi ${MOCK_TRIGGERS.fail}`))).text());
    expect(failing.at(-1)).toEqual({
      event: "error",
      data: { message: CHAT_AGENT_ERRORS.mockFailure },
    });
    expect(MOCK_REPLY.startsWith(joinedText(failing))).toBe(true);
    expect(loggedText()).not.toContain("static fallback");
  });

  it("a visitor who disconnects during a static answer ends the stream quietly", async () => {
    const { POST } = await loadRoute();
    const res = await POST(ask("What projects has he built?"));
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(loggedText()).not.toContain("reply stream failed");
  });
});

describe("POST /api/chat static answers", () => {
  const questions: [string, RegExp][] = [
    ["Hello!", /I'm mochk\.ai, \w+'s AI assistant/],
    ["Who are you and what can you do?", /I'm mochk\.ai, \w+'s AI assistant on this site/],
    ["What projects has he built?", /projects from this site/],
    ["What skills does he have?", /skill map/],
    ["Tell me about his experience", /Experience page/],
    ["How do I contact him?", /Contact page/],
    ["What is the capital of France?", /only answer from what's on this site/],
  ];

  it.each(questions)("answers %j usefully, with existing related pages", async (q, expected) => {
    const { POST } = await loadRoute();
    const { text, sources } = await expectStaticAnswer(await POST(ask(q)));
    expect(text).toMatch(expected);
    for (const source of sources) {
      const file = new URL(`../../src/app/${pageFileFor(source.href)}`, import.meta.url);
      expect(existsSync(file), source.href).toBe(true);
    }
  });

  it("points contact questions to the contact page and never prints contact details", async () => {
    const { POST } = await loadRoute();
    for (const q of ["What's his email?", "Give me his phone number", "Where does he live?"]) {
      const { text, sources } = await expectStaticAnswer(await POST(ask(q)));
      expect(sources).toEqual([STATIC_NAV_SOURCES.contact]);
      expect(text).not.toMatch(/@|\+?\d[\d\s().-]{6,}\d|located in|based in/i);
    }
  });

  it("never logs the question, the answer or the visitor", async () => {
    const question = "MY-PRIVATE-QUESTION about React projects";
    useRemoteAgent(() => new Response("down", { status: 502 }));
    const { POST } = await loadRoute();
    const { text } = await expectStaticAnswer(await POST(ask(question)));

    const logs = loggedText();
    for (const value of [
      "MY-PRIVATE-QUESTION",
      text.slice(0, 40),
      VISITOR_IP,
      VISITOR_AGENT,
      AGENT_URL,
      AGENT_KEY,
    ]) {
      expect(logs).not.toContain(value);
    }
    // Only kinds are logged: the agent failure and the switch-over reason.
    const lines = consoleSpies.flatMap((spy) => spy.mock.calls.map((call) => String(call[0])));
    for (const line of lines) {
      expect(line).toMatch(
        /^\[chat\] (?:agent reply failed: HTTP 502|static fallback: agent_error|rate limit store: memory)$/,
      );
    }
  });
});
