"use client";

import {
  type ReactNode,
  type UIEvent,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
} from "react";
import { ChatAvatar } from "@/components/ChatAvatar";
import { ChatComposer } from "@/components/ChatComposer";
import { ChatLine } from "@/components/ChatLine";
import { Label } from "@/components/ui/Label";
import { CHAT_ASSISTANT_NAME } from "@/lib/chat/assistant";
import { chatStore, retryableReplyId } from "@/lib/chat/conversation";
import { visibleArea } from "@/lib/chat/dock-layout";
import { cx } from "@/lib/cx";
import { useChatConversation } from "@/lib/hooks/use-chat-conversation";

/** How close to the bottom (px) still counts as "reading the newest message". */
const STICK_TO_BOTTOM_PX = 48;

/** Room (px) kept between the composer and the bottom of the screen when the page follows it. */
const KEEP_IN_VIEW_MARGIN_PX = 16;

/**
 * Default bound on the conversation's height: whatever the viewport leaves after the header,
 * the composer and the host's padding, between 12 and 30 rem. Only the conversation scrolls, so
 * the composer always sits right under the newest message, in view with the panel.
 *
 * On Home's first screen (#67): from `lg`, on screens at least 61 rem tall (where the whole panel
 * fits under the intro with a 12 rem conversation), the bound also leaves room for the site
 * header, `main`'s top padding, the intro and the gap above the card (about 49 rem together), so
 * the whole panel, composer included, stays on the first screen without scrolling, even after
 * a long conversation (1920x1080: about 18.5 rem). Shorter screens keep the bound above; there
 * the page follows the composer as a reply grows instead (`inPage`), so the composer and the
 * newest text stay in view.
 */
const LOG_HEIGHT =
  "max-h-[clamp(12rem,calc(100svh-21rem),30rem)] " +
  "lg:[@media(min-height:61rem)]:max-h-[clamp(12rem,calc(100svh-49rem),30rem)]";

/**
 * With the default bound, the whole panel is also kept within what the viewport leaves after
 * Home's card padding and its scroll margin (under the sticky header from `sm` up). The
 * conversation shrinks to make room when the composer grows (a tall draft and the length
 * counter), so the composer stays in view.
 *
 * The cap only applies where the viewport is tall enough for the header, a readable 12 rem
 * conversation and a full-height composer with the counter (about 35 rem) plus that margin:
 * 41 rem tall on phones, 44 rem from `sm` up. Shorter screens (a phone in landscape) keep the
 * 12 rem conversation and the page scrolls instead, so nothing spills out of the card.
 */
const PANEL_HEIGHT =
  "max-sm:[@media(min-height:41rem)]:max-h-[calc(100svh-4rem)] " +
  "sm:[@media(min-height:44rem)]:max-h-[calc(100svh-9rem)]";

/** Props for {@link ChatPanel}. */
export interface ChatPanelProps {
  /**
   * Prefix for every id in the panel (`<prefix>-heading`, `<prefix>-message`, ...). Must be
   * unique site-wide, because Next keeps Home mounted (hidden) after client navigation and the
   * floating widget (#53) renders its own panel.
   */
  idPrefix: string;
  /** The portfolio owner's name; its first word names whose assistant mochk.ai is. */
  ownerName: string;
  /** The heading level for the panel's title. Defaults to 2. */
  headingLevel?: 2 | 3;
  /** Layout classes from the surface that hosts the panel. */
  className?: string;
  /**
   * Replaces the conversation's default height bound (for example `min-h-0 flex-1` in a
   * fixed-height floating widget). Keep it bounded: only the conversation should scroll.
   */
  logClassName?: string;
  /**
   * Tighter spacing, for a host with little height that cannot let the page scroll (the floating
   * widget on a short screen or with the on-screen keyboard up, #53): a 28 px avatar, a
   * `text-base` title, the disclosure in `text-xs`, less padding, and in the composer a field of
   * at most 4 rem with its hint visually hidden. Defaults to false.
   */
  compact?: boolean;
  /**
   * A control at the end of the header's first row, such as the widget's 44 px "Close chat"
   * button when the chat is a full sheet.
   */
  headerAction?: ReactNode;
  /**
   * For a panel in the page flow (Home, #67), rather than a fixed host such as the widget:
   *
   * - Scrolling hands on to the page: the conversation scrolls first while it can, and wheel or
   *   touch scrolling past its top or bottom (or over a conversation too short to scroll) moves
   *   the page, by native scroll chaining. A fixed host keeps `overscroll-contain`, so the page
   *   behind it stays put.
   * - When the visitor sends or retries while the composer is on screen, the page scrolls
   *   (instantly) just enough to keep the composer, and so the newest message right above it,
   *   in view as the reply grows. It stops following as soon as the page is scrolled by
   *   anything else (the visitor), and never scrolls for a send made while the composer was off
   *   screen.
   *
   * Defaults to false.
   */
  inPage?: boolean;
}

