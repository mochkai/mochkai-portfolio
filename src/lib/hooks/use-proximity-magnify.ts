"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { magnifyScale } from "@/lib/magnify";

/**
 * Marks the part of a node that magnifies (its disc, ring and icon; never its hit target). Its
 * value is the node's id.
 */
export const MAGNIFY_ATTRIBUTE = "data-magnify";

/**
 * Where the pointer counts as away from the map even inside its frame: the skill card, the
 * open node's emblem and the floating toolbars (marked `data-map-toolbar`).
 */
const AWAY_SELECTOR = '[role="dialog"], [data-testid="skill-map-emblem"], [data-map-toolbar]';

/**
 * Dock-style proximity magnification: while a mouse or pen hovers over `container`, every
 * element in it marked with {@link MAGNIFY_ATTRIBUTE} scales up the nearer its node's centre is
 * to the pointer (see `magnifyScale`, measured in screen px).
 *
 * - No layout thrash and no React state: pointer moves, scrolls and view changes are coalesced
 *   into one `requestAnimationFrame`, which reads the frame's box and the element under the
 *   pointer once, computes every node's screen position from the map maths (`locate`), and only
 *   then writes each element's CSS `scale`. The elements scale about their own centre
 *   (`transform-box: fill-box`), so nothing moves, and connectors and labels are untouched.
 * - When the map moves under a still pointer (a zoom, an ease, Centre, Full view, a page scroll)
 *   the sizes follow, from the last pointer position.
 * - Touch pointers are ignored. Over the skill card, the emblem or a toolbar, when the pointer
 *   leaves, or when `enabled` turns `false` (reduced motion, no hover-capable pointer, a drag),
 *   every element returns to its size.
 *
 * @param container - The element to listen on and search (the map frame), or `null`.
 * @param enabled - Whether magnification may run right now.
 * @param locate - A node's centre in the container, in CSS px from its top-left corner, by id
 *   (or `null` when unknown). Read when a frame runs, so it may change every render.
 * @param revision - Changes whenever the map moves (the `viewBox`), to re-apply the sizes.
 */
export function useProximityMagnify(
  container: HTMLElement | null,
  enabled: boolean,
  locate: (id: string) => { x: number; y: number } | null,
  revision: string,
): void {
  const where = useEffectEvent((id: string) => locate(id));
  // Re-applies the sizes for the last pointer position (set by the effect below).
  const refresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (container === null) return;
    /** Every magnifying element in the container right now. */
    const targets = () => container.querySelectorAll<SVGElement>(`[${MAGNIFY_ATTRIBUTE}]`);
    /** Returns every element to its normal size. */
    const reset = () => {
      for (const target of targets()) target.style.removeProperty("scale");
    };
    if (!enabled) {
      reset();
      return;
    }
    let frame: number | null = null;
    let pointer: { x: number; y: number } | null = null;

    /** One frame: read once, compute every size, then write them all. */
    const apply = () => {
      frame = null;
      if (pointer === null) return;
      // Reads.
      const box = container.getBoundingClientRect();
      const hit = document.elementFromPoint(pointer.x, pointer.y);
      const inside =
        pointer.x >= box.left &&
        pointer.x <= box.right &&
        pointer.y >= box.top &&
        pointer.y <= box.bottom &&
        hit !== null &&
        container.contains(hit) &&
        hit.closest(AWAY_SELECTOR) === null;
      // Compute.
      const sizes: [SVGElement, number][] = [];
      for (const target of targets()) {
        const centre = inside ? where(target.getAttribute(MAGNIFY_ATTRIBUTE) ?? "") : null;
        const distance =
          centre === null
            ? Number.POSITIVE_INFINITY
            : Math.hypot(box.left + centre.x - pointer.x, box.top + centre.y - pointer.y);
        sizes.push([target, magnifyScale(distance)]);
      }
      // Writes.
      for (const [target, scale] of sizes) {
        if (scale === 1) target.style.removeProperty("scale");
        else target.style.setProperty("scale", scale.toFixed(3));
      }
    };
    /** Schedules one frame, if a pointer is known. */
    const schedule = () => {
      if (pointer !== null) frame ??= requestAnimationFrame(apply);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    };
    const onLeave = () => {
      pointer = null;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      reset();
    };
    container.addEventListener("pointermove", onMove, { passive: true });
    container.addEventListener("pointerleave", onLeave);
    window.addEventListener("scroll", schedule, { passive: true });
    refresh.current = schedule;
    return () => {
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", schedule);
      if (frame !== null) cancelAnimationFrame(frame);
      refresh.current = null;
      reset();
    };
  }, [container, enabled]);

  // The map moved under a still pointer: size the nodes again for where they are now.
  useEffect(() => {
    refresh.current?.();
  }, [revision]);
}
