/**
 * Limits for chat requests sent to `/api/chat` (#49). Shared by the route's validation and,
 * later, the chat UI (the composer's length counter), so both agree on the same numbers.
 * Safe to import in the browser: it holds no secrets.
 */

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

/** One message of a conversation, as sent by the browser and forwarded to the agent. */
export interface ChatMessage {
  role: ChatRole;
  content: string;
}
