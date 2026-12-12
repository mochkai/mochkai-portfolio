"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { easeScale, labelShift, magnifyScale } from "@/lib/magnify";
import type { LabelSide, SkillMapNodeKind } from "@/lib/skill-tree";

/**
 * Marks the part of a node that magnifies (its disc, ring and icon; never its hit target). Its
 * value is the node's id.
 */
export const MAGNIFY_ATTRIBUTE = "data-magnify";

/** Marks a node's label, which steps aside while the node is magnified. Its value is the id. */
export const MAGNIFY_LABEL_ATTRIBUTE = "data-magnify-label";

/** Marks the one `<use>` element that redraws the nearest node above its neighbours. */
export const MAGNIFY_TOP_ATTRIBUTE = "data-magnify-top";

/**
 * Where the pointer counts as away from the map even inside its frame: the skill card, the
 * open node's emblem and the floating toolbars (marked `data-map-toolbar`).
 */
const AWAY_SELECTOR = '[role="dialog"], [data-testid="skill-map-emblem"], [data-map-toolbar]';

/** The longest step the easing takes in one frame, in ms (after a stall it never jumps). */
const MAX_FRAME_MS = 50;

/** Where a node is, for {@link useProximityMagnify}. */
export interface MagnifyNode {
  kind: SkillMapNodeKind;
  /** The centre in the map frame, in CSS px from its top-left corner. */
  frame: { x: number; y: number };
  /** The centre on the map, in map units. */
  map: { x: number; y: number };
  /** CSS px per map unit. */
  scale: number;
}

/** Options for {@link useProximityMagnify}. */
export interface ProximityMagnifyOptions {
  /** Whether magnification may run right now; when it may not, nodes ease back to their size. */
  enabled: boolean;
  /** Reduced motion: nodes return to their size at once. */
  instant: boolean;
  /**
   * Where a node is, by id, or `null` for one that must not magnify. Read when a frame runs, so
   * it may change every render.
   */
  locate: (id: string) => MagnifyNode | null;
  /** Changes whenever the map moves or its nodes change, to re-apply the sizes. */
  revision: string;
}

/**
 * Dock-style proximity magnification: while a mouse or pen hovers over `container`, every
 * element in it marked with {@link MAGNIFY_ATTRIBUTE} scales up the nearer the pointer is to its
 * node (see `magnifyScale`), and its label steps aside.
 *
 * - No layout thrash and no React state: pointer moves, scrolls and view changes only ask for an
 *   animation frame. A frame reads the frame's box and the element under the pointer once (only
 *   when something moved), computes every node's target from the map maths (`locate`), and then
 *   writes the CSS `scale` of the elements still easing towards theirs. The loop stops as soon as
 *   every size is settled.
 * - SVG paints in DOM order, so a `<use>` ({@link MAGNIFY_TOP_ATTRIBUTE}) above all nodes
 *   mirrors the nearest one: it covers its neighbours while the DOM and focus order stay as is.
 * - When the map moves under a still pointer (a zoom, an ease, Centre, Full view, a page scroll)
 *   the sizes follow, from the last pointer position.
 * - Touch pointers are ignored. Over the skill card, the emblem or a toolbar, when the pointer
 *   leaves, or when `enabled` turns `false` (reduced motion, no hover-capable pointer, a drag),
 *   every element returns to its size.
 *
 * @param container - The element to listen on and search (the map frame), or `null`.
 * @param options - See {@link ProximityMagnifyOptions}.
 */
