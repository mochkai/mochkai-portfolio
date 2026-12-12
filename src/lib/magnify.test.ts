import { describe, expect, it } from "vitest";
import { MAGNIFY_MAX, MAGNIFY_REACH, easeScale, labelShift, magnifyScale } from "./magnify";
import { SKILL_MAP_METRICS, drawnRadius } from "./skill-tree";

const KINDS = ["start", "hub", "skill"] as const;

describe("magnifyScale (proximity magnification falloff)", () => {
  it("clearly grows every kind of node, the small ones most, and keeps their order of size", () => {
    expect(MAGNIFY_MAX.skill).toBe(1.5);
    for (const kind of KINDS) expect(MAGNIFY_MAX[kind]).toBeGreaterThanOrEqual(1.25);
    const size = (kind: (typeof KINDS)[number]) => drawnRadius(kind) * MAGNIFY_MAX[kind];
    expect(size("hub")).toBeGreaterThan(size("skill"));
  });

  it.each(KINDS)("is largest anywhere over a %s node and back to 1 past its reach", (kind) => {
    const edge = drawnRadius(kind);
    expect(magnifyScale(0, kind)).toBe(MAGNIFY_MAX[kind]);
    expect(magnifyScale(edge, kind)).toBe(MAGNIFY_MAX[kind]);
    expect(magnifyScale(edge + MAGNIFY_REACH, kind)).toBe(1);
    expect(magnifyScale(Number.POSITIVE_INFINITY, kind)).toBe(1);
    expect(magnifyScale(Number.NaN, kind)).toBe(1);
  });

  it("falls off smoothly and monotonically, halfway at half the reach", () => {
    const edge = drawnRadius("skill");
    expect(magnifyScale(edge + MAGNIFY_REACH / 2, "skill")).toBeCloseTo(1.25, 10);
    let previous = magnifyScale(edge, "skill");
    for (let d = edge; d <= edge + MAGNIFY_REACH; d += 4) {
      const next = magnifyScale(d, "skill");
      expect(next).toBeLessThanOrEqual(previous);
      previous = next;
    }
    // Flat at both ends, so nothing pops.
    expect(magnifyScale(edge, "skill") - magnifyScale(edge + 3, "skill")).toBeLessThan(0.003);
    expect(magnifyScale(edge + MAGNIFY_REACH - 3, "skill") - 1).toBeLessThan(0.003);
  });
});

describe("easeScale", () => {
  it("approaches the target and ends exactly on it, so the loop can stop", () => {
    let scale = 1;
    let frames = 0;
    while (scale !== 1.5) {
      const next = easeScale(scale, 1.5, 16);
      expect(next).toBeGreaterThan(scale);
      scale = next;
      frames++;
    }
    // Quick, but not a jump.
    expect(frames).toBeGreaterThan(5);
    expect(frames).toBeLessThan(30);
  });

  it("moves as far in one long frame as in two short ones", () => {
    const twice = easeScale(easeScale(1, 1.5, 8), 1.5, 8);
    expect(easeScale(1, 1.5, 16)).toBeCloseTo(twice, 10);
  });
});

describe("labelShift", () => {
  it.each(KINDS)("keeps a fully magnified %s node off its own label", (kind) => {
    const scale = MAGNIFY_MAX[kind];
    const shift = labelShift(scale, kind, "below").y;
    const gap = drawnRadius(kind) + SKILL_MAP_METRICS.labelGap + shift - drawnRadius(kind) * scale;
    expect(gap).toBeGreaterThan(3);
  });

  it("moves away from the node, on the label's side, and not at all at rest", () => {
    expect(labelShift(1, "skill", "below")).toEqual({ x: 0, y: 0 });
    const { y } = labelShift(1.5, "skill", "below");
    expect(labelShift(1.5, "skill", "above")).toEqual({ x: 0, y: -y });
    expect(labelShift(1.5, "skill", "right")).toEqual({ x: y, y: 0 });
    expect(labelShift(1.5, "skill", "left")).toEqual({ x: -y, y: 0 });
  });
});
