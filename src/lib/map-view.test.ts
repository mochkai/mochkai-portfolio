import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCALE,
  DRAG_THRESHOLD_PX,
  MAX_SCALE,
  MIN_LABEL_PX,
  MIN_START_SCALE,
  boxViewBox,
  cardAnchorY,
  revealScrollDelta,
  clampScale,
  decayVelocity,
  easeInOutCubic,
  fitArea,
  ensureVisible,
  fitView,
  frameToMap,
  interpolateView,
  isDrag,
  mapToFrame,
  panBy,
  pinchView,
  readableScale,
  sameView,
  startScale,
  startView,
  viewBoxFor,
  viewWithPointAt,
  zoomAt,
  zoomLimits,
} from "./map-view";

/** A 1000 x 800 map from (-500, -400). */
const bounds = { x: -500, y: -400, width: 1000, height: 800 };
const desktop = { width: 800, height: 640 };
const phone = { width: 340, height: 560 };
const limits = zoomLimits(fitView(bounds, phone).scale, readableScale(13));

describe("isDrag (the drag-vs-click threshold)", () => {
  it("is a click below the threshold and a drag from it on", () => {
    expect(isDrag({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(false);
    expect(isDrag({ x: 0, y: 0 }, { x: DRAG_THRESHOLD_PX, y: 0 })).toBe(true);
    expect(isDrag({ x: 10, y: 10 }, { x: 10, y: 4 })).toBe(true);
    expect(isDrag({ x: 0, y: 0 }, { x: 9, y: 0 }, 10)).toBe(false);
  });
});

describe("fitView and startView", () => {
  it("fits the whole box, centred, as large as the frame allows", () => {
    expect(fitView(bounds, desktop)).toEqual({ cx: 0, cy: 0, scale: 0.8 });
    expect(fitView(bounds, phone).scale).toBeCloseTo(0.34);
  });

  it("opens with the start node in the middle at the fixed default scale, whatever the map", () => {
    expect(DEFAULT_SCALE).toBe(1);
    expect(startView({ x: 0, y: 0 })).toEqual({ cx: 0, cy: 0, scale: 1 });
    // A World tree's start node sits at one end of its box: it is still exactly centred.
    expect(startView({ x: 12, y: -400 })).toEqual({ cx: 12, cy: -400, scale: DEFAULT_SCALE });
    for (const frame of [phone, desktop]) {
      const start = { x: 30, y: -80 };
      expect(mapToFrame(startView(start), frame, start)).toEqual({
        x: frame.width / 2,
        y: frame.height / 2,
      });
    }
    expect(13 * DEFAULT_SCALE).toBeGreaterThanOrEqual(MIN_LABEL_PX);
  });

  it("differs from the full view, which zooms out to show every node", () => {
    const start = startView({ x: 0, y: 0 });
    const full = fitView(bounds, fitArea(desktop, 64));
    expect(full.scale).toBeLessThan(start.scale);
    // The full view's visible span holds the whole box.
    expect(desktop.width / full.scale).toBeGreaterThanOrEqual(bounds.width - 0.01);
    expect(desktop.height / full.scale).toBeGreaterThanOrEqual(bounds.height - 0.01);
  });

  it("pins the start node near the top for a map that starts there", () => {
    const start = { x: 30, y: -80 };
    const frame = { width: 400, height: 600 };
    const view = startView(start, DEFAULT_SCALE, { frame, above: 60, topPx: 76 });
    // Horizontally centred; its highest point (60 units above) is 76 px below the top.
    const at = mapToFrame(view, frame, start);
    expect(at.x).toBe(200);
    expect(at.y - 60 * DEFAULT_SCALE).toBeCloseTo(76, 10);
    expect(view.scale).toBe(DEFAULT_SCALE);
  });

  it("takes another scale when asked", () => {
    expect(startView({ x: 0, y: 0 }, 2)).toEqual({ cx: 0, cy: 0, scale: 2 });
  });
});

describe("startScale", () => {
  const reach = { near: { x: 240, y: 240 }, far: { x: 430, y: 420 } };

  it("keeps the default scale wherever the nearest nodes fit side by side", () => {
    for (const width of [480, 768, 1280]) {
      expect(startScale({ width, height: 400 }, reach)).toBe(DEFAULT_SCALE);
    }
  });

  it("zooms out just enough to show the far reach on a narrower frame", () => {
    const area = { width: 400, height: 600 };
    const scale = startScale(area, reach);
    expect(scale).toBeCloseTo(400 / 860, 10);
    // The height decides where it is the tighter side.
    expect(startScale({ width: 400, height: 350 }, reach)).toBeCloseTo(350 / 840, 10);
  });

  it("never zooms out past the limit, nor in past the default", () => {
    expect(startScale({ width: 200, height: 200 }, reach)).toBe(MIN_START_SCALE);
    const near = { near: { x: 240, y: 10 }, far: { x: 100, y: 10 } };
    expect(startScale({ width: 400, height: 400 }, near)).toBe(DEFAULT_SCALE);
  });
});

describe("zoomLimits and clampScale", () => {
  it("allows zooming out a little past the full view and in to the maximum", () => {
    const fit = fitView(bounds, phone).scale;
    expect(limits.min).toBeCloseTo(fit * 0.85);
    expect(limits.max).toBe(MAX_SCALE);
    expect(zoomLimits(0.2, 2).max).toBe(4);
  });

  it("always contains the default scale", () => {
    // A map that fits at 3x would otherwise not zoom out to the default scale.
    const range = zoomLimits(3, 2);
    expect(range.min).toBeLessThanOrEqual(DEFAULT_SCALE);
    expect(range.max).toBeGreaterThanOrEqual(DEFAULT_SCALE);
  });

  it("clamps only the scale into the zoom range", () => {
    expect(clampScale({ cx: 0, cy: 0, scale: 99 }, limits).scale).toBe(limits.max);
    expect(clampScale({ cx: 0, cy: 0, scale: 0.01 }, limits).scale).toBe(limits.min);
  });

  it("never constrains the position: the map may be panned right out of view", () => {
    const far = { cx: 10_000, cy: -10_000, scale: 1 };
    expect(clampScale(far, limits)).toBe(far);
    expect(clampScale({ ...far, scale: 99 }, limits)).toEqual({ ...far, scale: limits.max });
  });
});

describe("viewBoxFor and frameToMap", () => {
  it("derives a viewBox with the frame's aspect ratio", () => {
    expect(viewBoxFor({ cx: 0, cy: 0, scale: 0.8 }, desktop)).toBe("-500 -400 1000 800");
    expect(viewBoxFor({ cx: 10, cy: -20, scale: 2 }, { width: 100, height: 50 })).toBe(
      "-15 -32.5 50 25",
    );
    expect(boxViewBox(bounds)).toBe("-500 -400 1000 800");
  });

  it("maps a frame pixel to the map point under it", () => {
    expect(frameToMap({ cx: 0, cy: 0, scale: 0.8 }, desktop, { x: 0, y: 0 })).toEqual({
      x: -500,
      y: -400,
    });
  });
});

describe("panBy, zoomAt and pinchView", () => {
  it("moves the map with the pointer", () => {
    expect(panBy({ cx: 0, cy: 0, scale: 2 }, 20, -10)).toEqual({ cx: -10, cy: 5, scale: 2 });
  });

  it("keeps the map point under the anchor fixed while zooming", () => {
    const view = { cx: 0, cy: 0, scale: 1 };
    const anchor = { x: 100, y: 80 };
    const before = frameToMap(view, phone, anchor);
    const zoomed = zoomAt(view, 1.5, anchor, phone, limits);
    expect(zoomed.scale).toBeCloseTo(1.5);
    const after = frameToMap(zoomed, phone, anchor);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("stops at the zoom limits", () => {
    const view = { cx: 0, cy: 0, scale: 2 };
    const middle = { x: phone.width / 2, y: phone.height / 2 };
    expect(zoomAt(view, 10, middle, phone, limits).scale).toBe(limits.max);
  });

  it("pinches by the change in finger distance and follows the midpoint", () => {
    const begin = { cx: 0, cy: 0, scale: 1 };
    const from = [
      { x: 120, y: 280 },
      { x: 220, y: 280 },
    ] as const;
    const apart = [
      { x: 70, y: 280 },
      { x: 270, y: 280 },
    ] as const;
    expect(pinchView(begin, from, apart, phone, limits).scale).toBeCloseTo(2);
    const moved = [
      { x: 140, y: 300 },
      { x: 240, y: 300 },
    ] as const;
    const panned = pinchView(begin, from, moved, phone, limits);
    expect(panned).toMatchObject({ cx: -20, cy: -20, scale: 1 });
  });

  it("never stops a pan or zoom at the map's edge", () => {
    const view = { cx: 0, cy: 0, scale: 1 };
    expect(panBy(view, 50_000, 0)).toEqual({ cx: -50_000, cy: 0, scale: 1 });
    // Zooming at a corner moves the centre wherever the anchor needs it.
    const zoomed = zoomAt({ cx: 9000, cy: 9000, scale: 1 }, 2, { x: 0, y: 0 }, phone, limits);
    expect(zoomed.cx).toBeGreaterThan(9000 - phone.width);
  });
});

describe("ensureVisible", () => {
  const view = { cx: 0, cy: 0, scale: 1 };

  it("leaves the view alone (same object) when the node is already in view", () => {
    expect(ensureVisible(view, phone, { x: 20, y: 20 }, 30)).toBe(view);
  });

  it("pans the smallest amount that brings an off-screen node in, with a margin", () => {
    const moved = ensureVisible(view, phone, { x: 400, y: 0 }, 30, 40);
    // The node's right edge lands `margin` px inside the frame's right edge.
    expect(moved.cx + phone.width / 2).toBeCloseTo(400 + 30 + 40);
    expect(moved.cy).toBe(0);
  });
});

describe("animation helpers", () => {
  it("interpolates the centre linearly and the scale geometrically", () => {
    const mid = interpolateView({ cx: 0, cy: 0, scale: 1 }, { cx: 10, cy: 20, scale: 4 }, 0.5);
    expect(mid).toEqual({ cx: 5, cy: 10, scale: 2 });
  });

  it("eases in and out", () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
  });

  it("decays a glide and ends it once it is too slow", () => {
    const next = decayVelocity({ x: 1, y: 0 }, 16);
    expect(next?.x).toBeCloseTo(0.92);
    expect(decayVelocity({ x: 0.01, y: 0 }, 16)).toBeNull();
  });

  it("compares views within a rounding error", () => {
    expect(sameView({ cx: 0, cy: 0, scale: 1 }, { cx: 0.2, cy: -0.2, scale: 1.001 })).toBe(true);
    expect(sameView({ cx: 0, cy: 0, scale: 1 }, { cx: 5, cy: 0, scale: 1 })).toBe(false);
  });
});

describe("centring a node for its card", () => {
  const frame = { width: 400, height: 300 };

  it("puts a map point at a frame position and maps it back", () => {
    const view = { cx: 500, cy: 300, scale: 2 };
    const node = { x: 640, y: 420 };
    const next = viewWithPointAt(view, frame, node, 90);
    expect(next.scale).toBe(2);
    expect(mapToFrame(next, frame, node)).toEqual({ x: 200, y: 90 });
    expect(frameToMap(next, frame, { x: 200, y: 90 })).toEqual(node);
  });

  it("can put the point there at another scale (an open card's default scale)", () => {
    const view = { cx: 500, cy: 300, scale: 0.4 };
    const node = { x: 640, y: 420 };
    const next = viewWithPointAt(view, frame, node, 90, DEFAULT_SCALE);
    expect(next.scale).toBe(DEFAULT_SCALE);
    expect(mapToFrame(next, frame, node)).toEqual({ x: 200, y: 90 });
  });
});

describe("cardAnchorY", () => {
  it("centres the emblem and card together between the bands", () => {
    // No emblem: a 200 px card under the node, centred in 600 px: the node sits at 200.
    expect(cardAnchorY(600, 200, 64)).toBe(200);
    // A 37 px emblem above the node: the 237 px block spans 181.5 to 418.5, centred on 300.
    const anchor = cardAnchorY(600, 200, 64, 37);
    expect(anchor).toBe(218.5);
    expect((anchor - 37 + anchor + 200) / 2).toBe(300);
  });

  it("keeps a block too tall for the space with its emblem just below the top band", () => {
    expect(cardAnchorY(600, 560, 64)).toBe(64);
    expect(cardAnchorY(600, 560, 64, 37)).toBe(101);
  });
});

describe("revealScrollDelta", () => {
  it("leaves a block already in the visible area alone", () => {
    expect(revealScrollDelta(100, 500, 80, 884)).toBe(0);
    expect(revealScrollDelta(80, 884, 80, 884)).toBe(0);
  });

  it("scrolls down just enough for a block below the fold", () => {
    // A card from 700 to 1053 on a 900 px screen (16 px margin): 169 px down.
    expect(revealScrollDelta(700, 1053, 84, 884)).toBe(169);
  });

  it("scrolls up for a block under the sticky header", () => {
    expect(revealScrollDelta(20, 300, 84, 884)).toBe(-64);
  });

  it("aligns a block taller than the area to the area's top", () => {
    expect(revealScrollDelta(300, 1300, 84, 884)).toBe(216);
    expect(revealScrollDelta(-100, 1300, 84, 884)).toBe(-184);
  });
});

describe("fitArea", () => {
  it("keeps the toolbar bands at the top and bottom clear", () => {
    expect(fitArea({ width: 1200, height: 800 }, 64)).toEqual({ width: 1200, height: 672 });
    expect(fitArea({ width: 1200, height: 800 }, 0).height).toBe(800);
  });

  it("keeps at least half of a very short frame", () => {
    expect(fitArea({ width: 1200, height: 200 }, 64).height).toBe(100);
  });

  it("feeds the full view, which then shows the whole map clear of the bands", () => {
    const box = { x: 0, y: 0, width: 1000, height: 600 };
    const frame = { width: 1200, height: 800 };
    const full = fitView(box, fitArea(frame, 64));
    expect(full.scale).toBeCloseTo(672 / 600, 5);
    // The map's top edge sits 64 px below the frame's.
    expect(mapToFrame(full, frame, { x: 0, y: 0 }).y).toBeCloseTo(64, 5);
  });
});