/**
 * The chat with mochk.ai, the owner's own AI assistant (#51), as a left/right chat: a header
 * with the assistant's logo avatar, the title ("Ask mochk.ai"), an "AI assistant" label and a one-line
 * disclosure that it only knows what is on this site and can be wrong; then the conversation and
 * the {@link ChatComposer} docked right under it. There are no shortcut buttons and no limit
 * meter: when the LLM is unavailable the backend switches to a static chatbot on its own.
 *
 * Any chat surface can host it: the conversation lives in the shared in-memory `chatStore`, so
 * every panel shows the same conversation and it survives client-side navigation. The host
 * provides the frame (a `Card` on Home) and points `aria-labelledby` at `<idPrefix>-heading`.
 *
 * The conversation is a `role="log"` live region (polite): each streamed chunk is its own
 * `<span>`, so screen readers hear new words as they arrive. It opens with a fixed greeting that
 * is never sent to the agent. Its height is bounded, so only it scrolls (keyboard focusable,
 * named "Conversation with mochk.ai"); it follows the newest message while the visitor is at the
 * bottom and stays put when they scroll up. The scroll is instant, so nothing moves under
 * reduced motion.
 *
 * Conversation controls (#52) live here, so every host gets them: Stop while a reply streams
 * (in the composer), "Try again" on the newest reply when it failed (agent failure, refused
 * request or dropped connection), and the composer's length counter.
 */