export function useProximityMagnify(
  container: HTMLElement | null,
  { enabled, instant, locate, revision }: ProximityMagnifyOptions,
): void {
  // The latest props for the frame loop, without restarting it.
  const where = useEffectEvent((id: string) => locate(id));
  const active = useEffectEvent(() => enabled);
  const still = useEffectEvent(() => instant);
  // Sizes the nodes again for the last pointer position (set by the effect below).
  const refresh = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (container === null) return;
    let frame: number | null = null;
    let last = 0;
    let pointer: { x: number; y: number } | null = null;
    /** Something moved since the targets were computed. */
    let stale = false;
    /** The elements magnified or on their way, with their scale now and their target. */
    const sizes = new Map<SVGElement, { now: number; target: number }>();
    let top: SVGElement | null = null;

    /** Computes every node's target scale and the nearest node. */
    const retarget = () => {
      stale = false;
      for (const [element, size] of sizes) {
        size.target = 1;
        if (!element.isConnected) sizes.delete(element);
      }
      if (pointer === null || !active()) return;
      const box = container.getBoundingClientRect();
      const hit = document.elementFromPoint(pointer.x, pointer.y);
      if (hit === null || !container.contains(hit) || hit.closest(AWAY_SELECTOR)) return;
      let nearest = Number.POSITIVE_INFINITY;
      for (const element of container.querySelectorAll<SVGElement>(`[${MAGNIFY_ATTRIBUTE}]`)) {
        const node = where(element.getAttribute(MAGNIFY_ATTRIBUTE) ?? "");
        if (node === null) continue;
        const distance =
          Math.hypot(box.left + node.frame.x - pointer.x, box.top + node.frame.y - pointer.y) /
          node.scale;
        const target = magnifyScale(distance, node.kind);
        if (target === 1) continue;
        sizes.set(element, { now: sizes.get(element)?.now ?? 1, target });
        if (distance < nearest) {
          nearest = distance;
          top = element;
        }
      }
    };

    /** Writes one node's scale and its label's offset. */
    const write = (element: SVGElement, scale: number) => {
      const id = element.getAttribute(MAGNIFY_ATTRIBUTE) ?? "";
      const label = container.querySelector<SVGElement>(
        `[${MAGNIFY_LABEL_ATTRIBUTE}="${CSS.escape(id)}"]`,
      );
      const node = where(id);
      if (scale === 1 || node === null) {
        element.style.removeProperty("scale");
        label?.style.removeProperty("translate");
        return;
      }
      element.style.setProperty("scale", scale.toFixed(3));
      if (!label) return;
      const side = (label.getAttribute("data-label-side") ?? "below") as LabelSide;
      const shift = labelShift(scale, node.kind, side);
      label.style.setProperty("translate", `${shift.x.toFixed(2)}px ${shift.y.toFixed(2)}px`);
    };

    /** Points the `<use>` at the nearest node, or at nothing. */
    const writeTop = () => {
      const use = container.querySelector<SVGElement>(`[${MAGNIFY_TOP_ATTRIBUTE}]`);
      const size = top === null ? undefined : sizes.get(top);
      const node = top === null ? null : where(top.getAttribute(MAGNIFY_ATTRIBUTE) ?? "");
      const drawing = top?.querySelector("[id]");
      if (!size || !node || !drawing || !top?.isConnected) {
        top = null;
        use?.removeAttribute("href");
        return;
      }
      use?.setAttribute("href", `#${drawing.id}`);
      use?.setAttribute(
        "transform",
        `translate(${node.map.x},${node.map.y}) scale(${size.now.toFixed(3)})`,
      );
    };

    /** One frame: new targets if anything moved, then one easing step for every size. */
    const step = (now: number) => {
      frame = null;
      if (stale) retarget();
      const elapsed = Math.min(MAX_FRAME_MS, now - last);
      last = now;
      let moving = false;
      for (const [element, size] of sizes) {
        size.now = still() ? size.target : easeScale(size.now, size.target, elapsed);
        write(element, size.now);
        if (size.now !== size.target) moving = true;
        else if (size.target === 1) sizes.delete(element);
      }
      writeTop();
      if (moving) frame = requestAnimationFrame(step);
    };
    /** Asks for a frame (one at a time) that computes new targets. */
    const schedule = () => {
      if (pointer === null && sizes.size === 0) return;
      stale = true;
      if (frame !== null) return;
      // The loop was idle: the first step is a normal frame's, not the time since the last move.
      last = performance.now() - 16;
      frame = requestAnimationFrame(step);
    };
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer = { x: event.clientX, y: event.clientY };
      schedule();
    };
    const onLeave = () => {
      pointer = null;
      schedule();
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
      for (const element of sizes.keys()) write(element, 1);
      top = null;
      writeTop();
    };
  }, [container]);

  // The map moved under a still pointer, or magnifying was switched on or off.
  useEffect(() => {
    refresh.current?.();
  }, [revision, enabled]);
}
