import { describe, expect, it, vi } from "vitest";
import {
  CHAT_CLIENT_ERRORS,
  createChatStore,
  retryableReplyId,
  toRequestMessages,
  type ChatEntry,
  type ChatFetch,
} from "./conversation";
import { CHAT_MAX_MESSAGES, CHAT_MAX_TOTAL_CHARS } from "./limits";
import { encodeSseEvent, type ChatStreamEvent } from "./sse";

/** A 200 SSE response streaming `events`. */
function sseResponse(events: ChatStreamEvent[]): Response {
  return new Response(events.map(encodeSseEvent).join(""), {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

/** The text of every entry, with its role and status. */
function transcript(entries: readonly ChatEntry[]) {
  return entries.map(({ role, parts, status, error }) => ({
    role,
    text: parts.join(""),
    status,
    ...(error ? { error } : {}),
  }));
}

describe("createChatStore", () => {
  it("starts empty, on the server too", () => {
    const store = createChatStore({ fetch: vi.fn() });
    expect(store.getSnapshot()).toEqual({ entries: [], pending: false });
    expect(store.getServerSnapshot()).toEqual({ entries: [], pending: false });
  });

  it("posts the conversation as JSON and streams the reply chunk by chunk", async () => {
    const fetch = vi.fn(async () =>
      sseResponse([
        { type: "chunk", text: "Hello, " },
        { type: "chunk", text: "traveller." },
        { type: "done" },
      ]),
    );
    const store = createChatStore({ fetch });
    const parts: string[][] = [];
    store.subscribe(() => {
      const reply = store.getSnapshot().entries[1];
      if (reply) parts.push([...reply.parts]);
    });

    await store.send("  What have you built?  ");

    expect(fetch).toHaveBeenCalledOnce();
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/chat");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [{ role: "user", content: "What have you built?" }],
    });
    expect(parts).toContainEqual(["Hello, "]);
    expect(transcript(store.getSnapshot().entries)).toEqual([
      { role: "user", text: "What have you built?", status: "complete" },
      { role: "assistant", text: "Hello, traveller.", status: "complete" },
    ]);
    expect(store.getSnapshot().pending).toBe(false);
  });

  it("sends earlier answers as history, leaving out failed replies", async () => {
    const replies = [
      sseResponse([{ type: "chunk", text: "First" }, { type: "done" }]),
      sseResponse([
        { type: "chunk", text: "Oops" },
        { type: "error", message: "Agent down" },
      ]),
      sseResponse([{ type: "chunk", text: "Third" }, { type: "done" }]),
    ];
    const fetch = vi.fn(async () => replies.shift()!);
    const store = createChatStore({ fetch });

    await store.send("one");
    await store.send("two");
    await store.send("three");

    const body = JSON.parse(
      String((fetch.mock.calls[2] as unknown as [string, RequestInit])[1].body),
    );
    expect(body.messages).toEqual([
      { role: "user", content: "one" },
      { role: "assistant", content: "First" },
      { role: "user", content: "two" },
      { role: "user", content: "three" },
    ]);
  });

  it("marks a reply failed with the route's error event message, keeping its text", async () => {
    const store = createChatStore({
      fetch: async () =>
        sseResponse([
          { type: "chunk", text: "Partial" },
          { type: "error", message: "Try later." },
        ]),
    });
    await store.send("hi");
    expect(transcript(store.getSnapshot().entries)[1]).toEqual({
      role: "assistant",
      text: "Partial",
      status: "error",
      error: "Try later.",
    });
    expect(store.getSnapshot().pending).toBe(false);
  });

  it("keeps a reply's related pages on it and never sends them back", async () => {
    const sources = [
      { kind: "project", title: "Code Factory", href: "/projects/code-factory" },
      { kind: "source", title: "Skill map", href: "/about#skills" },
    ] as const;
    const replies = [
      sseResponse([
        { type: "chunk", text: "See these." },
        { type: "sources", sources: [...sources] },
        { type: "done" },
      ]),
      sseResponse([{ type: "chunk", text: "Sure." }, { type: "done" }]),
    ];
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () =>
      replies.shift()!,
    );
    const store = createChatStore({ fetch });

    await store.send("What have you built?");
    expect(store.getSnapshot().entries[1]).toMatchObject({
      role: "assistant",
      status: "complete",
      sources,
    });

    await store.send("Tell me more");
    const body = String(fetch.mock.calls[1]?.[1].body);
    expect(body).not.toContain("sources");
    expect(body).not.toContain("/projects/code-factory");
    expect(JSON.parse(body)).toEqual({
      messages: [
        { role: "user", content: "What have you built?" },
        { role: "assistant", content: "See these." },
        { role: "user", content: "Tell me more" },
      ],
    });
    expect(store.getSnapshot().entries[3]?.sources).toBeUndefined();
  });

  it("drops related pages that are not site-relative links", async () => {
    const store = createChatStore({
      fetch: async () =>
        new Response(
          'event: chunk\ndata: {"text":"Hi"}\n\n' +
            'event: sources\ndata: {"sources":[{"kind":"project","title":"Evil","href":"https://evil.example"},' +
            '{"kind":"project","title":"Good","href":"/projects/good"}]}\n\n' +
            "event: done\ndata: {}\n\n",
          { status: 200, headers: { "Content-Type": "text/event-stream" } },
        ),
    });
    await store.send("hi");
    expect(store.getSnapshot().entries[1]?.sources).toEqual([
      { kind: "project", title: "Good", href: "/projects/good" },
    ]);
  });

  it("reports a stream that ends without done as interrupted", async () => {
    const store = createChatStore({
      fetch: async () => sseResponse([{ type: "chunk", text: "Half" }]),
    });
    await store.send("hi");
    expect(store.getSnapshot().entries[1]).toMatchObject({
      status: "error",
      error: CHAT_CLIENT_ERRORS.interrupted,
    });
  });

  it("shows the route's refusal message, or a generic one", async () => {
    const refused = createChatStore({
      fetch: async () => Response.json({ error: "Send at least one message" }, { status: 400 }),
    });
    await refused.send("hi");
    expect(refused.getSnapshot().entries[1]?.error).toBe("Send at least one message");

    const broken = createChatStore({
      fetch: async () => new Response("<html>Bad gateway</html>", { status: 502 }),
    });
    await broken.send("hi");
    expect(broken.getSnapshot().entries[1]?.error).toBe(CHAT_CLIENT_ERRORS.failed);
  });

  it("never rejects when the network fails", async () => {
    const store = createChatStore({
      fetch: async () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await expect(store.send("hi")).resolves.toBeUndefined();
    expect(store.getSnapshot().entries[1]).toMatchObject({
      status: "error",
      error: CHAT_CLIENT_ERRORS.network,
    });
  });

  it("ignores empty messages and messages sent while a reply is pending", async () => {
    let finish: (response: Response) => void = () => {};
    const fetch = vi.fn(() => new Promise<Response>((resolve) => (finish = resolve)));
    const store = createChatStore({ fetch });

    await store.send("   ");
    expect(fetch).not.toHaveBeenCalled();

    const first = store.send("hi");
    expect(store.getSnapshot().pending).toBe(true);
    await store.send("again");
    expect(fetch).toHaveBeenCalledOnce();

    finish(sseResponse([{ type: "done" }]));
    await first;
    expect(store.getSnapshot().pending).toBe(false);
  });

  it("stop keeps what arrived and ends the pending reply", async () => {
    let finish: (response: Response) => void = () => {};
    const store = createChatStore({
      fetch: (_url, init) =>
        new Promise<Response>((resolve, reject) => {
          finish = resolve;
          init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        }),
    });
    const sending = store.send("hi");
    store.stop();
    await sending;
    expect(transcript(store.getSnapshot().entries)).toEqual([
      { role: "user", text: "hi", status: "complete" },
      { role: "assistant", text: "", status: "complete" },
    ]);
    expect(store.getSnapshot().entries[1]?.stopped).toBe(true);
    expect(store.getSnapshot().pending).toBe(false);
    finish(sseResponse([{ type: "done" }]));
  });

  it("stop keeps the words that arrived, marked as stopped, and allows a new message", async () => {
    let push: (text: string) => void = () => {};
    const fetch = vi.fn<ChatFetch>(async (_url, init) => {
      if (fetch.mock.calls.length > 1) {
        return sseResponse([{ type: "chunk", text: "Second." }, { type: "done" }]);
      }
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          push = (text) =>
            controller.enqueue(encoder.encode(encodeSseEvent({ type: "chunk", text })));
          init.signal?.addEventListener("abort", () =>
            controller.error(new DOMException("", "AbortError")),
          );
        },
      });
      return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    });
    const store = createChatStore({ fetch });
    const sending = store.send("hi");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
    push("Half ");
    await vi.waitFor(() => expect(store.getSnapshot().entries[1]?.parts).toEqual(["Half "]));
    store.stop();
    await sending;
    expect(store.getSnapshot().entries[1]).toMatchObject({ status: "complete", stopped: true });
    expect(store.getSnapshot().pending).toBe(false);

    await store.send("again");
    expect(transcript(store.getSnapshot().entries).map((entry) => entry.text)).toEqual([
      "hi",
      "Half ",
      "again",
      "Second.",
    ]);
  });

  it("retry replaces the failed reply and asks the same question again", async () => {
    const fetch = vi.fn<ChatFetch>(async (): Promise<Response> =>
      fetch.mock.calls.length === 1
        ? sseResponse([
            { type: "chunk", text: "Oops" },
            { type: "error", message: "Broke." },
          ])
        : sseResponse([{ type: "chunk", text: "Answer." }, { type: "done" }]),
    );
    const store = createChatStore({ fetch });
    await store.send("hi");
    expect(retryableReplyId(store.getSnapshot())).toBe(store.getSnapshot().entries[1]?.id);

    await store.retry();
    expect(transcript(store.getSnapshot().entries)).toEqual([
      { role: "user", text: "hi", status: "complete" },
      { role: "assistant", text: "Answer.", status: "complete" },
    ]);
    expect(retryableReplyId(store.getSnapshot())).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
    const [, init] = fetch.mock.calls[1]!;
    expect(JSON.parse(String(init.body))).toEqual({ messages: [{ role: "user", content: "hi" }] });
  });

  it("retry does nothing unless the newest reply failed and nothing is pending", async () => {
    const fetch = vi.fn<ChatFetch>(async () =>
      sseResponse([{ type: "chunk", text: "Fine." }, { type: "done" }]),
    );
    const store = createChatStore({ fetch });
    await store.retry();
    await store.send("hi");
    await store.retry();
    expect(fetch).toHaveBeenCalledOnce();
    expect(retryableReplyId(store.getSnapshot())).toBeUndefined();
  });

  it("counts message length like the route: in code points, so emoji are not refused", async () => {
    const fetch = vi.fn<ChatFetch>(async () => sseResponse([{ type: "done" }]));
    const store = createChatStore({ fetch });
    await store.send("🙂".repeat(1001));
    expect(fetch).not.toHaveBeenCalled();
    await store.send("🙂".repeat(1000));
    expect(fetch).toHaveBeenCalledOnce();
    const [, init] = fetch.mock.calls[0]!;
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [{ role: "user", content: "🙂".repeat(1000) }],
    });
  });

  it("persists nothing in browser storage", async () => {
    const store = createChatStore({
      fetch: async () => sseResponse([{ type: "chunk", text: "Hi" }, { type: "done" }]),
    });
    await store.send("hello");
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(document.cookie).toBe("");
  });
});

