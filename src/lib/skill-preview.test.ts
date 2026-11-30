import { describe, expect, it } from "vitest";
import profileData from "@/data/profile.json";
import {
  PREVIEW_PADDING,
  SKILLS_HREF,
  buildSkillPreview,
  skillPreviewSummary,
  twinkleDelayMs,
} from "./skill-preview";
import {
  START_ID,
  deriveSkillMap,
  layoutConstellation,
  outerRadius,
  type SkillTreeBranchInput,
} from "./skill-tree";

const map = deriveSkillMap(profileData.skillTree as SkillTreeBranchInput[]);

describe("buildSkillPreview", () => {
  const preview = buildSkillPreview(map);

  it("links to the About skills anchor", () => {
    expect(SKILLS_HREF).toBe("/about#skills");
  });

  it("draws the start node, then each hub followed by its skills, at the Constellation positions", () => {
    const layout = layoutConstellation(map);
    const expected = [START_ID];
    for (const branch of map.branches) {
      expected.push(branch.nodeId);
      expected.push(...map.skills.filter((s) => s.branchId === branch.id).map((s) => s.id));
    }
    expect(preview.nodes.map((node) => node.id)).toEqual(expected);
    for (const node of preview.nodes) {
      expect({ x: node.x, y: node.y }).toEqual({
        x: layout.positions[node.id].x,
        y: layout.positions[node.id].y,
      });
    }
    expect(preview.edges.map((edge) => edge.d)).toEqual(layout.edges.map((edge) => edge.d));
    expect(new Set(preview.edges.map((edge) => edge.key)).size).toBe(preview.edges.length);
  });

  it("carries ranks for skills only", () => {
    for (const node of preview.nodes) {
      expect(node.rank !== undefined).toBe(node.kind === "skill");
    }
  });

  it("fits the view box tightly around every node", () => {
    const [x, y, width, height] = preview.viewBox.split(" ").map(Number);
    for (const node of preview.nodes) {
      const r = outerRadius(node.kind);
      expect(node.x - r).toBeGreaterThanOrEqual(x + PREVIEW_PADDING - 0.01);
      expect(node.y - r).toBeGreaterThanOrEqual(y + PREVIEW_PADDING - 0.01);
      expect(node.x + r).toBeLessThanOrEqual(x + width - PREVIEW_PADDING + 0.01);
      expect(node.y + r).toBeLessThanOrEqual(y + height - PREVIEW_PADDING + 0.01);
    }
    // Tighter than the About map's box, which also fits every label.
    expect(width).toBeLessThan(layoutConstellation(map).bounds.width);
  });

  it("counts skills per branch", () => {
    expect(preview.skillCount).toBe(map.skills.length);
    expect(preview.branches).toEqual(
      map.branches.map((branch) => ({
        id: branch.id,
        name: branch.name,
        skillCount: branch.skillIds.length,
      })),
    );
  });
});

describe("skillPreviewSummary", () => {
  it("pluralises skills and branches", () => {
    const branch = { id: "a", name: "A", skillCount: 1 };
    expect(skillPreviewSummary({ skillCount: 1, branches: [branch] })).toBe("1 skill on 1 branch");
    expect(skillPreviewSummary({ skillCount: 26, branches: [branch, branch] })).toBe(
      "26 skills on 2 branches",
    );
  });
});

describe("twinkleDelayMs", () => {
  it("is deterministic, within 0 to 3.9 s, and never repeats for neighbours", () => {
    const delays = Array.from({ length: 30 }, (_, index) => twinkleDelayMs(index));
    expect(delays).toEqual(Array.from({ length: 30 }, (_, index) => twinkleDelayMs(index)));
    for (const delay of delays) {
      expect(delay).toBeGreaterThanOrEqual(0);
      expect(delay).toBeLessThanOrEqual(3900);
    }
    for (let index = 1; index < delays.length; index++) {
      expect(delays[index]).not.toBe(delays[index - 1]);
    }
  });
});
