"use client";

import {
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useState,
} from "react";
import { ChatIconButton } from "@/components/ChatIconButton";
import { measureChatMessage } from "@/lib/chat/message-length";
import { cx } from "@/lib/cx";

/** How long typing must pause (ms) before the counter is announced to screen readers. */
const COUNTER_ANNOUNCE_DELAY_MS = 750;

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
  /** Stops the reply that is streaming. The Stop button only shows while `pending`. */
  onStop: () => void;
  /** The message field, so the host can focus it (for example after Try again). */
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  /**
   * Little height to spare (the floating widget on a short screen, #53): the field grows to at
   * most 4 rem and the hint is visually hidden (still the field's description). Defaults to false.
   */
  compact?: boolean;
}

/**
 * The chat's message field and Send button, docked under the conversation.
 *
 * A visible "Your question" label and a hint ("Enter to send, Shift+Enter for a new line") on
 * one compact row, linked with `aria-describedby`. The textarea sits inside one rounded well with
 * the Send button (the well shows the neon focus ring while the field has keyboard focus). Enter
 * sends (not while an input method is composing), Shift+Enter adds a line; the field grows with
 * its text up to 6 rem on phones (where the buttons take a row of their own) and 8 rem from `sm`. Send is a borderless 44 px icon button (the Enter key arrow, named and
 * tooltipped "Send", {@link ChatIconButton}), so it reads as part of the input box. On phones the
 * buttons sit on their own row under the text, inside the box, so the field keeps the full width;
 * from `sm` up they sit inline at its end. While a reply streams Send is `aria-disabled` rather
 * than `disabled`, so it keeps focus and stays in the tab order; sending is then a no-op. After
 * a send the field is cleared and focused, ready for the next question.
 *
 * While a reply streams a "Stop" icon button (a square) sits before Send (#52). If Stop has
 * focus when it goes away (it was pressed, or the reply ended), focus moves to the field rather
 * than the page.
 *
 * Length (#52): the field has no hard cap, so a long paste is never cut off silently. From 800
 * characters a small counter under the well says how many are left; past the route's limit it
 * says by how much the message is too long and why, the field is `aria-invalid` and Send is
 * `aria-disabled` (sending is refused). It counts as the route does ({@link measureChatMessage}).
 * The counter is in the field's description, and a visually hidden polite live region repeats
 * it once typing pauses, so screen readers hear it without an announcement per keystroke.
 *
 * There are no shortcut buttons and no limit meter (see the #51 design decision).
 */
export function ChatComposer({
  idPrefix,
  pending,
  onSend,
  onStop,
  fieldRef,
  compact = false,
}: ChatComposerProps) {
  const [draft, setDraft] = useState("");
  const length = measureChatMessage(draft);
  const announced = useSettledText(length.message, COUNTER_ANNOUNCE_DELAY_MS);
  const fieldId = `${idPrefix}-message`;
  const hintId = `${idPrefix}-message-hint`;
  const counterId = `${idPrefix}-message-counter`;
  const blocked = pending || length.overLimit;

  /** Sends the draft when there is something to send, it fits and no reply is streaming. */
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || draft.trim() === "") return;
    onSend(draft);
    setDraft("");
    fieldRef.current?.focus({ preventScroll: true });
  }

  /**
   * Ref for the Stop button: when it leaves the page while focused, the field takes focus, so
   * keyboard users are not dropped to the top of the page. It must stay the same function across
   * renders: a new one would make React detach and reattach it on every streamed chunk, running
   * the cleanup (and stealing focus) each time.
   */
  const stopRef = useCallback(
    (button: HTMLButtonElement | null) => {
      if (!button) return;
      return () => {
        if (button.ownerDocument.activeElement === button)
          fieldRef.current?.focus({ preventScroll: true });
      };
    },
    [fieldRef],
  );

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
        <p id={hintId} className={compact ? "sr-only" : "text-xs text-muted"}>
          Enter to send, Shift+Enter for a new line.
        </p>
      </div>
      <div
        data-testid="chat-composer-well"
        className={cx(
          // Phones: the field spans the box and the buttons get their own row under the text.
          // From `sm` up they sit inline at the end of the field.
          "mt-2 flex flex-col gap-0 rounded-xl border bg-background p-1 sm:flex-row sm:items-end sm:gap-1",
          // An over-long draft makes the field invalid: the well takes the `danger` border.
          length.overLimit
            ? "border-danger"
            : "border-neon/55 has-[textarea:focus-visible]:border-neon",
          "has-[textarea:focus-visible]:shadow-glow-sm",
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
          aria-describedby={length.message ? `${hintId} ${counterId}` : hintId}
          aria-invalid={length.overLimit || undefined}
          autoComplete="off"
          placeholder="Ask about the work"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          className={cx(
            "block field-sizing-content min-h-11 w-full min-w-0 resize-none bg-transparent sm:flex-1",
            compact ? "max-h-16" : "max-h-24 sm:max-h-32",
            "px-2.5 py-2.5 text-base text-foreground placeholder:text-muted",
            // The well around the field draws the focus ring instead.
            "focus-visible:outline-none",
          )}
        />
        <div data-testid="chat-composer-actions" className="flex shrink-0 justify-end gap-1">
          {pending && (
            <ChatIconButton
              ref={stopRef}
              type="button"
              label="Stop"
              icon="stop"
              onClick={onStop}
              data-testid="chat-stop"
            />
          )}
          <ChatIconButton
            type="submit"
            label="Send"
            icon="send"
            aria-disabled={blocked || undefined}
            data-testid="chat-send"
          />
        </div>
      </div>
      {length.message && (
        <p
          id={counterId}
          data-testid="chat-counter"
          className={cx(
            "mt-1.5 flex gap-2 text-xs",
            // "N characters left" sits under Send; the longer refusal reads from the left.
            length.overLimit ? "text-danger" : "justify-end text-muted",
          )}
        >
          {length.overLimit && (
            <span aria-hidden="true" className="font-mono font-bold">
              !
            </span>
          )}
          {length.message}
        </p>
      )}
      <p data-testid="chat-counter-status" aria-live="polite" className="sr-only">
        {announced}
      </p>
    </form>
  );
}

/**
 * Returns `text` once it has stopped changing for `delayMs`, for a live region that should not
 * speak on every keystroke. An empty `text` is returned at once, so the region clears.
 *
 * @param text - The latest text.
 * @param delayMs - How long it must stay the same.
 * @returns The settled text.
 */
function useSettledText(text: string, delayMs: number): string {
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), text === "" ? 0 : delayMs);
    return () => clearTimeout(timer);
  }, [text, delayMs]);
  return settled;
}