describe("toRequestMessages", () => {
  it("sends only role and content, never a reply's sources", () => {
    const entries: ChatEntry[] = [
      { id: "1", role: "user", parts: ["Hi"], status: "complete" },
      {
        id: "2",
        role: "assistant",
        parts: ["Hello"],
        status: "complete",
        sources: [{ kind: "project", title: "P", href: "/projects/p" }],
      },
    ];
    expect(toRequestMessages(entries)).toEqual([
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello" },
    ]);
  });

  /** A complete entry. */
  const entry = (index: number, content: string): ChatEntry => ({
    id: `e${index}`,
    role: index % 2 === 0 ? "user" : "assistant",
    parts: [content],
    status: "complete",
  });

  it("keeps the newest messages within the message limit", () => {
    const entries = Array.from({ length: CHAT_MAX_MESSAGES + 5 }, (_, i) => entry(i, `m${i}`));
    const messages = toRequestMessages(entries);
    expect(messages).toHaveLength(CHAT_MAX_MESSAGES);
    expect(messages.at(-1)?.content).toBe(`m${CHAT_MAX_MESSAGES + 4}`);
  });

  it("keeps the newest messages within the total length limit", () => {
    const long = "x".repeat(900);
    const entries = Array.from({ length: 15 }, (_, i) => entry(i, long));
    const messages = toRequestMessages(entries);
    const total = messages.reduce((sum, message) => sum + message.content.length, 0);
    expect(total).toBeLessThanOrEqual(CHAT_MAX_TOTAL_CHARS);
    expect(messages.length).toBe(Math.floor(CHAT_MAX_TOTAL_CHARS / 900));
  });
});
