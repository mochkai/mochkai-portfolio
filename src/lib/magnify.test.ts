import { describe, expect, it } from "vitest";
import { MAGNIFY_MAX, MAGNIFY_RADIUS_PX, magnifyScale } from "./magnify";

describe("magnifyScale (proximity magnification falloff)", () => {
  it("is largest on the node and back to 1 at the radius and beyond", () => {
    expect(MAGNIFY_MAX).toBe(1.25);
    expect(MAGNIFY_RADIUS_PX).toBe(120);
    expect(magnifyScale(0)).toBeCloseTo(1.25, 10);
    expect(magnifyScale(120)).toBe(1);
    expect(magnifyScale(500)).toBe(1);
    expect(magnifyScale(Number.POSITIVE_INFINITY)).toBe(1);
    expect(magnifyScale(Number.NaN)).toBe(1);
  });

  it("falls off smoothly and monotonically, halfway at half the radius", () => {
    expect(magnifyScale(60)).toBeCloseTo(1.125, 10);
    let previous = magnifyScale(0);
    for (let d = 5; d <= 120; d += 5) {
      const next = magnifyScale(d);
      expect(next).toBeLessThanOrEqual(previous);
      previous = next;
    }
    // Flat at both ends: tiny moves near the centre or the edge barely change the size.
    expect(magnifyScale(0) - magnifyScale(4)).toBeLessThan(0.002);
    expect(magnifyScale(116) - 1).toBeLessThan(0.002);
  });

  it("takes another maximum and radius", () => {
    expect(magnifyScale(0, 2, 10)).toBe(2);
    expect(magnifyScale(5, 2, 10)).toBeCloseTo(1.5, 10);
    expect(magnifyScale(3, 2, 0)).toBe(1);
  });
});
