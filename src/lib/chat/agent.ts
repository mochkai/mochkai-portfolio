import "server-only";
import { getRepository } from "@/lib/data";
import { questAnchorId } from "@/lib/experience";
import type { Experience, Project } from "@/lib/schemas";
import { SKILLS_HREF } from "@/lib/skill-preview";
import type { ChatMessage } from "./limits";
import { sanitizeChatSources, type ChatSource } from "./sources";
import { parseSseStream, type ChatStreamEvent } from "./sse";

/**
 * The chat agent adapter (#49): the one module that knows how to talk to the chatbot agent.
 *
 * When `CHAT_AGENT_URL` is set, {@link getChatAgent} returns an agent that calls it with the
 * proposed contract documented in the README ("Chat agent contract"). Without it, a built-in
 * mock agent answers instead; the route only uses the mock for messages carrying one of the
 * {@link MOCK_TRIGGERS} (tests and local development) and otherwise answers with the static
 * chatbot (`static-bot.ts`, #59). When the agent project publishes its final contract, only this
 * module needs to change. The URL and key never leave this module: they are not logged and no
 * event built here contains them.
 */

/** Streams the assistant's reply to a conversation. */
export interface ChatAgent {
  /** `"mock"` for the built-in stand-in, `"remote"` for the configured agent service. */
  readonly kind: "mock" | "remote";
  /**
   * Streams the reply. The stream always ends with exactly one `done` or `error` event, unless
   * `signal` aborts first (the visitor went away), in which case it just stops.
   *
   * @param messages - The validated conversation, ending with the visitor's message.
   * @param signal - Aborts the reply, e.g. when the visitor disconnects.
   */
  stream(messages: ChatMessage[], signal: AbortSignal): AsyncGenerator<ChatStreamEvent>;
}

/** Server-only settings for the remote agent. */
export interface ChatAgentSettings {
  /** The agent's SSE endpoint. Unset means "use the mock agent". */
  url?: string;
  /** Optional bearer token sent as `Authorization: Bearer <key>`. */
  key?: string;
  /** Overall time limit for one reply, in milliseconds. */
  timeoutMs?: number;
  /** Time limit for the first text (`chunk` event) of a reply, in milliseconds. */
  firstTextTimeoutMs?: number;
}

/** Default overall time limit for one reply from the remote agent. */
export const CHAT_AGENT_TIMEOUT_MS = 60_000;

/**
 * Default time limit for the remote agent's first text. A reply with no text by then times out,
 * and the route answers with the static chatbot instead (#59), so the visitor is not left
 * waiting for the full {@link CHAT_AGENT_TIMEOUT_MS}.
 */
export const CHAT_AGENT_FIRST_TEXT_TIMEOUT_MS = 15_000;

/** Short, readable messages for `error` events. None of them names the agent's URL or key. */
export const CHAT_AGENT_ERRORS = {
  unavailable: "The assistant is unavailable right now. Please try again in a moment.",
  timeout: "The assistant took too long to answer. Please try again.",
  interrupted: "The reply was interrupted. Please try again.",
  mockFailure: "The assistant ran into a problem (mock failure mode). Please try again.",
} as const;

/** Longest agent-supplied error message passed on to the visitor. */
const MAX_AGENT_ERROR_CHARS = 200;

/**
 * Phrases that switch the mock agent into a test mode when they appear anywhere in the latest
 * user message. Only the mock agent reacts to them; a real agent just sees the text.
 * - `slow`: the same reply, one word about every {@link MOCK_DELAYS_MS.slow} ms (for "stop").
 * - `fail`: a couple of words, then an `error` event and no `done` (for "error and retry").
 */
export const MOCK_TRIGGERS = {
  slow: "[mock:slow]",
  fail: "[mock:fail]",
} as const;

/** Delay between mock chunks, in milliseconds, per mode. */
export const MOCK_DELAYS_MS = { normal: 30, slow: 400 } as const;

/** The mock agent's canned, on-brand reply. No contact details or location, ever. */
export const MOCK_REPLY =
  "Greetings, traveller! I'm the stand-in guide for this portfolio. The real assistant hasn't " +
  "joined the party yet, so I can't answer questions about Thiago's work, skills or projects " +
  "just yet. Until then, the Projects, Experience and About pages hold the full quest log.";

/** How many mock words are sent before the failure mode raises its error. */
const MOCK_WORDS_BEFORE_FAILURE = 3;

