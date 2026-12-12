import type { Box } from "@/lib/skill-tree";

/*
 * Pan and zoom maths for the skill map. A view is a centre in map units plus a scale (CSS px
 * per map unit); the SVG `viewBox` is derived from it and the frame size, so the map never
 * letterboxes once the client has measured the frame. Panning is never constrained (the whole
 * map may be dragged out of view; Centre brings it back); only the scale has limits. Everything
 * here is pure, so the interaction rules (zoom limits, fit, the drag-vs-click threshold) are
 * unit-tested.
 */

/** A point in map units or in frame pixels, depending on the function. */
export interface Point {
  x: number;
  y: number;
}

/** A frame size in CSS px. */
export interface Size {
  width: number;
  height: number;
}

/** What part of the map is on screen: its centre in map units and CSS px per map unit. */
export interface MapView {
  cx: number;
  cy: number;
  scale: number;
}

/** The zoom range for one map in one frame. */
export interface ZoomLimits {
  min: number;
  max: number;
}

/** Pointer travel, in CSS px, after which a press becomes a drag (and never a click). */
export const DRAG_THRESHOLD_PX = 6;

/** Smallest readable label size, in CSS px: the visitor can always zoom in well past it. */
export const MIN_LABEL_PX = 10.5;

/**
 * The map's default scale, in CSS px per map unit: the start view, Centre and every open skill
 * card use it, whatever the number of skills. At 1, map units are CSS px, so skill names are
 * 13 px and skill discs 46 px across. Only the Constellation's start view on a phone is zoomed
 * out from it ({@link startScale}).
 */
export const DEFAULT_SCALE = 1;

/**
 * The furthest the start view zooms out on a narrow frame. At this scale a skill's ring is still
 * about 20 px across.
 */
export const MIN_START_SCALE = 0.35;

/** Most zoomed-in scale: 2.5 CSS px per map unit. */
export const MAX_SCALE = 2.5;

/** Zoom step for the + and − buttons and keys. */
export const ZOOM_STEP = 1.4;

/** Space kept between a focused node and the frame edge when it is panned into view. */
export const FOCUS_MARGIN_PX = 48;

/**
 * Whether a pointer has moved far enough from where it went down to count as a drag.
 *
 * @param start - Where the pointer went down, in px.
 * @param current - Where it is now, in px.
 * @param threshold - Travel that makes it a drag.
 * @returns `true` once the press is a drag; a press that never gets here is a click.
 */
export function isDrag(start: Point, current: Point, threshold = DRAG_THRESHOLD_PX): boolean {
  return Math.hypot(current.x - start.x, current.y - start.y) >= threshold;
}

/**
 * The view that shows the whole box, centred, as large as the frame allows.
 *
 * @param bounds - The map's fitted box.
 * @param frame - The frame size.
 * @returns The fitted view.
 */
export function fitView(bounds: Box, frame: Size): MapView {
  return {
    cx: bounds.x + bounds.width / 2,
    cy: bounds.y + bounds.height / 2,
    scale: Math.min(frame.width / bounds.width, frame.height / bounds.height),
  };
}

/**
 * The part of the frame the full view fits the map into: the frame less `inset` px at the top
 * and the bottom (the faded edge bands where the toolbars float), so every node shows clear of
 * the toolbars. A very short frame keeps at least half its height.
 *
 * @param frame - The frame size.
 * @param inset - The space to keep clear at the top and at the bottom, in CSS px.
 * @returns The area to fit into (as wide as the frame, centred in it).
 */
export function fitArea(frame: Size, inset: number): Size {
  const trim = Math.min(Math.max(inset, 0), frame.height / 4);
  return { width: frame.width, height: frame.height - trim * 2 };
}

/**
 * The scale at which a label of `fontSize` map units is `minPx` CSS px tall.
 *
 * @param fontSize - The smallest label's font size, in map units.
 * @param minPx - The smallest readable size, in CSS px.
 * @returns The scale.
 */
export function readableScale(fontSize: number, minPx = MIN_LABEL_PX): number {
  return minPx / fontSize;
}

/**
 * The zoom range: out to a little past the full view (or the readable or default scale, if
 * smaller), in to {@link MAX_SCALE} (or further, if even the readable scale is larger). It
 * always contains the full view and {@link DEFAULT_SCALE}.
 *
 * @param fit - The scale of {@link fitView}.
 * @param readable - From {@link readableScale}.
 * @returns The limits.
 */
