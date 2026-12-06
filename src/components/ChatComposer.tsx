"use client";

import { type FormEvent, type KeyboardEvent, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/buttonStyles";
import { CHAT_MAX_MESSAGE_CHARS } from "@/lib/chat/limits";
import { cx } from "@/lib/cx";

/** Props for {@link ChatComposer}. */
export interface ChatComposerProps {
  /** Prefix for the field's ids, unique site-wide (for example `home-chat`). */
  idPrefix: string;
  /** True while a reply streams: sending is paused, but the field stays editable. */
  pending: boolean;
  /**
   * Sends the message. Called with the raw text; the composer clears itself afterwards.
   *
   * @param text - What the visitor typed.
   */
  onSend: (text: string) => void;
}

/**
 * The chat's message field and Send button, docked under the conversation.
 *
 * A visible "Your question" label and a hint ("Enter to send, Shift+Enter for a new line") on
 * one compact row, linked with `aria-describedby`. The textarea sits inside one rounded well with
 * the Send button (the well shows the neon focus ring while the field has keyboard focus). Enter
 * sends (not while an input method is composing), Shift+Enter adds a line; the field grows with
 * its text up to 8 rem. Send is a 44 px secondary button (Home's one primary CTA stays Press
 * Start). While a reply streams Send is `aria-disabled` rather than `disabled`, so it keeps focus
 * and stays in the tab order; sending is then a no-op. After a send the field is cleared and
 * focused, ready for the next question. The length is capped at the route's per-message limit.
 * There are no shortcut buttons and no limit meter (see the #51 design decision).
 */
export function ChatComposer({ idPrefix, pending, onSend }: ChatComposerProps) {
  const [draft, setDraft] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const fieldId = `${idPrefix}-message`;
  const hintId = `${idPrefix}-message-hint`;

  /** Sends the draft when there is something to send and no reply is streaming. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || draft.trim() === "") return;
    onSend(draft);
    setDraft("");
    fieldRef.current?.focus();
  }

  /** Enter sends; Shift+Enter (or Enter while composing text) keeps its usual meaning. */
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  return (
    <form onSubmit={submit} className="min-w-0" data-testid="chat-composer">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <label htmlFor={fieldId} className="font-display text-sm font-medium text-foreground">
          Your question
        </label>
        <p id={hintId} className="text-xs text-muted">
          Enter to send, Shift+Enter for a new line.
        </p>
      </div>
      <div
        className={cx(
          "mt-2 flex items-end gap-2 rounded-xl border border-neon/55 bg-background p-1 pl-1",
          "has-[textarea:focus-visible]:border-neon has-[textarea:focus-visible]:shadow-glow-sm",
          "has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-neon",
          "motion-safe:transition-[border-color,box-shadow] motion-safe:duration-150 motion-safe:ease-out",
        )}
      >
        <textarea
          ref={fieldRef}
          id={fieldId}
          name="message"
          rows={1}
          value={draft}
          maxLength={CHAT_MAX_MESSAGE_CHARS}
          aria-describedby={hintId}
          autoComplete="off"
          placeholder="Ask about the work"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className={cx(
            "block field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none bg-transparent",
            "px-2.5 py-2.5 text-base text-foreground placeholder:text-muted",
            // The well around the field draws the focus ring instead.
            "focus-visible:outline-none",
          )}
        />
        <button
          type="submit"
          aria-disabled={pending || undefined}
          data-testid="chat-send"
          className={cx(
            buttonClasses("secondary", "shrink-0", "sm"),
            "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
          )}
        >
          Send
          <span aria-hidden="true" className="text-xs">
            ▶
          </span>
        </button>
      </div>
    </form>
  );
}