/** How many featured projects the mock agent lists as related pages. */
export const MOCK_SOURCE_PROJECTS = 2;

/** The title of the mock agent's related link to the About page's skill map. */
export const MOCK_SKILLS_SOURCE_TITLE = "Skill map";

/**
 * Returns the chat agent for the given settings: the remote agent when a URL is configured,
 * otherwise the mock agent.
 *
 * @param settings - Server-only agent settings (usually from the server config).
 * @returns The agent to stream replies from.
 */
export function getChatAgent(settings: ChatAgentSettings): ChatAgent {
  const {
    url,
    key,
    timeoutMs = CHAT_AGENT_TIMEOUT_MS,
    firstTextTimeoutMs = CHAT_AGENT_FIRST_TEXT_TIMEOUT_MS,
  } = settings;
  if (!url) return { kind: "mock", stream: streamMockReply };
  return {
    kind: "remote",
    stream: (messages, signal) =>
      streamRemoteReply({ url, key, timeoutMs, firstTextTimeoutMs }, messages, signal),
  };
}

/**
 * Tells whether the latest user message asks for one of the mock agent's test modes
 * ({@link MOCK_TRIGGERS}).
 *
 * @param messages - The validated conversation.
 * @returns Whether `[mock:slow]` or `[mock:fail]` appears in the latest user message.
 */
export function hasMockTrigger(messages: readonly ChatMessage[]): boolean {
  const latest = messages.findLast((message) => message.role === "user")?.content ?? "";
  return Object.values(MOCK_TRIGGERS).some((trigger) => latest.includes(trigger));
}

/**
 * Builds the mock agent's related pages from real site content: the first
 * {@link MOCK_SOURCE_PROJECTS} featured projects (`/projects/<slug>`), the first featured role
 * (`/experience#quest-role-<id>`, the anchor that opens that role) and the About page's skill
 * map (`/about#skills`). Every link is one the site serves.
 *
 * @param projects - Projects in display order.
 * @param experience - Roles in display order.
 * @returns The sources, already passed through {@link sanitizeChatSources}.
 */
export function buildMockSources(
  projects: readonly Pick<Project, "slug" | "title" | "featured">[],
  experience: readonly Pick<Experience, "id" | "role" | "company" | "featured">[],
): ChatSource[] {
  const sources: ChatSource[] = projects
    .filter((project) => project.featured)
    .slice(0, MOCK_SOURCE_PROJECTS)
    .map((project) => ({
      kind: "project",
      title: project.title,
      href: `/projects/${project.slug}`,
    }));
  const role = experience.find((entry) => entry.featured) ?? experience[0];
  if (role) {
    sources.push({
      kind: "experience",
      title: `${role.role}, ${role.company}`,
      href: `/experience#${questAnchorId(role.id)}`,
    });
  }
  sources.push({ kind: "source", title: MOCK_SKILLS_SOURCE_TITLE, href: SKILLS_HREF });
  return sanitizeChatSources(sources);
}

/**
 * Loads the mock agent's related pages from the content repository.
 *
 * @returns The sources, or an empty list when the content cannot be read (logged by error kind
 * only; the reply itself still completes).
 */
async function loadMockSources(): Promise<ChatSource[]> {
  try {
    const repository = getRepository();
    const [projects, experience] = await Promise.all([
      repository.getProjects(),
      repository.getExperience(),
    ]);
    return buildMockSources(projects, experience);
  } catch (error) {
    console.warn(`[chat] mock sources unavailable (${errorName(error)})`);
    return [];
  }
}

/**
 * The mock agent: streams {@link MOCK_REPLY} word by word, honouring {@link MOCK_TRIGGERS},
 * then a `sources` event with real related pages (see {@link buildMockSources}).
 *
 * @param messages - The conversation; only the latest user message is read, for triggers.
 * @param signal - Stops the reply early.
 * @yields Chunks, then `sources` and `done` (or `error`, without sources, in failure mode).
 */