export function zoomLimits(fit: number, readable: number): ZoomLimits {
  return {
    min: Math.min(fit, readable, DEFAULT_SCALE) * 0.85,
    max: Math.max(MAX_SCALE, readable * 2, DEFAULT_SCALE),
  };
}

/**
 * Keeps a view's scale inside the zoom range. The position is left alone: panning is never
 * constrained.
 *
 * @param view - Any view.
 * @param limits - The zoom range.
 * @returns The view itself when its scale is in range, else a copy with the scale clamped.
 */
export function clampScale(view: MapView, limits: ZoomLimits): MapView {
  const scale = Math.min(Math.max(view.scale, limits.min), limits.max);
  return scale === view.scale ? view : { ...view, scale };
}

/** What a start view centred on the start node should show, as distances from that node. */
export interface StartReach {
  /** Reach of the nearest nodes (the hubs), in map units. */
  near: Point;
  /** Reach of everything the visitor should see at once (the first ring of skills too). */
  far: Point;
}

/**
 * The scale the map opens at around its start node. Where even the nearest nodes do not fit side
 * by side at {@link DEFAULT_SCALE} (a phone), the map opens zoomed out just enough to show
 * `reach.far` as well, but never past {@link MIN_START_SCALE}. Any wider frame keeps the default.
 *
 * @param area - The part of the frame clear of the toolbars ({@link fitArea}).
 * @param reach - What should be visible around the start node.
 * @returns The scale.
 */
export function startScale(area: Size, reach: StartReach): number {
  if (area.width >= reach.near.x * 2 * DEFAULT_SCALE) return DEFAULT_SCALE;
  const fit = Math.min(area.width / (reach.far.x * 2), area.height / (reach.far.y * 2));
  return Math.min(DEFAULT_SCALE, Math.max(MIN_START_SCALE, fit));
}

/** Pins the start node near the frame's top (the World tree, which starts there). */
export interface StartPin {
  /** The frame size. */
  frame: Size;
  /** How far the start node's highest drawn point (its label) is above its centre, in map units. */
  above: number;
  /** Space kept between that highest point and the frame's top edge, in CSS px. */
  topPx: number;
}

/**
 * The view the map opens at (and returns to with Centre), at {@link DEFAULT_SCALE} unless told
 * otherwise ({@link startScale}): the start node exactly in the middle of the frame, or, with a
 * `pin` (the World tree, which starts at the top), horizontally centred with its highest
 * point `pin.topPx` below the frame's top, so the tree fills the frame below it with no empty
 * space above. The rest of the map is a pan away; Full view ({@link fitView})
 * shows it all.
 *
 * @param start - The start node's position, in map units.
 * @param scale - The scale to open at.
 * @param pin - Pin the start node near the top instead of centring it.
 * @returns The start view.
 */
export function startView(start: Point, scale: number = DEFAULT_SCALE, pin?: StartPin): MapView {
  if (!pin) return { cx: start.x, cy: start.y, scale };
  const frameY = pin.topPx + pin.above * scale;
  return { cx: start.x, cy: start.y + (pin.frame.height / 2 - frameY) / scale, scale };
}

/**
 * The SVG `viewBox` for a view in a frame.
 *
 * @param view - The view.
 * @param frame - The frame size.
 * @returns `minX minY width height`, rounded to 0.01 units.
 */
export function viewBoxFor(view: MapView, frame: Size): string {
  const width = frame.width / view.scale;
  const height = frame.height / view.scale;
  const round = (value: number) => Math.round(value * 100) / 100 + 0;
  return [view.cx - width / 2, view.cy - height / 2, width, height].map(round).join(" ");
}

/**
 * The `viewBox` of a box, as the server renders it before any view exists.
 *
 * @param box - A box in map units.
 * @returns `minX minY width height`.
 */
export function boxViewBox(box: Box): string {
  return `${box.x} ${box.y} ${box.width} ${box.height}`;
}

/**
 * Converts a frame pixel position to map units.
 *
 * @param view - The view.
 * @param frame - The frame size.
 * @param px - A position in the frame, from its top-left corner.
 * @returns The map point under it.
 */
export function frameToMap(view: MapView, frame: Size, px: Point): Point {
  return {
    x: view.cx + (px.x - frame.width / 2) / view.scale,
    y: view.cy + (px.y - frame.height / 2) / view.scale,
  };
}

