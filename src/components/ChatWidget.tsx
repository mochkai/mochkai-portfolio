"use client";

import { usePathname } from "next/navigation";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ChatBubble } from "@/components/ChatBubble";
import { ChatIconButton } from "@/components/ChatIconButton";
import { ChatPanel } from "@/components/ChatPanel";
import { CARD_PANEL } from "@/components/ui/Card";
import { cx } from "@/lib/cx";
import { useChatDockLayout } from "@/lib/hooks/use-chat-dock-layout";
import { useScrollLock } from "@/lib/hooks/use-scroll-lock";
import { isEscapeClaimed } from "@/lib/toast-focus";

/** Prefix for every id in the widget's panel, unique site-wide (Home's panel uses `home-chat`). */
const ID_PREFIX = "widget-chat";

/** The panel's id, for the bubble's `aria-controls`. */
const PANEL_ID = `${ID_PREFIX}-panel`;

/** The field that takes focus when focus must not be lost on Home (its own chat panel). */
const HOME_FIELD_ID = "home-chat-message";

/**
 * Makes everything else in the body inert while the full sheet covers it (except `<dialog>`s,
 * which manage themselves), so focus and screen readers stay in the sheet.
 *
 * @param keep - The widget's root, a child of the body.
 * @returns Restores the elements it changed.
 */