async function* streamMockReply(
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const latest = messages.findLast((message) => message.role === "user")?.content ?? "";
  const slow = latest.includes(MOCK_TRIGGERS.slow);
  const fail = latest.includes(MOCK_TRIGGERS.fail);
  const delay = slow ? MOCK_DELAYS_MS.slow : MOCK_DELAYS_MS.normal;
  // Words keep their trailing space so the chunks join back into the exact reply.
  const words = MOCK_REPLY.match(/\S+\s*/g) ?? [];

  for (const [index, word] of words.entries()) {
    if (fail && index === MOCK_WORDS_BEFORE_FAILURE) {
      yield { type: "error", message: CHAT_AGENT_ERRORS.mockFailure };
      return;
    }
    if (!(await sleep(delay, signal))) return;
    yield { type: "chunk", text: word };
  }
  const sources = await loadMockSources();
  if (signal.aborted) return;
  if (sources.length > 0) yield { type: "sources", sources };
  yield { type: "done" };
}

/**
 * The remote agent: posts the conversation to the agent's SSE endpoint and maps its events.
 *
 * Any failure (network error, non-2xx status, wrong content type, malformed event, timeout,
 * no text within the first-text time limit, or a stream that ends without `done`) becomes one
 * `error` event with a generic message and a
 * server log line that names only the kind of failure, never the URL, key or message content.
 *
 * A `sources` event from the agent is validated ({@link sanitizeChatSources}) and held back
 * until `done`, so the browser always gets it after the text and right before `done`. If the
 * agent sends several, the last one with valid entries wins; an invalid one is dropped
 * silently and never fails the reply. A reply that ends in `error` carries no sources.
 *
 * @param settings - The agent's URL, optional key and time limits.
 * @param messages - The validated conversation.
 * @param signal - Aborts the call when the visitor goes away.
 * @yields Chunks, then optionally `sources`, then `done`; or `error`.
 */
async function* streamRemoteReply(
  settings: Required<Pick<ChatAgentSettings, "url" | "timeoutMs" | "firstTextTimeoutMs">> &
    Pick<ChatAgentSettings, "key">,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  // Cleared by the first chunk; until then, aborts the call after `firstTextTimeoutMs`.
  const firstText = new AbortController();
  const firstTextTimer = setTimeout(() => firstText.abort(), settings.firstTextTimeoutMs);
  try {
    yield* streamRemoteEvents(settings, messages, signal, firstText, firstTextTimer);
  } finally {
    clearTimeout(firstTextTimer);
  }
}

/**
 * The body of {@link streamRemoteReply}, with its first-text timer already running.
 *
 * @param settings - The agent's URL, optional key and overall time limit.
 * @param messages - The validated conversation.
 * @param signal - Aborts the call when the visitor goes away.
 * @param firstText - Aborted when no text arrived in time.
 * @param firstTextTimer - The first-text timer, cleared on the first chunk.
 * @yields Chunks, then optionally `sources`, then `done`; or `error`.
 */
async function* streamRemoteEvents(
  settings: Required<Pick<ChatAgentSettings, "url" | "timeoutMs">> & Pick<ChatAgentSettings, "key">,
  messages: ChatMessage[],
  signal: AbortSignal,
  firstText: AbortController,
  firstTextTimer: ReturnType<typeof setTimeout>,
): AsyncGenerator<ChatStreamEvent> {
  const overall = AbortSignal.timeout(settings.timeoutMs);
  const combined = AbortSignal.any([signal, overall, firstText.signal]);
  const timedOut = () => overall.aborted || firstText.signal.aborted;

  /** The `error` event for a failure, or nothing when the visitor aborted. */
  const failure = (reason: string): ChatStreamEvent | undefined => {
    if (signal.aborted) return undefined;
    console.warn(`[chat] agent reply failed: ${reason}`);
    return {
      type: "error",
      message: timedOut() ? CHAT_AGENT_ERRORS.timeout : CHAT_AGENT_ERRORS.unavailable,
    };
  };

  let response: Response;
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    };
    if (settings.key) headers.Authorization = `Bearer ${settings.key}`;
    response = await fetch(settings.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ messages }),
      signal: combined,
      cache: "no-store",
    });
  } catch (error) {
    const event = failure(timedOut() ? "timeout" : `request error (${errorName(error)})`);
    if (event) yield event;
    return;
  }

  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    const event = failure(`HTTP ${response.status}`);
    if (event) yield event;
    return;
  }
  if (!response.headers.get("content-type")?.includes("text/event-stream")) {
    await response.body.cancel().catch(() => undefined);
    const event = failure("response is not text/event-stream");
    if (event) yield event;
    return;
  }

  let sources: ChatSource[] = [];
  try {
    for await (const raw of parseSseStream(response.body)) {
      const event = toChatEvent(raw.event, raw.data, settings);
      if (event === undefined) continue;
      if (event === "malformed") {
        const failed = failure(`malformed '${raw.event}' event`);
        if (failed) yield failed;
        return;
      }
      if (event.type === "sources") {
        // Held back until `done`; an empty (all-invalid) list keeps any earlier valid one.
        if (event.sources.length > 0) sources = event.sources;
        continue;
      }
      // Only real text stops the first-text clock: an empty chunk does not count as an answer.
      if (event.type === "chunk" && event.text !== "") clearTimeout(firstTextTimer);
      if (event.type === "done" && sources.length > 0) yield { type: "sources", sources };
      yield event;
      if (event.type !== "chunk") return;
    }
  } catch (error) {
    const event = failure(timedOut() ? "timeout" : `stream error (${errorName(error)})`);
    if (event) yield event;
    return;
  }

  if (signal.aborted) return;
  console.warn("[chat] agent reply failed: stream ended without a done event");
  yield { type: "error", message: CHAT_AGENT_ERRORS.interrupted };
}

