import { CHAT_MAX_MESSAGE_CHARS } from "./limits";

/**
 * The chat composer's length counter (#52). It counts exactly what `/api/chat` validates (see
 * `src/lib/chat/schema.ts`): the message after trimming surrounding whitespace, measured in Unicode
 * code points as zod measures strings (an emoji counts once, not as two UTF-16 units), against
 * {@link CHAT_MAX_MESSAGE_CHARS}. So a message the counter accepts is
 * never refused by the route for its length, and one it refuses would be. Safe in the browser.
 */

/** How many characters a message may have before the counter appears (80 % of the limit). */
export const CHAT_COUNTER_FROM_CHARS = Math.floor(CHAT_MAX_MESSAGE_CHARS * 0.8);

/** Where a draft stands against the per-message limit. */
export interface ChatMessageLength {
  /** Whether the draft is too long to send. */
  overLimit: boolean;
  /** What the counter says, or `""` while it is hidden. Plain text, also announced. */
  message: string;
}

/**
 * Formats a count with its noun, singular for one ("1 character", "12 characters").
 *
 * @param count - How many characters.
 * @returns The count and noun.
 */
function characters(count: number): string {
  return `${count} ${count === 1 ? "character" : "characters"}`;
}

/**
 * Counts a message's characters as the route does: trimmed, in Unicode code points.
 *
 * @param text - The message, untrimmed.
 * @returns Its length in code points after trimming.
 */
export function chatMessageLength(text: string): number {
  return Array.from(text.trim()).length;
}

/**
 * Measures a draft against the per-message limit, the same way the route does.
 *
 * @param draft - What the visitor has typed, untrimmed.
 * @returns Whether to refuse the draft, and the counter's text (empty while it is hidden).
 */
export function measureChatMessage(draft: string): ChatMessageLength {
  const count = chatMessageLength(draft);
  const overLimit = count > CHAT_MAX_MESSAGE_CHARS;
  const nearLimit = count >= CHAT_COUNTER_FROM_CHARS;
  let message = "";
  if (overLimit) {
    message = `${characters(count - CHAT_MAX_MESSAGE_CHARS)} too many. Messages can be up to ${CHAT_MAX_MESSAGE_CHARS} characters, so shorten this one to send it.`;
  } else if (nearLimit) {
    message = `${characters(CHAT_MAX_MESSAGE_CHARS - count)} left`;
  }
  return { overLimit, message };
}

/**
 * Cuts a message to the per-message limit, counting code points as the route does, so no emoji
 * is split in half. A message that fits is returned as is.
 *
 * @param text - A trimmed message.
 * @returns The message, at most {@link CHAT_MAX_MESSAGE_CHARS} code points long.
 */
export function truncateChatMessage(text: string): string {
  if (chatMessageLength(text) <= CHAT_MAX_MESSAGE_CHARS) return text;
  return Array.from(text).slice(0, CHAT_MAX_MESSAGE_CHARS).join("");
}
