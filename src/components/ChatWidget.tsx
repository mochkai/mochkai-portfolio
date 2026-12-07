"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChatBubble } from "@/components/ChatBubble";
import { ChatPanel } from "@/components/ChatPanel";
import { CARD_PANEL } from "@/components/ui/Card";
import { cx } from "@/lib/cx";
import { useChatDockLayout } from "@/lib/hooks/use-chat-dock-layout";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { isEscapeClaimed } from "@/lib/toast-focus";

/** Prefix for every id in the widget's panel, unique site-wide (Home's panel uses `home-chat`). */
const ID_PREFIX = "widget-chat";

/** The panel's id, for the bubble's `aria-controls`. */
const PANEL_ID = `${ID_PREFIX}-panel`;

/** Tailwind's `sm` breakpoint: below it the open panel covers most of the page. */
const WIDE_QUERY = "(min-width: 40rem)";

/**
 * Whether the focused element inside `root` shows a chat tooltip by keyboard focus (and it was
 * not dismissed). Escape then hides that tooltip first; the next Escape closes the panel. A
 * tooltip shown only by hover does not hold the panel open: the same Escape hides it.
 *
 * @param root - The widget.
 */
function hasFocusedTooltip(root: HTMLElement): boolean {
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || !root.contains(focused)) return false;
  if (!focused.querySelector(':scope > [data-testid="chat-tooltip"]:not([data-dismissed])')) {
    return false;
  }
  try {
    return focused.matches(":focus-visible");
  } catch {
    // Engines without `:focus-visible`: focus alone shows the tooltip.
    return true;
  }
}

/** Props for {@link ChatWidget}. */
export interface ChatWidgetProps {
  /** The portfolio owner's name, for the panel's disclosure. */
  ownerName: string;
}

/**
 * The floating chat (#53), rendered once in the root layout: a bubble in the bottom-right corner
 * ({@link ChatBubble}) that opens the same {@link ChatPanel} as Home, in a card above it. It is
 * hidden on Home, which has its own inline panel, so only one chat is ever visible. Both read the
 * same in-memory conversation, so it carries over between pages and to and from Home.
 *
 * - **Open and close**: the bubble toggles the panel (a non-modal `role="dialog"` named by its
 *   heading). Opening moves focus to the message field; Escape (while focus is in the widget)
 *   closes it and returns focus to the bubble. Every programmatic focus uses `preventScroll`.
 *   The panel stays mounted while closed, so a draft survives closing and reopening.
 * - **Escape**: only the topmost thing closes. The widget listens on `window` in the capture
 *   phase and claims the press (`preventDefault`), so a toast or the skill card behind it stays
 *   open. A tooltip shown by keyboard focus takes the press first (one Escape hides it, the
 *   next closes the panel), and a modal dialog (the command palette, the image viewer) keeps
 *   its own Escape.
 * - **Navigation**: the panel stays open across client-side navigation from `sm` up; on phones,
 *   where it covers the page, following a link closes it. Going to Home closes it.
 * - **Placement**: a fixed dock bottom-right ({@link useChatDockLayout}) kept clear of the header,
 *   the on-screen keyboard and the toasts. The panel takes what height is left, up to 38 rem, so
 *   the message field is always in view; only the conversation scrolls. On short, wide screens
 *   (a phone in landscape) the panel sits beside the bubble to keep its full height.
 * - **Motion**: the panel powers up with `animate-palette-in` (opacity and glow, no movement),
 *   only under `motion-safe:`.
 */
export function ChatWidget({ ownerName }: ChatWidgetProps) {
  const pathname = usePathname();
  const onHome = pathname === "/";
  const wide = useMediaQuery(WIDE_QUERY);
  const [open, setOpen] = useState(false);
  const [lastPathname, setLastPathname] = useState(pathname);
  const dockRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const shown = open && !onHome;

  // After a navigation: Home has its own panel, and on phones the open panel would cover the
  // page the visitor just asked for.
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (open && (onHome || !wide)) setOpen(false);
  }

  useChatDockLayout(dockRef, !onHome, shown);

  /** Opens the panel and moves focus to its message field, without scrolling the page. */
  function openPanel() {
    flushSync(() => setOpen(true));
    document.getElementById(`${ID_PREFIX}-message`)?.focus({ preventScroll: true });
  }

  // Escape closes the panel when focus is in the widget (see the component's docs).
  useEffect(() => {
    if (!shown) return;
    /** Claims an Escape pressed inside the widget, closing the panel unless a tooltip shows. */
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.isComposing || isEscapeClaimed(event)) return;
      const dock = dockRef.current;
      if (!dock?.contains(document.activeElement)) return;
      event.preventDefault();
      if (hasFocusedTooltip(dock)) return;
      setOpen(false);
      bubbleRef.current?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [shown]);

  return (
    <div
      ref={dockRef}
      data-chat-dock
      data-testid="chat-widget"
      hidden={onHome}
      className={cx(
        // Defaults until the dock is measured; `useChatDockLayout` overrides them inline.
        "[--chat-dock-bottom:1rem] [--chat-dock-max-h:calc(100dvh-2rem)]",
        "sm:[--chat-dock-bottom:1.5rem] sm:[--chat-dock-max-h:calc(100dvh-3rem)]",
        "pointer-events-none fixed right-4 bottom-(--chat-dock-bottom) z-40 sm:right-6",
        "flex max-h-(--chat-dock-max-h) flex-col-reverse items-end gap-3",
        // A phone in landscape: the panel sits beside the bubble, so it keeps the full height.
        "sm:[@media(max-height:32rem)]:flex-row-reverse",
      )}
    >
      <ChatBubble
        ref={bubbleRef}
        open={shown}
        controls={PANEL_ID}
        onToggle={() => (shown ? setOpen(false) : openPanel())}
      />
      <section
        id={PANEL_ID}
        role="dialog"
        aria-labelledby={`${ID_PREFIX}-heading`}
        tabIndex={-1}
        hidden={!shown}
        data-testid="chat-widget-panel"
        className={cx(
          CARD_PANEL,
          "pointer-events-auto relative flex min-h-0 flex-col p-3 shadow-glow-lg focus:outline-none sm:p-4",
          "h-[38rem] w-[calc(100vw-2rem)] sm:w-[24rem]",
          // A phone in landscape: as wide as the screen allows (up to 34 rem), so the header and
          // the counter take fewer lines, and the dock's full height beside the bubble.
          "sm:[@media(max-height:32rem)]:h-(--chat-dock-max-h)",
          "sm:[@media(max-height:32rem)]:w-[min(34rem,calc(100vw-7.25rem))]",
          "sm:[@media(max-height:32rem)]:p-3",
          "motion-safe:animate-palette-in",
        )}
      >
        <ChatPanel
          idPrefix={ID_PREFIX}
          ownerName={ownerName}
          className="min-h-0 flex-1"
          logClassName="min-h-0 flex-1"
          compact
        />
      </section>
    </div>
  );
}
