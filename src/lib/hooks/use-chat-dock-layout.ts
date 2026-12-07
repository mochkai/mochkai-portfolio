"use client";

import { type RefObject, useEffect } from "react";
import { computeChatDockLayout, type DockRect } from "@/lib/chat/dock-layout";

/** Marks floating UI the chat dock keeps clear of (the achievement and Easter egg toasts). */
export const CHAT_DOCK_AVOID_ATTRIBUTE = "data-chat-dock-avoid";

/** Marks the site header (the HUD), which the chat dock never covers. */
export const SITE_HEADER_ATTRIBUTE = "data-site-header";

/** Tailwind's `sm` breakpoint, from which the dock sits 24 px from the edges instead of 16. */
const WIDE_QUERY = "(min-width: 40rem)";

/** Space between the dock and the header or a toast (px). */
const DOCK_GAP_PX = 12;

/** A plain copy of an element's box. */
function rectOf(element: Element): DockRect {
  const { top, bottom, left, right } = element.getBoundingClientRect();
  return { top, bottom, left, right };
}

/**
 * Keeps the floating chat dock (#53) inside the visible screen, clear of the site header, the
 * on-screen keyboard and the toasts. It measures the page (layout and visual viewport, the
 * header's bottom edge, every `[data-chat-dock-avoid]` element) with
 * {@link computeChatDockLayout} and writes the result to the dock as two CSS custom properties,
 * `--chat-dock-bottom` and `--chat-dock-max-h`, so React does not re-render on scroll.
 *
 * It re-measures (at most once a frame) on scroll, resize, visual viewport changes (the keyboard
 * opening or closing, pinch zoom), DOM changes (a toast appearing or going) and when `open`
 * changes the dock's width. Without the Visual Viewport API the layout viewport is used.
 *
 * @param dockRef - The dock element.
 * @param active - Whether the dock is shown (it is hidden on Home); nothing runs while false.
 * @param open - Whether the panel is open; the dock is re-measured when it changes.
 */
export function useChatDockLayout(
  dockRef: RefObject<HTMLElement | null>,
  active: boolean,
  open: boolean,
): void {
  useEffect(() => {
    const dock = dockRef.current;
    if (!active || !dock) return;
    let frame = 0;

    /** Measures the page and moves the dock. */
    function measure() {
      frame = 0;
      if (!dock) return;
      const visual = window.visualViewport;
      const header = document.querySelector(`[${SITE_HEADER_ATTRIBUTE}]`);
      const wide = typeof window.matchMedia === "function" && window.matchMedia(WIDE_QUERY).matches;
      const layout = computeChatDockLayout({
        viewportHeight: window.innerHeight,
        visualTop: visual?.offsetTop ?? 0,
        visualHeight: visual?.height ?? window.innerHeight,
        headerBottom: header ? header.getBoundingClientRect().bottom : 0,
        edge: wide ? 24 : 16,
        gap: DOCK_GAP_PX,
        dock: rectOf(dock),
        obstacles: Array.from(document.querySelectorAll(`[${CHAT_DOCK_AVOID_ATTRIBUTE}]`), rectOf),
      });
      dock.style.setProperty("--chat-dock-bottom", `${layout.bottom}px`);
      dock.style.setProperty("--chat-dock-max-h", `${layout.maxHeight}px`);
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
}