function inertOthers(keep: HTMLElement): () => void {
  const changed = Array.from(document.body.children).filter(
    (element): element is HTMLElement =>
      element instanceof HTMLElement &&
      element !== keep &&
      !element.contains(keep) &&
      element.tagName !== "DIALOG" &&
      !element.inert,
  );
  for (const element of changed) element.inert = true;
  return () => {
    for (const element of changed) element.inert = false;
  };
}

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
 * ({@link ChatBubble}) that opens the same {@link ChatPanel} as Home. It is hidden on Home, which
 * has its own inline panel, so only one chat is ever visible. Both read the same in-memory
 * conversation, so it carries over between pages and to and from Home.
 *
 * - **Two layouts** ({@link useChatDockLayout}): from `sm` up, when there is room, a card docked
 *   above the bubble, kept clear of the header, the toasts and the on-screen keyboard. Below
 *   `sm`, and whenever the docked panel would be too short (a short screen, the keyboard, a toast
 *   in the corner), a full sheet filling the visible area (the visual viewport, so it sits above
 *   the keyboard), covering the header and toasts, with a 44 px "Close chat" button in its header
 *   while the bubble is hidden. The sheet is modal: the rest of the page is inert and does not
 *   scroll. Spacing turns compact when the measured height is short. Only the conversation
 *   scrolls, so the message field is always in view.
 * - **Open and close**: opening moves focus to the message field; closing (bubble, Close button,
 *   Escape, a link in the sheet) focuses the bubble explicitly (Safari does not focus clicked
 *   buttons). Every programmatic focus uses `preventScroll`. The panel stays mounted while
 *   closed, so a draft survives closing and reopening.
 * - **Escape**: only the topmost thing closes. The widget listens on `window` in the capture
 *   phase and, while focus is inside it, claims the press (`preventDefault`), so a toast or the
 *   skill card behind it stays open. A tooltip shown by keyboard focus takes the press first
 *   (one Escape hides it, the next closes the panel), and a modal dialog (the command palette,
 *   the image viewer) keeps its own Escape.
 * - **Navigation**: the docked panel stays open across client-side navigation; the sheet closes
 *   on any link followed inside it (also to the same page, a hash or a query) and on any
 *   navigation. Going to Home closes it. If that hides the focused panel, focus moves to the
 *   bubble (or Home's message field), never to the page body.
 * - **Motion**: the panel powers up with `animate-palette-in` (opacity and glow, no movement),
 *   only under `motion-safe:`.
 */
export function ChatWidget({ ownerName }: ChatWidgetProps) {
  const pathname = usePathname();
  const onHome = pathname === "/";
  const [open, setOpen] = useState(false);
  const [lastPathname, setLastPathname] = useState(pathname);
  // Counts navigations that closed the panel, so focus can be put back somewhere useful.
  const [navigationCloses, setNavigationCloses] = useState(0);
  const handledCloses = useRef(0);
  const dockRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLButtonElement>(null);
  // Whether focus is inside the widget (kept by focus events, read after a navigation).
  const focusInside = useRef(false);
  const shown = open && !onHome;
  const layout = useChatDockLayout(dockRef, !onHome, shown);
  const sheet = shown && layout.mode === "sheet";

  // After a navigation: Home has its own panel, and the sheet would cover the page the visitor
  // just asked for.
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    if (open && (onHome || layout.mode === "sheet")) {
      setOpen(false);
      setNavigationCloses((count) => count + 1);
    }
  }

  // Focus that was in the panel a navigation hid goes to the bubble, or on Home to its field.
  useEffect(() => {
    if (navigationCloses === handledCloses.current) return;
    handledCloses.current = navigationCloses;
    if (!focusInside.current) return;
    const target = onHome ? document.getElementById(HOME_FIELD_ID) : bubbleRef.current;
    target?.focus({ preventScroll: true });
  }, [navigationCloses, onHome]);

  useScrollLock(sheet);
  useEffect(() => {
    const dock = dockRef.current;
    if (!sheet || !dock) return;
    return inertOthers(dock);
  }, [sheet]);

  /** Opens the panel and moves focus to its message field, without scrolling the page. */
  function openPanel() {
    flushSync(() => setOpen(true));
    document.getElementById(`${ID_PREFIX}-message`)?.focus({ preventScroll: true });
  }

  /** Closes the panel and focuses the bubble (explicitly: Safari does not focus clicked buttons). */
  function closePanel() {
    flushSync(() => setOpen(false));
    bubbleRef.current?.focus({ preventScroll: true });
  }

  /** In the sheet, following any link closes it, even one to the page already shown. */
  function onPanelClick(event: MouseEvent<HTMLElement>) {
    if (!sheet || !(event.target instanceof Element)) return;
    if (event.target.closest("a[href]")) closePanel();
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
      flushSync(() => setOpen(false));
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
      data-layout={shown ? layout.mode : undefined}
      hidden={onHome}
      onFocus={() => {
        focusInside.current = true;
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) focusInside.current = false;
      }}
      className={cx(
        // Defaults until the dock is measured; `useChatDockLayout` overrides them inline.
        "[--chat-dock-bottom:1rem] [--chat-dock-max-h:calc(100dvh-2rem)]",
        "sm:[--chat-dock-bottom:1.5rem] sm:[--chat-dock-max-h:calc(100dvh-3rem)]",
        "[--chat-sheet-h:100dvh] [--chat-sheet-top:0px]",
        "pointer-events-none fixed right-4 bottom-(--chat-dock-bottom) sm:right-6",
        "flex max-h-(--chat-dock-max-h) flex-col-reverse items-end gap-3",
        // The sheet covers the header and the toasts (z-50); the skip link (z-60) stays above.
        sheet ? "z-55" : "z-40",
      )}
    >
      <ChatBubble
        ref={bubbleRef}
        open={shown}
        hidden={sheet}
        controls={PANEL_ID}
        onToggle={() => (shown ? closePanel() : openPanel())}
      />
      <section
        id={PANEL_ID}
        role="dialog"
        aria-labelledby={`${ID_PREFIX}-heading`}
        aria-modal={sheet || undefined}
        tabIndex={-1}
        hidden={!shown}
        onClick={onPanelClick}
        data-testid="chat-widget-panel"
        className={cx(
          "pointer-events-auto flex min-h-0 flex-col focus:outline-none motion-safe:animate-palette-in",
          sheet
            ? "fixed inset-x-0 top-(--chat-sheet-top) h-(--chat-sheet-h) bg-surface p-3 inset-shadow-rune sm:px-6"
            : cx(
                CARD_PANEL,
                "relative h-[38rem] w-[24rem] shadow-glow-lg",
                layout.compact ? "p-3" : "p-4",
              ),
        )}
      >
        <ChatPanel
          idPrefix={ID_PREFIX}
          ownerName={ownerName}
          className={cx("min-h-0 flex-1", sheet && "mx-auto w-full max-w-2xl")}
          logClassName="min-h-0 flex-1"
          compact={layout.compact}
          headerAction={
            sheet && (
              <ChatIconButton
                type="button"
                label="Close chat"
                icon="close"
                tooltipSide="bottom"
                onClick={closePanel}
                data-testid="chat-widget-close"
              />
            )
          }
        />
      </section>
    </div>
  );
}
