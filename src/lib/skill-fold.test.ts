import { describe, expect, it } from "vitest";
import profileData from "@/data/profile.json";
import { FOLD_STAGGER_MS, foldedEdgeStyle, foldedNodeStyle, skillFolds } from "./skill-fold";
import { deriveSkillMap, type SkillTreeBranchInput } from "./skill-tree";

describe("skillFolds", () => {
  const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);
  const folds = skillFolds(map);

  it("folds every skill into the node it branches off", () => {
    expect(folds.size).toBe(map.skills.length);
    expect(folds.get("automated-testing")?.into).toBe("@hub-devops");
    expect(folds.get("vitest")?.into).toBe("unit-testing");
  });

  it("goes from the outside in, and back from the hub out, within 400 ms", () => {
    const [root, leaf] = [folds.get("automated-testing")!, folds.get("vitest")!];
    expect(leaf.foldDelay).toBeLessThan(root.foldDelay);
    expect(root.unfoldDelay).toBe(0);
    expect(leaf.unfoldDelay).toBe(2 * FOLD_STAGGER_MS);
    // Plus the 220 ms each one takes (globals.css).
    for (const { foldDelay, unfoldDelay } of folds.values()) {
      expect(Math.max(foldDelay, unfoldDelay) + 220).toBeLessThanOrEqual(400);
    }
  });
});

describe("fold styles", () => {
  const fold = { into: "a", foldDelay: 0, unfoldDelay: 110 };

  it("leaves an expanded skill in place, only with its delay and pivot", () => {
    expect(foldedNodeStyle({ x: 50, y: 20 }, { x: 10, y: 0 }, fold, false)).toEqual({
      transformOrigin: "50px 20px",
      transitionDelay: "110ms",
    });
  });

  it("moves a folded skill onto its parent, hidden from pointers, focus and screen readers", () => {
    expect(foldedNodeStyle({ x: 50, y: 20 }, { x: 10, y: 0 }, fold, true)).toMatchObject({
      translate: "-40px -20px",
      opacity: 0,
      visibility: "hidden",
      pointerEvents: "none",
      transitionDelay: "0ms",
    });
  });

  it("shrinks a folded connector into its parent's end", () => {
    expect(foldedEdgeStyle({ x: 10, y: 0 }, fold, true)).toMatchObject({
      transformOrigin: "10px 0px",
      scale: "0",
      visibility: "hidden",
    });
  });
});
