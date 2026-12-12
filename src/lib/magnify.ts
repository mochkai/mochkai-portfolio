import {
  SKILL_MAP_METRICS,
  drawnRadius,
  type LabelSide,
  type SkillMapNodeKind,
} from "./skill-tree";

/*
 * Dock-style proximity magnification for the skill map: nodes near a hovering pointer grow.
 * Pure maths here (unit-tested); the DOM side is `useProximityMagnify`. Distances are in map
 * units, so the effect keeps its proportions to the nodes at every zoom.
 */

/** The largest scale per node kind. The bigger the node, the less it needs to grow. */
export const MAGNIFY_MAX: Record<SkillMapNodeKind, number> = { start: 1.25, hub: 1.35, skill: 1.5 };

/** How far past a node's edge the pointer still magnifies it, in map units. */
export const MAGNIFY_REACH = 92;

/** A magnified node may grow over this share of the gap to its label before the label moves. */
const LABEL_SLACK = 0.25;

/** Time constant of the easing towards a new size, in ms: about 95 % there after three of them. */
const EASE_MS = 55;

/** Closer than this to its target, a size counts as settled. */
const SETTLED = 0.002;

/**
 * How much a node is magnified for a pointer `distance` from its centre: the kind's maximum
 * anywhere over the node itself, then easing smoothly (a half cosine, flat at both ends, so
 * nothing pops) down to exactly 1 at {@link MAGNIFY_REACH} past its edge.
 *
 * @param distance - Distance from the pointer to the node's centre, in map units.
 * @param kind - The node kind.
 * @returns The scale, from 1 to `MAGNIFY_MAX[kind]`.
 */
export function magnifyScale(distance: number, kind: SkillMapNodeKind): number {
  const past = Math.max(0, distance - drawnRadius(kind)) / MAGNIFY_REACH;
  if (!(past < 1)) return 1;
  return 1 + (MAGNIFY_MAX[kind] - 1) * ((Math.cos(Math.PI * past) + 1) / 2);
}

/**
 * One frame of easing towards a target scale, the same speed at any frame rate.
 *
 * @param current - The scale now.
 * @param target - The scale to reach.
 * @param elapsedMs - Time since the last frame.
 * @returns The next scale; exactly `target` once it is as good as there.
 */
export function easeScale(current: number, target: number, elapsedMs: number): number {
  const next = target + (current - target) * Math.exp(-elapsedMs / EASE_MS);
  return Math.abs(next - target) < SETTLED ? target : next;
}

/**
 * How far a node's label moves away from it, so the magnified node never covers its own name.
 *
 * @param scale - The node's scale.
 * @param kind - The node kind.
 * @param side - The side of the node the label is on.
 * @returns The offset in map units.
 */
export function labelShift(
  scale: number,
  kind: SkillMapNodeKind,
  side: LabelSide,
): { x: number; y: number } {
  const grown = (scale - 1) * (drawnRadius(kind) - SKILL_MAP_METRICS.labelGap * LABEL_SLACK);
  const along = { below: [0, 1], above: [0, -1], right: [1, 0], left: [-1, 0] } as const;
  const [x, y] = along[side];
  return { x: x * grown || 0, y: y * grown || 0 };
}
