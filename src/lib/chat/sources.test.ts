import { describe, expect, it } from "vitest";
import { CHAT_MAX_SOURCES, isSiteRelativeHref, sanitizeChatSources, toChatSource } from "./sources";
import { CHAT_STREAM_ERROR_FALLBACK, parseChatStream, type ChatStreamEvent } from "./sse";

/** Unit tests for chat source validation and the browser stream parser (#58). */

/** A readable byte stream of the given text. */
function streamOf(text: string): ReadableStream<Uint8Array> {
  return new Response(text).body!;
}

/** Collects every event the browser parser yields. */
async function collect(text: string): Promise<ChatStreamEvent[]> {
  const events: ChatStreamEvent[] = [];
  for await (const event of parseChatStream(streamOf(text))) events.push(event);
  return events;
}

describe("isSiteRelativeHref", () => {
  it.each([
    "/",
    "/projects/code-factory",
    "/experience#quest-role-bigpanda",
    "/about?skill=react#skills",
  ])("accepts %s", (href) => expect(isSiteRelativeHref(href)).toBe(true));

  it.each([
    "",
    "projects",
    "#skills",
    "?q=1",
    "//evil.example",
    "///evil.example",
    "/\\evil.example",
    "\\\\evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    " /projects",
    "/pro jects",
    "/\n/evil.example",
    "/\u0000x",
    `/${"a".repeat(250)}`,
  ])("rejects %j", (href) => expect(isSiteRelativeHref(href)).toBe(false));
});

describe("sanitizeChatSources", () => {
  it("returns an empty list for anything but an array", () => {
    for (const value of [undefined, null, "x", 1, { kind: "project" }]) {
      expect(sanitizeChatSources(value)).toEqual([]);
    }
  });

  it("drops duplicates and caps the count", () => {
    const entry = (i: number) => ({ kind: "source", title: `T${i}`, href: `/p${i}` });
    const list = [entry(0), entry(0), ...Array.from({ length: 10 }, (_, i) => entry(i + 1))];
    const result = sanitizeChatSources(list);
    expect(result).toHaveLength(CHAT_MAX_SOURCES);
    expect(new Set(result.map((s) => s.href)).size).toBe(CHAT_MAX_SOURCES);
  });

  it("strips unknown keys", () => {
    expect(toChatSource({ kind: "project", title: "A", href: "/a", onclick: "x" })).toEqual({
      kind: "project",
      title: "A",
      href: "/a",
    });
  });
});

describe("parseChatStream (browser)", () => {
  it("yields chunks, sanitized sources and done, skipping unknown and malformed events", async () => {
    const sources = [
      { kind: "project", title: "Ok", href: "/projects/ok" },
      { kind: "project", title: "Bad", href: "https://evil.example" },
    ];
    const events = await collect(
      'event: chunk\ndata: {"text":"Hi"}\n\n' +
        "event: chunk\ndata: {}\n\n" +
        "event: future\ndata: {}\n\n" +
        `event: sources\ndata: ${JSON.stringify({ sources })}\n\n` +
        "event: done\ndata: {}\n\n",
    );
    expect(events).toEqual([
      { type: "chunk", text: "Hi" },
      { type: "sources", sources: [sources[0]] },
      { type: "done" },
    ]);
  });

  it("skips a sources event with no valid entry, and works without one", async () => {
    expect(
      await collect(
        `event: sources\ndata: ${JSON.stringify({ sources: [{ href: "//x" }] })}\n\nevent: done\ndata: {}\n\n`,
      ),
    ).toEqual([{ type: "done" }]);
    expect(await collect('event: chunk\ndata: {"text":"a"}\n\nevent: done\ndata: {}\n\n')).toEqual([
      { type: "chunk", text: "a" },
      { type: "done" },
    ]);
  });

  it("gives an error event without a message a readable fallback", async () => {
    expect(await collect("event: error\ndata: {}\n\n")).toEqual([
      { type: "error", message: CHAT_STREAM_ERROR_FALLBACK },
    ]);
    expect(await collect('event: error\ndata: {"message":"Busy"}\n\n')).toEqual([
      { type: "error", message: "Busy" },
    ]);
  });
});
