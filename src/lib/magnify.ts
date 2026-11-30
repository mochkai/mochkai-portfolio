/*
 * Dock-style proximity magnification for the skill map: nodes near a hovering pointer grow a
 * little. Pure maths here (unit-tested); the DOM side is `useProximityMagnify`.
 */

/** The largest scale a node reaches, with the pointer on its centre. */
export const MAGNIFY_MAX = 1.25;

/** Distance from a node's centre, in screen (CSS) px, at which it is back to its normal size. */
export const MAGNIFY_RADIUS_PX = 120;

/**
 * How much a node is magnified for a pointer `distance` px from its centre: `max` at the
 * centre, easing smoothly (a half cosine, flat at both ends, so nothing pops) down to exactly 1
 * at `radius` and beyond.
 *
 * @param distance - Screen distance from the pointer to the node's centre, in CSS px.
 * @param max - The scale at distance 0.
 * @param radius - The distance at which the scale is back to 1.
 * @returns The scale, from 1 to `max`.
 */
export function magnifyScale(
  distance: number,
  max: number = MAGNIFY_MAX,
  radius: number = MAGNIFY_RADIUS_PX,
): number {
  if (!(distance < radius) || radius <= 0) return 1;
  const t = Math.max(0, distance) / radius;
  return 1 + (max - 1) * ((Math.cos(Math.PI * t) + 1) / 2);
}
