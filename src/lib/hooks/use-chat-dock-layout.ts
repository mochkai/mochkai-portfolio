"use client";

import { type RefObject, useLayoutEffect, useState } from "react";
import {
  CHAT_DOCK_AVOID_ATTRIBUTE,
  CHAT_WIDE_QUERY,
  SITE_HEADER_ATTRIBUTE,
  chooseChatLayout,
  computeChatDockLayout,
  visibleArea,
  type ChatLayoutChoice,
  type DockRect,
} from "@/lib/chat/dock-layout";

/** Space between the dock and the header or a toast (px). */
const DOCK_GAP_PX = 12;

/** The docked panel's width from `sm` up (24 rem), and the bubble's (px). */
const PANEL_WIDTH_PX = 384;
const BUBBLE_WIDTH_PX = 56;

/** Before the first measurement (and on the server): docked, full spacing. */
const INITIAL_CHOICE: ChatLayoutChoice = { mode: "dock", compact: false };

/** A plain copy of an element's box. */
function rectOf(element: Element): DockRect {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  return { top, bottom, left, right };
}

/**
 * Lays out the floating chat (#53). It measures the page (layout and visual viewport, the
 * header's bottom edge, every `[data-chat-dock-avoid]` toast) and:
 *
 * - writes the docked placement ({@link computeChatDockLayout}) to the dock element as
 *   `--chat-dock-bottom` and `--chat-dock-max-h`, and the visible area (where a full sheet goes:
 *   above the on-screen keyboard, ignoring pinch zoom, {@link visibleArea}) as `--chat-sheet-top`
 *   and `--chat-sheet-h`, so React does not re-render on scroll;
 * - returns how the open chat is shown ({@link chooseChatLayout}): docked or a full sheet, and
 *   whether compact. Only a change of these re-renders.
 *
 * The dock's column is taken from the viewport width and whether the panel is open, never from
 * the dock's current box, so switching between dock and sheet cannot flip the choice back. It
 * re-measures (at most once a frame) on scroll, resize, visual viewport changes, DOM changes (a
 * toast appearing or going) and when `open` changes; the first measurement runs before paint.
 *
 * @param dockRef - The dock element.
 * @param active - Whether the dock is shown (it is hidden on Home); nothing runs while false.
 * @param open - Whether the panel is open.
 * @returns How the open chat is shown.
 */
export function useChatDockLayout(
  dockRef: RefObject<HTMLElement | null>,
  active: boolean,
  open: boolean,
): ChatLayoutChoice {
  const [choice, setChoice] = useState(INITIAL_CHOICE);

  useLayoutEffect(() => {
    const dock = dockRef.current;
    if (!active || !dock) return;
    let frame = 0;

    /** Measures the page, places the dock and the sheet, and updates the choice. */
    function measure() {
      frame = 0;
      if (!dock) return;
      const viewportHeight = window.innerHeight;
      const visible = visibleArea({ viewportHeight, visual: window.visualViewport ?? null });
      const header = document.querySelector(`[${SITE_HEADER_ATTRIBUTE}]`);
      const wide =
        typeof window.matchMedia === "function" && window.matchMedia(CHAT_WIDE_QUERY).matches;
      const edge = wide ? 24 : 16;
      const right = document.documentElement.clientWidth - edge;
      const layout = computeChatDockLayout({
        viewportHeight,
        visualTop: visible.top,
        visualHeight: visible.height,
        headerBottom: header ? header.getBoundingClientRect().bottom : 0,
        edge,
        gap: DOCK_GAP_PX,
        dock: { left: right - (open && wide ? PANEL_WIDTH_PX : BUBBLE_WIDTH_PX), right },
        obstacles: Array.from(document.querySelectorAll(`[${CHAT_DOCK_AVOID_ATTRIBUTE}]`), rectOf),
      });
      dock.style.setProperty("--chat-dock-bottom", `${layout.bottom}px`);
      dock.style.setProperty("--chat-dock-max-h", `${layout.maxHeight}px`);
      dock.style.setProperty("--chat-sheet-top", `${visible.top}px`);
      dock.style.setProperty("--chat-sheet-h", `${visible.height}px`);
      const next = chooseChatLayout({
        wide,
        dockMaxHeight: layout.maxHeight,
        sheetHeight: visible.height,
      });
      setChoice((current) =>
        current.mode === next.mode && current.compact === next.compact ? current : next,
      );
    }

    /** Measures on the next frame, once however many events arrive. */
    function schedule() {
      if (frame === 0) frame = requestAnimationFrame(measure);
    }

    measure();
    const visual = window.visualViewport;
    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, { passive: true });
    visual?.addEventListener("resize", schedule);
    visual?.addEventListener("scroll", schedule);
    // Toasts come and go anywhere in the body; only added or removed nodes matter.
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule);
      visual?.removeEventListener("resize", schedule);
      visual?.removeEventListener("scroll", schedule);
      observer.disconnect();
    };
  }, [dockRef, active, open]);

  return choice;
}
