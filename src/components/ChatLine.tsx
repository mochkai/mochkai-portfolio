import { ChatAvatar } from "@/components/ChatAvatar";
import { ChatRelated } from "@/components/ChatRelated";
import { ChatIconButton } from "@/components/ChatIconButton";
import type { ChatEntryStatus } from "@/lib/chat/conversation";
import type { ChatRole } from "@/lib/chat/limits";
import type { ChatSource } from "@/lib/chat/sources";
import { CHAT_ASSISTANT_NAME } from "@/lib/chat/assistant";
import { cx } from "@/lib/cx";

/** The name shown above each speaker's messages. */
export const CHAT_SPEAKERS: Record<ChatRole, string> = {
  assistant: CHAT_ASSISTANT_NAME,
  user: "you",
};

/** Props for {@link ChatLine}. */
export interface ChatLineProps {
  /** Who is speaking: mochk.ai's replies sit on the left, the visitor's messages on the right. */
  role: ChatRole;
  /** The text, in the order it arrived (one `<span>` each, so a live region hears additions). */
  parts: readonly string[];
  /** `streaming` adds a cursor (or three "typing" dots before the first words). */
  status?: ChatEntryStatus;
  /** A short message shown under a failed reply, in `danger` with a "!" glyph. */
  error?: string;
  /** Related pages of an assistant reply, shown as a "Related" strip under it. */
  sources?: readonly ChatSource[];
  /** The visitor stopped this reply: a muted note says so under what arrived. */
  stopped?: boolean;
  /**
   * Asks the question again. When set (only on the newest, failed reply), a "Try again" button
   * follows the error message.
   */
  onRetry?: () => void;
}

/**
 * One message of the chat, in a left/right layout.
 *
 * mochk.ai's replies sit on the left as open text (no box): the assistant's logo avatar, a small
 * mono "mochk.ai" name and the reply, then a {@link ChatRelated} strip when the reply has related
 * pages (full width on phones, aligned with the reply text from `sm` up). The visitor's
 * messages sit on the right, at most 75 % wide (85 % on phones) and never wider than 44 rem, so
 * lines keep their length in a wide panel, in a softly filled navy panel with a thin neon edge
 * and one notched corner, under a small "you" label.
 *
 * While a reply streams it ends with a block cursor, or shows three dots and a visually hidden
 * "mochk.ai is replying" before the first words arrive. A stopped reply keeps what arrived and
 * ends with a muted "You stopped this reply." A failed one adds a `danger` message and, when
 * `onRetry` is set, a borderless 44 px "Try again" icon button (circular arrows, #52). The cursor and dots only pulse under
 * `motion-safe:`. Text keeps the visitor's line breaks and wraps long words, so a message never
 * widens the page.
 */
export function ChatLine({
  role,
  parts,
  status = "complete",
  error,
  sources = [],
  stopped = false,
  onRetry,
}: ChatLineProps) {
  const fromAssistant = role === "assistant";
  const streaming = status === "streaming";
  const waiting = streaming && parts.length === 0;

  const name = (
    <span
      className={cx(
        "font-mono text-xs",
        fromAssistant ? "leading-7 text-neon text-shadow-glow-sm" : "px-1 text-muted",
      )}
    >
      {CHAT_SPEAKERS[role]}
      <span className="sr-only">:</span>
    </span>
  );

  if (!fromAssistant) {
    return (
      <li
        data-testid="chat-line"
        data-role={role}
        data-status={status}
        className="flex max-w-[85%] min-w-0 flex-col items-end gap-1 self-end sm:max-w-[min(75%,44rem)]"
      >
        {name}
        <p
          data-testid="chat-bubble"
          className={cx(
            "max-w-full rounded-2xl rounded-br-sm border border-neon/30 px-3.5 py-2",
            "bg-linear-to-b from-brand/30 to-accent-soft inset-shadow-[0_1px_0_rgb(124_199_255/0.12)]",
            "leading-relaxed break-words whitespace-pre-wrap text-foreground",
          )}
        >
          {parts.map((part, index) => (
            <span key={index}>{part}</span>
          ))}
        </p>
      </li>
    );
  }

  return (
    <li
      data-testid="chat-line"
      data-role={role}
      data-status={status}
      className="grid max-w-[72ch] min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 self-start"
    >
      <ChatAvatar />
      {name}
      <div className="col-start-2 min-w-0">
        {waiting ? (
          <span className="flex h-7 items-center gap-1.5">
            {[0, 1, 2].map((index) => (
              <span
                key={index}
                aria-hidden="true"
                style={{ animationDelay: `${index * 160}ms` }}
                className="size-1.5 rounded-full bg-neon/70 motion-safe:animate-pulse"
              />
            ))}
            <span className="sr-only">{CHAT_ASSISTANT_NAME} is replying</span>
          </span>
        ) : (
          (streaming || parts.length > 0) && (
            <p className="leading-relaxed break-words whitespace-pre-wrap text-foreground">
              {parts.map((part, index) => (
                <span key={index}>{part}</span>
              ))}
              {streaming && (
                <span
                  aria-hidden="true"
                  className="ml-0.5 inline-block h-4 w-2 bg-glow/80 align-text-bottom motion-safe:animate-pulse"
                />
              )}
            </p>
          )
        )}
        {stopped && (
          <p className={cx("text-sm text-muted", parts.length > 0 ? "mt-2" : "leading-7")}>
            You stopped this reply.
          </p>
        )}
        {error && (
          <p className="mt-2 flex gap-2 text-sm text-danger">
            <span aria-hidden="true" className="font-mono font-bold">
              !
            </span>
            {error}
          </p>
        )}
        {error && onRetry && (
          <ChatIconButton
            type="button"
            label="Try again"
            icon="retry"
            tooltipSide="end"
            onClick={onRetry}
            data-testid="chat-retry"
            className="mt-1 -ml-2.5"
          />
        )}
      </div>
      {sources.length > 0 && (
        // Full width on phones, so titles have room; under the reply text from `sm` up.
        <ChatRelated sources={sources} className="col-span-2 mt-3 sm:col-span-1 sm:col-start-2" />
      )}
    </li>
  );
}
