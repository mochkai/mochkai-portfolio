import { z } from "zod";
import {
  CHAT_MAX_BODY_BYTES,
  CHAT_MAX_MESSAGE_CHARS,
  CHAT_MAX_MESSAGES,
  CHAT_MAX_TOTAL_CHARS,
  CHAT_ROLES,
  type ChatMessage,
} from "./limits";

/** Error messages for refused chat requests. They never echo the visitor's input. */
export const CHAT_REQUEST_ERRORS = {
  tooLarge: "Request is too large",
  notJson: "Request body must be JSON",
  shape:
    'Request must be a JSON object like { "messages": [{ "role": "user", "content": "..." }] }',
  empty: "Send at least one message",
  tooMany: `Too many messages: send at most ${CHAT_MAX_MESSAGES}`,
  role: "Each message's role must be 'user' or 'assistant'",
  emptyMessage: "Messages can't be empty",
  messageTooLong: `Each message can be at most ${CHAT_MAX_MESSAGE_CHARS} characters`,
  totalTooLong: `Conversation is too long: at most ${CHAT_MAX_TOTAL_CHARS} characters in total`,
  lastNotUser: "The last message must be from the user",
} as const;

/** Outcome of {@link parseChatRequest}: the clean messages, or a status and safe message. */
export type ChatRequestResult =
  { ok: true; messages: ChatMessage[] } | { ok: false; status: 400 | 413; error: string };

// Stage 1: the envelope and message count, checked before any message is looked at so the
// count error is reported consistently.
const envelopeSchema = z.object({
  messages: z
    .array(z.unknown(), { error: CHAT_REQUEST_ERRORS.shape })
    .min(1, { error: CHAT_REQUEST_ERRORS.empty })
    .max(CHAT_MAX_MESSAGES, { error: CHAT_REQUEST_ERRORS.tooMany }),
});

// Stage 2: one message. Unknown keys are stripped, so only role and content reach the agent.
const messageSchema = z.object(
  {
    role: z.enum(CHAT_ROLES, { error: CHAT_REQUEST_ERRORS.role }),
    content: z
      .string({ error: CHAT_REQUEST_ERRORS.emptyMessage })
      .trim()
      .min(1, { error: CHAT_REQUEST_ERRORS.emptyMessage })
      .max(CHAT_MAX_MESSAGE_CHARS, { error: CHAT_REQUEST_ERRORS.messageTooLong }),
  },
  { error: CHAT_REQUEST_ERRORS.shape },
);

/**
 * Validates a raw `/api/chat` request body.
 *
 * Checks, in order: body size in bytes, JSON syntax, the `{ messages: [...] }` envelope, the
 * message count, each message's role and length, the total length and that the last message is
 * the visitor's. Content is trimmed. Nothing from the input is echoed in the error messages.
 *
 * @param rawBody - The request body as text.
 * @returns The cleaned messages, or a 400/413 status with a short error message.
 */
export function parseChatRequest(rawBody: string): ChatRequestResult {
  if (new TextEncoder().encode(rawBody).byteLength > CHAT_MAX_BODY_BYTES) {
    return { ok: false, status: 413, error: CHAT_REQUEST_ERRORS.tooLarge };
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return { ok: false, status: 400, error: CHAT_REQUEST_ERRORS.notJson };
  }

  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success) {
    return {
      ok: false,
      status: 400,
      error: firstMessage(envelope.error, CHAT_REQUEST_ERRORS.shape),
    };
  }

  const messages: ChatMessage[] = [];
  for (const raw of envelope.data.messages) {
    const parsed = messageSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        status: 400,
        error: firstMessage(parsed.error, CHAT_REQUEST_ERRORS.shape),
      };
    }
    messages.push(parsed.data);
  }

  const total = messages.reduce((sum, message) => sum + message.content.length, 0);
  if (total > CHAT_MAX_TOTAL_CHARS) {
    return { ok: false, status: 413, error: CHAT_REQUEST_ERRORS.totalTooLong };
  }
  if (messages.at(-1)?.role !== "user") {
    return { ok: false, status: 400, error: CHAT_REQUEST_ERRORS.lastNotUser };
  }
  return { ok: true, messages };
}

/**
 * Picks the first issue's message from a zod error.
 *
 * Only the messages defined in {@link CHAT_REQUEST_ERRORS} are trusted; zod's own defaults
 * (e.g. for a non-object body) are replaced with `fallback` so no input is ever echoed.
 *
 * @param error - The zod error.
 * @param fallback - Message to use when the issue has none of ours.
 * @returns A safe, human-readable message.
 */
function firstMessage(error: z.ZodError, fallback: string): string {
  const message = error.issues[0]?.message;
  const known: readonly string[] = Object.values(CHAT_REQUEST_ERRORS);
  return message !== undefined && known.includes(message) ? message : fallback;
}
