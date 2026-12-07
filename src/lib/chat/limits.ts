/**
 * Limits for chat requests sent to `/api/chat` (#49). Shared by the route's validation and,
 * later, the chat UI (the composer's length counter), so both agree on the same numbers.
 * Safe to import in the browser: it holds no secrets.
 */
import type { ChatSource } from "./sources";

/** Most characters allowed in one message (after trimming surrounding whitespace). */
export const CHAT_MAX_MESSAGE_CHARS = 1000;

/** Most messages (the visitor's and the assistant's together) sent in one request. */
export const CHAT_MAX_MESSAGES = 20;

/** Most characters allowed across every message in one request. */
export const CHAT_MAX_TOTAL_CHARS = 8000;

/**
 * Largest request body accepted, in bytes. Generous enough for {@link CHAT_MAX_TOTAL_CHARS}
 * of multi-byte text plus JSON overhead; anything bigger is refused before it is parsed.
 */
export const CHAT_MAX_BODY_BYTES = 64 * 1024;

/** Roles the browser may send. `system` and anything else are refused. */
export const CHAT_ROLES = ["user", "assistant"] as const;

/** Who wrote a chat message. */
export type ChatRole = (typeof CHAT_ROLES)[number];

/**
 * One message of a conversation, as sent by the browser and forwarded to the agent.
 *
 * `sources` holds the related pages of an assistant reply (#58), for the chat UI to show under
 * it. It is display-only: the route strips it from requests, so it never reaches the agent and
 * the browser need not send it back.
 */
export interface ChatMessage {
  role: ChatRole;
  content: string;
  /** Related pages of an assistant reply, from the stream's `sources` event. */
  sources?: ChatSource[];
}

/**
 * Per-visitor rate limits on `/api/chat` (#50, #59): a short window and a daily cap, each with
 * two levels.
 *
 * - **Soft limits** (`shortLimit`, `dailyLimit`) protect the LLM budget: over one, the visitor's
 *   messages are answered by the built-in static chatbot instead of the chatbot agent (#59), so
 *   the visitor still gets a reply and the agent is never called.
 * - **Hard ceilings** (`shortCeiling`, `dailyCeiling`) stop abusive volume: over one, the route
 *   answers `429`. They sit far above the soft limits (six times the short window, ten times the
 *   day), at a rate no person typing into a chat box reaches: one message a second for a whole
 *   minute, or a thousand in a day. They only exist so a script cannot use the static chatbot as a
 *   free CPU sink.
 *
 * The chatbot agent enforces its own, stricter limits too.
 */
export const CHAT_RATE_LIMITS = {
  /** Messages per visitor in one short window answered by the agent; more get static answers. */
  shortLimit: 10,
  /** Messages per visitor in one short window before the route answers `429`. */
  shortCeiling: 60,
  /** Length of the short window in ms (fixed windows aligned to the clock). */
  shortWindowMs: 60 * 1000,
  /** Messages per visitor per UTC day answered by the agent; more get static answers. */
  dailyLimit: 100,
  /** Messages per visitor per UTC day before the route answers `429`. */
  dailyCeiling: 1000,
} as const;

/** Which limit was reached: the short window or the daily cap. */
export type ChatRateLimitScope = "short" | "daily";

/**
 * Messages for a `429` (a hard ceiling was reached), by the limit. They never mention the
 * visitor.
 */
export const CHAT_RATE_LIMIT_ERRORS: Record<ChatRateLimitScope, string> = {
  short: "You're sending messages quickly. Please wait a moment and try again.",
  daily: "You've reached today's message limit. Please come back tomorrow.",
};

/**
 * JSON body of a `429` from `/api/chat`. `retryAfterSeconds` matches the `Retry-After` header,
 * so the chat UI can say when the visitor may try again without reading headers.
 */
export interface ChatRateLimitedBody {
  error: string;
  limit: ChatRateLimitScope;
  retryAfterSeconds: number;
}