export function ChatPanel({
  idPrefix,
  ownerName,
  headingLevel = 2,
  className,
  logClassName,
  compact = false,
  headerAction,
  inPage = false,
}: ChatPanelProps) {
  const conversation = useChatConversation();
  const { entries, pending } = conversation;
  const retryId = retryableReplyId(conversation);
  const logRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLDivElement>(null);
  // The page scroll position the panel last left (or found at the send) while following the
  // composer; `null` while not following. Any other scroll position means the visitor moved.
  const followY = useRef<number | null>(null);
  // Whether the visitor is reading the newest message (so new text should scroll into view).
  const stickToBottom = useRef(true);
  const ownerFirstName = ownerName.trim().split(/\s+/)[0] ?? ownerName;
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const headingId = `${idPrefix}-heading`;
  const disclosureId = `${idPrefix}-disclosure`;

  /**
   * While following (see `inPage`), scrolls the page just enough to bring the composer back
   * above the bottom of the visible area. Stops following if the page was scrolled elsewhere.
   */
  const followComposer = useEffectEvent(() => {
    const expected = followY.current;
    const composer = composerRef.current;
    if (expected === null || !composer) return;
    if (Math.abs(window.scrollY - expected) > 1) {
      followY.current = null;
      return;
    }
    const rect = composer.getBoundingClientRect();
    // Hidden (Home stays mounted, hidden, after client navigation): nothing to follow.
    if (rect.height === 0) return;
    const area = visibleArea({
      viewportHeight: window.innerHeight,
      visual: window.visualViewport ?? null,
    });
    const overshoot = rect.bottom + KEEP_IN_VIEW_MARGIN_PX - (area.top + area.height);
    if (overshoot <= 0) return;
    const maxY = document.documentElement.scrollHeight - window.innerHeight;
    const top = Math.min(window.scrollY + overshoot, maxY);
    window.scrollTo({ top, behavior: "instant" });
    followY.current = window.scrollY;
  });

  useLayoutEffect(() => {
    const log = logRef.current;
    if (log && stickToBottom.current) log.scrollTop = log.scrollHeight;
    followComposer();
  }, [entries]);

  // When the conversation itself gets shorter (the composer grows with a long draft), keep the
  // newest message in view if the visitor was reading it.
  useEffect(() => {
    const log = logRef.current;
    if (!log || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current) log.scrollTop = log.scrollHeight;
      followComposer();
    });
    observer.observe(log);
    // The panel also grows without the conversation changing size (a taller draft, the counter).
    if (panelRef.current) observer.observe(panelRef.current);
    return () => observer.disconnect();
  }, []);

  /** Remembers whether the visitor is at the bottom of the conversation. */
  function onScroll(event: UIEvent<HTMLDivElement>) {
    const log = event.currentTarget;
    stickToBottom.current =
      log.scrollHeight - log.scrollTop - log.clientHeight <= STICK_TO_BOTTOM_PX;
  }

  /**
   * With `inPage`, starts following the composer when it is (at least partly) on screen, so
   * the page keeps it in view as the reply grows; otherwise leaves the page alone.
   */
  function startFollowing() {
    const composer = composerRef.current;
    if (!inPage || !composer) return;
    const rect = composer.getBoundingClientRect();
    const area = visibleArea({
      viewportHeight: window.innerHeight,
      visual: window.visualViewport ?? null,
    });
    const onScreen = rect.height > 0 && rect.top < area.top + area.height && rect.bottom > area.top;
    followY.current = onScreen ? window.scrollY : null;
  }

  /** Sends a message and follows the reply, wherever the visitor had scrolled. */
  function send(text: string) {
    stickToBottom.current = true;
    startFollowing();
    void chatStore.send(text);
  }

  /** Asks the failed question again, follows the new reply and returns focus to the field. */
  function retry() {
    stickToBottom.current = true;
    startFollowing();
    fieldRef.current?.focus({ preventScroll: true });
    void chatStore.retry();
  }

  return (
    <div
      ref={panelRef}
      data-testid="chat-panel"
      className={cx("flex min-w-0 flex-col", logClassName ? undefined : PANEL_HEIGHT, className)}
    >
      <div className={cx("border-b border-line", compact ? "pb-2" : "pb-3")}>
        <div className="flex items-center gap-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <ChatAvatar size={compact ? "sm" : "md"} />
            <Heading
              id={headingId}
              className={cx(
                "font-display font-semibold tracking-tight text-foreground",
                compact ? "text-base" : "text-lg sm:text-xl",
              )}
            >
              Ask {CHAT_ASSISTANT_NAME}
            </Heading>
            <Label
              as="p"
              className="rounded-sm border border-neon/50 px-1.5 py-0.5 tracking-[0.12em]"
            >
              AI assistant
            </Label>
          </div>
          {/* Negative margins: the 44 px control does not make the header taller. */}
          {headerAction && <div className="-my-2 -mr-1.5 shrink-0">{headerAction}</div>}
        </div>
        <p
          id={disclosureId}
          className={cx("leading-snug text-muted", compact ? "mt-1 text-xs" : "mt-2 text-sm")}
        >
          {`${ownerFirstName}'s AI assistant. It only knows what is on this site and can be wrong.`}
        </p>
      </div>

      <div
        ref={logRef}
        role="log"
        aria-live="polite"
        aria-label={`Conversation with ${CHAT_ASSISTANT_NAME}`}
        aria-describedby={disclosureId}
        tabIndex={0}
        onScroll={onScroll}
        data-testid="chat-log"
        className={cx(
          "min-w-0 overflow-y-auto pr-1 focus-visible:-outline-offset-2",
          // In the page, scrolling past either end moves the page; a fixed host keeps it.
          !inPage && "overscroll-contain",
          compact ? "py-3" : "py-4",
          logClassName ?? LOG_HEIGHT,
        )}
      >
        <ol className="flex flex-col gap-5">
          <ChatLine
            role="assistant"
            parts={[
              `Hi, I'm ${CHAT_ASSISTANT_NAME}, ${ownerFirstName}'s AI assistant. Ask me about his work, skills and projects on this site.`,
            ]}
          />
          {entries.map((entry) => (
            <ChatLine
              key={entry.id}
              role={entry.role}
              parts={entry.parts}
              status={entry.status}
              error={entry.error}
              sources={entry.sources}
              stopped={entry.stopped}
              onRetry={entry.id === retryId ? retry : undefined}
            />
          ))}
        </ol>
      </div>

      <div ref={composerRef} className={cx("border-t border-line", compact ? "pt-2" : "pt-3")}>
        <ChatComposer
          compact={compact}
          idPrefix={idPrefix}
          pending={pending}
          onSend={send}
          onStop={chatStore.stop}
          fieldRef={fieldRef}
        />
      </div>
    </div>
  );
}