/**
 * Maps one SSE event from the agent to a chat event, per the proposed contract.
 *
 * @param name - The SSE `event:` name.
 * @param data - The SSE `data:` payload (JSON).
 * @param settings - Used to keep the URL and key out of agent-supplied error messages.
 * @returns The chat event, `undefined` for events the contract does not define (ignored for
 * forward compatibility) and for a `sources` event that is not valid JSON, or `"malformed"` for
 * another known event with an invalid payload. A `sources` event comes back with only its valid
 * entries (possibly none).
 */
function toChatEvent(
  name: string,
  data: string,
  settings: Pick<ChatAgentSettings, "url" | "key">,
): ChatStreamEvent | "malformed" | undefined {
  if (name !== "chunk" && name !== "sources" && name !== "done" && name !== "error") {
    return undefined;
  }
  let payload: unknown;
  try {
    payload = data === "" ? {} : JSON.parse(data);
  } catch {
    // Sources are optional extras: a broken one is dropped without failing the reply.
    return name === "sources" ? undefined : "malformed";
  }
  if (name === "done") return { type: "done" };
  const record = typeof payload === "object" && payload !== null ? payload : {};
  if (name === "sources") {
    const sources = "sources" in record ? record.sources : undefined;
    return { type: "sources", sources: sanitizeChatSources(sources) };
  }
  if (name === "chunk") {
    const text = "text" in record ? record.text : undefined;
    return typeof text === "string" ? { type: "chunk", text } : "malformed";
  }
  const message = "message" in record ? record.message : undefined;
  return { type: "error", message: safeAgentMessage(message, settings) };
}

/**
 * Cleans an error message supplied by the agent before it is shown to the visitor: collapses
 * whitespace and caps the length, and falls back to the generic message when it is missing or
 * mentions the agent's URL or key.
 *
 * @param message - The agent's `error` payload `message`.
 * @param settings - The agent URL and key, which must never reach the browser.
 * @returns A short, safe message.
 */
function safeAgentMessage(
  message: unknown,
  settings: Pick<ChatAgentSettings, "url" | "key">,
): string {
  if (typeof message !== "string") return CHAT_AGENT_ERRORS.unavailable;
  const clean = message.replace(/\s+/g, " ").trim().slice(0, MAX_AGENT_ERROR_CHARS);
  if (clean === "") return CHAT_AGENT_ERRORS.unavailable;
  const secrets = [settings.url, settings.key, safeHost(settings.url)].filter(
    (value): value is string => Boolean(value),
  );
  return secrets.some((secret) => clean.includes(secret)) ? CHAT_AGENT_ERRORS.unavailable : clean;
}

/**
 * Returns the host of a URL, or `undefined` when it cannot be parsed.
 *
 * @param url - The URL.
 * @returns Its host (`name[:port]`).
 */
function safeHost(url: string | undefined): string | undefined {
  try {
    return url ? new URL(url).host : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Names an error for the server log without its message, which could contain the agent's URL.
 *
 * @param error - Anything thrown.
 * @returns The error's class name, or `unknown`.
 */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "unknown";
}

/**
 * Waits `ms` milliseconds unless `signal` aborts first.
 *
 * @param ms - How long to wait.
 * @param signal - Ends the wait early.
 * @returns `true` after the full wait, `false` if aborted.
 */
function sleep(ms: number, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    /** Cancels the timer when the signal aborts. */
    function onAbort(): void {
      clearTimeout(timer);
      resolve(false);
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
