/**
 * Server-sent events (SSE) helpers for the chat feature (#49, #58): encoding the events
 * `/api/chat` streams to the browser, parsing an SSE byte stream into raw events, and (for the
 * browser) turning the route's stream into typed chat events. Pure and free of secrets, so the
 * browser can reuse the parsers.
 */
import { sanitizeChatSources, type ChatSource } from "./sources";

/**
 * An event `/api/chat` streams to the browser (and the agent streams to the site): text
 * `chunk`s, then optionally one `sources` event listing related pages, then `done`; or an
 * `error` at any point instead of `done`.
 */
export type ChatStreamEvent =
  | { type: "chunk"; text: string }
  | { type: "sources"; sources: ChatSource[] }
  | { type: "done" }
  | { type: "error"; message: string };

/** Message for an `error` event that arrives without one (the route always sends one). */
export const CHAT_STREAM_ERROR_FALLBACK = "Something went wrong. Please try again.";

/** One parsed SSE event: its `event:` name (default `message`) and joined `data:` lines. */
export interface RawSseEvent {
  event: string;
  data: string;
}

/**
 * Formats a chat event as one SSE frame.
 *
 * The wire format is `event: <type>` plus one `data:` line holding JSON:
 * `chunk` carries `{ "text": "..." }`, `sources` carries `{ "sources": [{ "kind", "title",
 * "href" }] }`, `error` carries `{ "message": "..." }` and `done` carries `{}`. JSON keeps
 * newlines inside the text on a single `data:` line.
 *
 * @param event - The event to encode.
 * @returns The SSE frame, ending with the blank line that terminates it.
 */
export function encodeSseEvent(event: ChatStreamEvent): string {
  const { type, ...payload } = event;
  return `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
}

/**
 * Parses the frames of an SSE byte stream as they arrive.
 *
 * Follows the SSE spec closely enough for this contract: frames end at a blank line, `\r\n`,
 * `\r` and `\n` line endings are accepted, lines starting with `:` are comments (heartbeats)
 * and are skipped, several `data:` lines are joined with `\n`, and `id:`/`retry:` are ignored.
 * A trailing frame without its blank line is still emitted when the stream ends.
 *
 * @param stream - The response body to read.
 * @yields Each event in order.
 */
export async function* parseSseStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<RawSseEvent> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let event = "";
  let data: string[] = [];

  /** Builds the pending event, if it has data, and resets the frame state. */
  const flush = (): RawSseEvent | undefined => {
    const pending =
      data.length > 0 ? { event: event || "message", data: data.join("\n") } : undefined;
    event = "";
    data = [];
    return pending;
  };

  /** Applies one line to the frame state; returns the finished event on a blank line. */
  const processLine = (line: string): RawSseEvent | undefined => {
    if (line === "") return flush();
    if (line.startsWith(":")) return undefined;
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    // One optional space after the colon belongs to the syntax, not the value.
    const fieldValue = colon === -1 ? "" : line.slice(colon + 1).replace(/^ /, "");
    if (field === "event") event = fieldValue;
    else if (field === "data") data.push(fieldValue);
    return undefined;
  };

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      // `stream: true` keeps a multi-byte character split across reads intact.
      buffer += decoder.decode(value, { stream: true });
      // A trailing `\r` may be the first half of a `\r\n` split across reads: hold it back.
      const holdCr = buffer.endsWith("\r");
      const lines = (holdCr ? buffer.slice(0, -1) : buffer).split(/\r\n|\r|\n/);
      // Keep the last, possibly incomplete line in the buffer for the next read.
      buffer = (lines.pop() ?? "") + (holdCr ? "\r" : "");
      for (const line of lines) {
        const finished = processLine(line);
        if (finished) yield finished;
      }
    }
    buffer += decoder.decode();
    for (const line of buffer.split(/\r\n|\r|\n/)) {
      const finished = processLine(line);
      if (finished) yield finished;
    }
    const pending = flush();
    if (pending) yield pending;
  } finally {
    // Stops the underlying stream when the consumer gives up early.
    await reader.cancel().catch(() => undefined);
  }
}

/**
 * Reads the `/api/chat` response body as typed chat events, for the chat UI.
 *
 * Unknown event names are skipped (forward compatibility), and so are events whose payload is
 * not what the contract says (a `chunk` without text, for instance). A `sources` event is
 * checked again with {@link sanitizeChatSources}, so the UI only ever sees site-relative links;
 * when no valid entry is left it is skipped. A stream without `sources` simply never yields one.
 *
 * @param stream - The response body of `POST /api/chat`.
 * @yields Each chat event in order.
 */
export async function* parseChatStream(
  stream: ReadableStream<Uint8Array>,
): AsyncGenerator<ChatStreamEvent> {
  for await (const raw of parseSseStream(stream)) {
    const event = toChatStreamEvent(raw);
    if (event) yield event;
  }
}

/**
 * Maps one raw SSE event from `/api/chat` to a chat event.
 *
 * @param raw - The parsed SSE event.
 * @returns The chat event, or `undefined` when it is unknown or malformed.
 */
export function toChatStreamEvent(raw: RawSseEvent): ChatStreamEvent | undefined {
  let payload: unknown;
  try {
    payload = raw.data === "" ? {} : JSON.parse(raw.data);
  } catch {
    return undefined;
  }
  const record: Record<string, unknown> =
    typeof payload === "object" && payload !== null ? (payload as Record<string, unknown>) : {};
  switch (raw.event) {
    case "chunk":
      return typeof record.text === "string" ? { type: "chunk", text: record.text } : undefined;
    case "sources": {
      const sources = sanitizeChatSources(record.sources);
      return sources.length > 0 ? { type: "sources", sources } : undefined;
    }
    case "done":
      return { type: "done" };
    case "error":
      return {
        type: "error",
        message:
          typeof record.message === "string" && record.message.trim() !== ""
            ? record.message
            : CHAT_STREAM_ERROR_FALLBACK,
      };
    default:
      return undefined;
  }
}
