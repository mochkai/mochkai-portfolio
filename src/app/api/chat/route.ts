import { CHAT_AGENT_ERRORS } from "@/lib/chat/agent";
import {
  CHAT_MAX_BODY_BYTES,
  CHAT_RATE_LIMIT_ERRORS,
  type ChatRateLimitScope,
  type ChatRateLimitedBody,
} from "@/lib/chat/limits";
import { checkChatRateLimit } from "@/lib/chat/rate-limiter";
import { streamChatReply } from "@/lib/chat/reply";
import { CHAT_REQUEST_ERRORS, parseChatRequest } from "@/lib/chat/schema";
import { encodeSseEvent, type ChatStreamEvent } from "@/lib/chat/sse";
import { getServerConfig } from "@/lib/config/server";
import { withApiErrorHandling } from "@/lib/http/api";

/** Refusal message for requests that are not sent as JSON. */
const NOT_JSON_CONTENT_TYPE = "Content-Type must be application/json";

/** Headers for the event stream: no caching or proxy buffering, so chunks arrive as written. */
const SSE_HEADERS = {
  "Content-Type": "text/event-stream; charset=utf-8",
  "Cache-Control": "no-cache, no-store, no-transform",
  "X-Accel-Buffering": "no",
} as const;

/**
 * Streams the assistant's reply to a conversation as server-sent events (#49).
 *
 * Body: `{ "messages": [{ "role": "user" | "assistant", "content": "..." }] }`, ending with
 * the visitor's message. Invalid requests get a JSON `{ error }` with 400, 413 or 415 and the
 * agent is not called. Valid ones count towards the visitor's rate limit (#50); at a hard ceiling
 * they get `429` with `Retry-After` and a JSON `{ error, limit, retryAfterSeconds }`. Otherwise
 * `200 text/event-stream`: `chunk` events, then optionally one `sources` event listing related
 * site pages (#58), then one `done`; or an `error` event instead (see README "Chat").
 *
 * Who answers is picked automatically (#59, see `streamChatReply`): the LLM agent, or the
 * built-in static chatbot when no agent is configured, the visitor is over a soft rate limit, or
 * the agent fails or times out before sending any text.
 * Same-origin only: no CORS headers are sent.
 *
 * Nothing about the messages or the visitor is logged; a switch to the static chatbot logs only
 * its reason (for example `[chat] static fallback: agent_error`).
 */
export const POST = withApiErrorHandling(async (request: Request): Promise<Response> => {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(contentType)) {
    return chatError(415, NOT_JSON_CONTENT_TYPE);
  }

  const body = await readBodyCapped(request, CHAT_MAX_BODY_BYTES);
  if (body === undefined) return chatError(413, CHAT_REQUEST_ERRORS.tooLarge);

  const parsed = parseChatRequest(body);
  if (!parsed.ok) return chatError(parsed.status, parsed.error);

  const limit = await checkChatRateLimit(request.headers);
  if (limit.status === "blocked") return rateLimited(limit.limit, limit.retryAfterSeconds);

  const config = getServerConfig();
  const stop = new AbortController();
  const signal = AbortSignal.any([request.signal, stop.signal]);
  const events = streamChatReply({
    settings: { url: config.CHAT_AGENT_URL, key: config.CHAT_AGENT_KEY },
    messages: parsed.messages,
    signal,
    overSoftLimit: limit.status === "limited",
  });
  return new Response(toSseStream(events, stop, signal), { status: 200, headers: SSE_HEADERS });
});

/**
 * A JSON `{ error }` response for a refused chat request.
 *
 * @param status - The HTTP status (4xx).
 * @param message - A short message that never echoes the request.
 * @returns The response, marked as not cacheable.
 */
function chatError(status: number, message: string): Response {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * A `429` for a visitor at a hard ceiling, with the wait in both the `Retry-After` header and the
 * JSON body (so the chat UI can show it without reading headers).
 *
 * @param limit - Which hard ceiling was reached.
 * @param retryAfterSeconds - Whole seconds until it resets (at least 1).
 * @returns The response, marked as not cacheable.
 */
function rateLimited(limit: ChatRateLimitScope, retryAfterSeconds: number): Response {
  const body: ChatRateLimitedBody = {
    error: CHAT_RATE_LIMIT_ERRORS[limit],
    limit,
    retryAfterSeconds,
  };
  return Response.json(body, {
    status: 429,
    headers: { "Cache-Control": "no-store", "Retry-After": String(retryAfterSeconds) },
  });
}

/**
 * Reads a request body as UTF-8 text, giving up once it passes `maxBytes`, so an oversized body
 * is never buffered in full (whether or not it declares a `Content-Length`).
 *
 * @param request - The incoming request.
 * @param maxBytes - The most bytes to accept.
 * @returns The body text, or `undefined` when it is too large.
 */
async function readBodyCapped(request: Request, maxBytes: number): Promise<string | undefined> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) return undefined;
  if (!request.body) return "";

  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Turns the agent's events into an SSE byte stream for the response.
 *
 * Pulls one event at a time, so the agent runs only as fast as the visitor reads. `chunk` and
 * `sources` events pass through; the stream closes after the first `done` or `error`. If the
 * agent stops without either, or throws, an `error` event is added so the browser always learns
 * how the reply ended. When the visitor disconnects, `stop` aborts the agent call.
 *
 * @param events - The agent's reply.
 * @param stop - Aborted when the response stream is cancelled or has ended.
 * @param signal - Aborted when the visitor disconnects or `stop` aborts.
 * @returns The response body.
 */
function toSseStream(
  events: AsyncGenerator<ChatStreamEvent>,
  stop: AbortController,
  signal: AbortSignal,
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  const interrupted: ChatStreamEvent = { type: "error", message: CHAT_AGENT_ERRORS.interrupted };

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      // After a disconnect there is no one to write to: end quietly.
      if (signal.aborted) return closeQuietly(controller);
      let next: IteratorResult<ChatStreamEvent>;
      try {
        next = await events.next();
      } catch (error) {
        // Log the kind of failure only; the error's message could carry request details.
        console.error(
          `[chat] reply stream failed (${error instanceof Error ? error.name : "unknown"})`,
        );
        next = { done: false, value: interrupted };
      }
      if (signal.aborted) return closeQuietly(controller);
      if (next.done) {
        controller.enqueue(encoder.encode(encodeSseEvent(interrupted)));
        controller.close();
        return;
      }
      controller.enqueue(encoder.encode(encodeSseEvent(next.value)));
      if (next.value.type === "done" || next.value.type === "error") {
        controller.close();
        stop.abort();
        await events.return(undefined).catch(() => undefined);
      }
    },
    async cancel() {
      stop.abort();
      await events.return(undefined).catch(() => undefined);
    },
  });
}

/**
 * Closes a stream that may already be cancelled or closed, where `close()` would throw.
 *
 * @param controller - The stream's controller.
 */
function closeQuietly(controller: ReadableStreamDefaultController<Uint8Array>): void {
  try {
    controller.close();
  } catch {
    // Already cancelled by the visitor disconnecting: nothing left to close.
  }
}
