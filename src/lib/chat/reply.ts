import "server-only";
import { CHAT_AGENT_ERRORS, getChatAgent, hasMockTrigger, type ChatAgentSettings } from "./agent";
import type { ChatMessage } from "./limits";
import type { ChatStreamEvent } from "./sse";
import { streamStaticReply } from "./static-bot";

/**
 * Picks who answers a chat message (#59): the LLM agent, the static chatbot or, for tests and
 * local development, the mock agent. The switch is automatic; the visitor does nothing and sees
 * no mode control, and the reply has the same shape whoever answers.
 *
 * The static chatbot answers when:
 * - `no_agent`: no `CHAT_AGENT_URL` is configured (and the message has no mock trigger);
 * - `rate_limited`: the visitor is over a soft rate limit, so the agent is never called;
 * - `agent_error`: the agent failed before sending any text (network error, HTTP error, a
 *   non-SSE or malformed response, an `error` event, a stream that ended early or threw);
 * - `agent_timeout`: the agent sent no text within its first-text (or overall) time limit;
 * - `agent_empty`: the agent finished (`done`) without any text.
 *
 * Once the agent has sent text, a later failure is passed on as an `error` event as before: the
 * static answer is never spliced onto a half-finished reply.
 */

/** Why the static chatbot answered instead of the agent. Safe to log: it says nothing else. */
export type StaticFallbackReason =
  "no_agent" | "rate_limited" | "agent_error" | "agent_timeout" | "agent_empty";

/** What {@link streamChatReply} needs to pick and run the responder. */
export interface ChatReplyOptions {
  /** Server-only agent settings. */
  settings: ChatAgentSettings;
  /** The validated conversation, ending with the visitor's message. */
  messages: ChatMessage[];
  /** Aborts the reply when the visitor goes away. */
  signal: AbortSignal;
  /** Whether the visitor is over a soft rate limit (the agent must not be called). */
  overSoftLimit: boolean;
}

/**
 * Streams the reply to a chat message from the right responder (see the module comment).
 *
 * @param options - Agent settings, conversation, abort signal and rate-limit state.
 * @returns The reply's events.
 */
export function streamChatReply(options: ChatReplyOptions): AsyncGenerator<ChatStreamEvent> {
  const { settings, messages, signal, overSoftLimit } = options;
  if (overSoftLimit) return staticReply("rate_limited", messages, signal);
  if (!settings.url) {
    // The mock agent only answers its test triggers; everything else gets the static chatbot.
    if (hasMockTrigger(messages)) return getChatAgent(settings).stream(messages, signal);
    return staticReply("no_agent", messages, signal);
  }
  const agent = getChatAgent(settings);
  return withStaticFallback(agent.stream(messages, signal), signal, (reason) =>
    staticReply(reason, messages, signal),
  );
}

/**
 * Logs the switch-over reason (nothing about the visitor or the conversation) and streams the
 * static chatbot's answer.
 *
 * @param reason - Why the static chatbot answers.
 * @param messages - The conversation.
 * @param signal - Stops the reply early.
 * @returns The static reply's events.
 */
function staticReply(
  reason: StaticFallbackReason,
  messages: ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  console.info(`[chat] static fallback: ${reason}`);
  return streamStaticReply(messages, signal);
}

/**
 * Maps an agent `error` event that arrived before any text to a fallback reason.
 *
 * @param message - The `error` event's message.
 * @returns `agent_timeout` for the adapter's timeout message, otherwise `agent_error`.
 */
function reasonForError(message: string): StaticFallbackReason {
  return message === CHAT_AGENT_ERRORS.timeout ? "agent_timeout" : "agent_error";
}

/**
 * Relays the agent's reply, switching to a fallback reply if the agent fails before it has sent
 * any text.
 *
 * Until the first non-empty `chunk`, events are held: an `error`, a `done` with no text, an
 * early end or a thrown error stop the agent and start `fallback` instead (any `sources` the
 * agent sent are discarded). From the first chunk on, every event passes through unchanged,
 * failures included, so the static answer is never spliced onto a half-finished reply. If the
 * visitor has gone away, it just stops.
 *
 * @param primary - The agent's reply.
 * @param signal - Aborted when the visitor goes away.
 * @param fallback - Starts the fallback reply for a reason.
 * @yields The agent's events, or the fallback's.
 */
export async function* withStaticFallback(
  primary: AsyncGenerator<ChatStreamEvent>,
  signal: AbortSignal,
  fallback: (reason: StaticFallbackReason) => AsyncGenerator<ChatStreamEvent>,
): AsyncGenerator<ChatStreamEvent> {
  let reason: StaticFallbackReason | undefined;
  let sentText = false;
  try {
    while (reason === undefined) {
      let next: IteratorResult<ChatStreamEvent>;
      try {
        next = await primary.next();
      } catch (error) {
        // After text, the route turns the failure into an `error` event; before it, fall back.
        if (sentText) throw error;
        reason = "agent_error";
        break;
      }
      if (next.done) {
        // After text the route reports the missing `done`; before it, fall back.
        if (sentText) return;
        reason = "agent_error";
        break;
      }
      const event = next.value;
      if (sentText) {
        yield event;
        if (event.type === "done" || event.type === "error") return;
        continue;
      }
      if (event.type === "chunk") {
        if (event.text === "") continue;
        sentText = true;
        yield event;
      } else if (event.type === "error") {
        reason = reasonForError(event.message);
      } else if (event.type === "done") {
        reason = "agent_empty";
      }
      // A `sources` event before any text belongs to a reply that has not started: dropped.
    }
  } finally {
    // Stops the agent call (also when the visitor goes away mid-reply).
    await primary.return(undefined).catch(() => undefined);
  }
  if (!signal.aborted) yield* fallback(reason);
}