/**
 * Moves the view by a pointer drag: the map follows the pointer.
 *
 * @param view - The view.
 * @param dx - Horizontal drag, in CSS px.
 * @param dy - Vertical drag, in CSS px.
 * @returns The moved view (not clamped).
 */
export function panBy(view: MapView, dx: number, dy: number): MapView {
  return { ...view, cx: view.cx - dx / view.scale, cy: view.cy - dy / view.scale };
}

/**
 * Zooms by `factor` around a fixed frame point: the map point under `anchor` stays under it.
 * The scale is kept inside the zoom range; the position is not constrained.
 *
 * @param view - The view.
 * @param factor - Above 1 zooms in, below 1 zooms out.
 * @param anchor - The fixed point, in frame px (the frame centre for buttons and keys).
 * @param frame - The frame size.
 * @param limits - The zoom range.
 * @returns The zoomed view.
 */
export function zoomAt(
  view: MapView,
  factor: number,
  anchor: Point,
  frame: Size,
  limits: ZoomLimits,
): MapView {
  const scale = Math.min(Math.max(view.scale * factor, limits.min), limits.max);
  const fixed = frameToMap(view, frame, anchor);
  // Solve for the centre that keeps `fixed` under `anchor` at the new scale.
  const cx = fixed.x - (anchor.x - frame.width / 2) / scale;
  const cy = fixed.y - (anchor.y - frame.height / 2) / scale;
  return { cx, cy, scale };
}

/**
 * The view during a two-finger pinch, from the view when the pinch began: zoomed by the change
 * in finger distance around the first midpoint, then moved with the midpoint.
 *
 * @param begin - The view when the second finger went down.
 * @param from - The two finger positions then, in frame px.
 * @param to - The two finger positions now.
 * @param frame - The frame size.
 * @param limits - The zoom range.
 * @returns The pinched view.
 */
export function pinchView(
  begin: MapView,
  from: readonly [Point, Point],
  to: readonly [Point, Point],
  frame: Size,
  limits: ZoomLimits,
): MapView {
  const distance = (pair: readonly [Point, Point]) =>
    Math.max(1, Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y));
  const middle = (pair: readonly [Point, Point]) => ({
    x: (pair[0].x + pair[1].x) / 2,
    y: (pair[0].y + pair[1].y) / 2,
  });
  const start = middle(from);
  const now = middle(to);
  const zoomed = zoomAt(begin, distance(to) / distance(from), start, frame, limits);
  return panBy(zoomed, now.x - start.x, now.y - start.y);
}

/**
 * The smallest pan that brings a node fully into the frame, with a margin. A node that is
 * already in view leaves the view unchanged (the same object), so focus never jiggles the map.
 *
 * @param view - The view.
 * @param frame - The frame size.
 * @param point - The node's centre, in map units.
 * @param radius - The node's radius (with its label), in map units.
 * @param margin - Space to keep from the frame edge, in CSS px.
 * @returns The panned view, or `view` itself when no pan is needed.
 */
export function ensureVisible(
  view: MapView,
  frame: Size,
  point: Point,
  radius: number,
  margin = FOCUS_MARGIN_PX,
): MapView {
  // Half the visible span in map units, less the node and margin; never negative.
  const reachX = Math.max(0, frame.width / 2 / view.scale - radius - margin / view.scale);
  const reachY = Math.max(0, frame.height / 2 / view.scale - radius - margin / view.scale);
  const shift = (centre: number, target: number, reach: number) =>
    target > centre + reach ? target - reach : target < centre - reach ? target + reach : centre;
  const cx = shift(view.cx, point.x, reachX);
  const cy = shift(view.cy, point.y, reachY);
  return cx === view.cx && cy === view.cy ? view : { ...view, cx, cy };
}

/**
 * Blends two views for an animated move; the scale blends geometrically so zooms feel even.
 *
 * @param from - The view at `t = 0`.
 * @param to - The view at `t = 1`.
 * @param t - Progress from 0 to 1 (already eased).
 * @returns The view in between.
 */
export function interpolateView(from: MapView, to: MapView, t: number): MapView {
  return {
    cx: from.cx + (to.cx - from.cx) * t,
    cy: from.cy + (to.cy - from.cy) * t,
    scale: from.scale * Math.pow(to.scale / from.scale, t),
  };
}

/**
 * Cubic ease-in-out for view animations.
 *
 * @param t - Linear progress from 0 to 1.
 * @returns Eased progress.
 */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/**
 * One frame of drag inertia: the velocity decays by `friction` per 16 ms frame.
 *
 * @param velocity - Current velocity, in CSS px per ms.
 * @param elapsedMs - Time since the last frame.
 * @param friction - Share of the velocity kept per 16 ms.
 * @returns The new velocity; `null` once it is too slow to matter, which ends the glide.
 */
export function decayVelocity(velocity: Point, elapsedMs: number, friction = 0.92): Point | null {
  const keep = Math.pow(friction, elapsedMs / 16);
  const next = { x: velocity.x * keep, y: velocity.y * keep };
  return Math.hypot(next.x, next.y) < 0.02 ? null : next;
}

/**
 * Whether two views are the same to within a rounding error (used to tell whether the map is
 * at its start view).
 *
 * @param a - A view.
 * @param b - Another view.
 * @returns `true` when they match.
 */
export function sameView(a: MapView, b: MapView): boolean {
  return (
    Math.abs(a.cx - b.cx) < 0.5 &&
    Math.abs(a.cy - b.cy) < 0.5 &&
    Math.abs(a.scale / b.scale - 1) < 0.005
  );
}

/**
 * The view that puts a map point at a given frame position, horizontally centred: how a
 * selected node is brought to the middle of the frame with room for its card below.
 *
 * @param view - The current view.
 * @param frame - The frame size.
 * @param point - The node's centre, in map units.
 * @param frameY - Where the node should sit, in frame px from the top.
 * @param scale - The scale of the new view (an open card uses {@link DEFAULT_SCALE}); defaults
 *   to the current one.
 * @returns The new view (not clamped).
 */
export function viewWithPointAt(
  view: MapView,
  frame: Size,
  point: Point,
  frameY: number,
  scale: number = view.scale,
): MapView {
  return {
    cx: point.x,
    cy: point.y + (frame.height / 2 - frameY) / scale,
    scale,
  };
}

/**
 * Converts a map point to a frame pixel position (the inverse of {@link frameToMap}).
 *
 * @param view - The view.
 * @param frame - The frame size.
 * @param point - A point in map units.
 * @returns Its position in the frame, from the frame's top-left corner, in CSS px.
 */
export function mapToFrame(view: MapView, frame: Size, point: Point): Point {
  return {
    x: (point.x - view.cx) * view.scale + frame.width / 2,
    y: (point.y - view.cy) * view.scale + frame.height / 2,
  };
}

/**
 * Where an opened node sits in the frame, in px from the top, so the node and its card together
 * (the emblem, `emblem` px above the node's centre, down to the card's bottom, which hangs from
 * the node's centre) are centred vertically between the top and bottom edge bands. A block
 * taller than that space keeps the emblem's top just below the top band.
 *
 * @param frameHeight - The frame height, in CSS px.
 * @param cardHeight - The card's rendered height, in CSS px.
 * @param reserve - Space to keep clear at the frame's top and bottom edges, in CSS px.
 * @param emblem - How far the node reaches above its centre, in CSS px.
 * @returns The node's target position, in frame px from the top.
 */
export function cardAnchorY(
  frameHeight: number,
  cardHeight: number,
  reserve: number,
  emblem = 0,
): number {
  // Centring the block from `anchor - emblem` to `anchor + cardHeight` in [reserve, H - reserve].
  const centred = (frameHeight - cardHeight + emblem) / 2;
  return Math.max(reserve + emblem, centred);
}

/**
 * How far to scroll the page (px, positive is down) so a block spanning `top` to `bottom` on
 * screen lies inside the visible area from `areaTop` to `areaBottom` (below a sticky header and
 * above the screen's bottom edge). It is 0 when the block is already inside, so the page never
 * moves for a block in view. A block taller than the area is aligned to the area's top.
 *
 * @param top - The block's top on screen, in px.
 * @param bottom - The block's bottom on screen, in px.
 * @param areaTop - The top of the visible area, in px.
 * @param areaBottom - The bottom of the visible area, in px.
 * @returns The page scroll needed, in px.
 */
export function revealScrollDelta(
  top: number,
  bottom: number,
  areaTop: number,
  areaBottom: number,
): number {
  if (top >= areaTop && bottom <= areaBottom) return 0;
  if (bottom - top > areaBottom - areaTop || top < areaTop) return top - areaTop;
  return bottom - areaBottom;
}
