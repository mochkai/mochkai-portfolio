import type { SkillRank } from "@/lib/schemas";
import type { SkillIconName } from "@/lib/skill-icons";
import {
  START_ID,
  fitBoxes,
  layoutConstellation,
  outerRadius,
  type SkillMap,
  type SkillMapNodeKind,
} from "@/lib/skill-tree";

/*
 * The Home "Skills" portal: a small, label-free picture of the real About skill map, in its
 * Constellation layout. Pure and DOM-free, so the server computes it from the same data and
 * layout maths as the About page and the portal renders it without measuring anything.
 */

/** The id of the About page's skills section: a stable anchor, unique site-wide. */
export const SKILLS_ANCHOR = "skills";

/** Where the skill map lives: the About page's skills section. */
export const SKILLS_HREF = `/about#${SKILLS_ANCHOR}`;

/** One node in the preview, in map units. */
export interface SkillPreviewNode {
  id: string;
  kind: SkillMapNodeKind;
  x: number;
  y: number;
  /** Resolved icon (`null` for the neutral glyph); always `null` for the start node. */
  iconName: SkillIconName | null;
  /** Skills only: drives the rank ring. */
  rank?: SkillRank;
}

/** One branch, for the portal's visible legend. */
export interface SkillPreviewBranch {
  id: string;
  name: string;
  /** Number of skills in the branch. */
  skillCount: number;
}

/** Everything the preview draws, computed on the server. */
export interface SkillPreview {
  /** SVG `viewBox` that fits every node tightly (no labels are drawn). */
  viewBox: string;
  /** Start node first, then each branch's hub followed by its skills. */
  nodes: SkillPreviewNode[];
  /** The connectors' path data, keyed `from>to`. */
  edges: { key: string; d: string }[];
  branches: SkillPreviewBranch[];
  /** Total number of skills on the map. */
  skillCount: number;
}

/** Space around the nodes inside the preview's box, in map units. */
export const PREVIEW_PADDING = 12;

/**
 * Builds the Home skill map preview from the derived skill map: the Constellation layout's node
 * positions and connectors, a `viewBox` fitted to the nodes alone (the preview draws no labels,
 * so the box is tighter than the About map's) and a per-branch legend.
 *
 * @param map - The derived map (`buildSkillMap(...).map`).
 * @returns The preview data. The input is not mutated.
 */
export function buildSkillPreview(map: SkillMap): SkillPreview {
  const layout = layoutConstellation(map);
  const { positions } = layout;
  const nodes: SkillPreviewNode[] = [
    { id: START_ID, kind: "start", ...xy(positions[START_ID]), iconName: null },
  ];
  for (const branch of map.branches) {
    nodes.push({
      id: branch.nodeId,
      kind: "hub",
      ...xy(positions[branch.nodeId]),
      iconName: branch.iconName,
    });
    for (const skill of map.skills) {
      if (skill.branchId !== branch.id) continue;
      nodes.push({
        id: skill.id,
        kind: "skill",
        ...xy(positions[skill.id]),
        iconName: skill.iconName,
        rank: skill.rank,
      });
    }
  }
  const box = fitBoxes(
    nodes.map((node) => {
      const r = outerRadius(node.kind);
      return { x: node.x - r, y: node.y - r, width: r * 2, height: r * 2 };
    }),
    PREVIEW_PADDING,
  );
  return {
    viewBox: `${box.x} ${box.y} ${box.width} ${box.height}`,
    nodes,
    edges: layout.edges.map((edge) => ({ key: `${edge.from}>${edge.to}`, d: edge.d })),
    branches: map.branches.map((branch) => ({
      id: branch.id,
      name: branch.name,
      skillCount: branch.skillIds.length,
    })),
    skillCount: map.skills.length,
  };
}

/**
 * The twinkle delay for the `index`-th skill node, so neighbouring stars never pulse together.
 * Deterministic, so the server and any re-render agree.
 *
 * @param index - The skill's position in the preview's node list.
 * @returns A delay between 0 and 3.9 s, in milliseconds.
 */
export function twinkleDelayMs(index: number): number {
  // 7 is coprime with 13, so consecutive indices land far apart on the 13-step cycle.
  return ((index * 7) % 13) * 300;
}

/** Keeps only the coordinates of a placement. */
function xy(placement: { x: number; y: number } | undefined): { x: number; y: number } {
  return { x: placement?.x ?? 0, y: placement?.y ?? 0 };
}

/**
 * The Skills portal's count line, e.g. `26 skills on 4 branches` (singular for one).
 *
 * @param preview - The preview's skill and branch counts.
 * @returns The phrase, without a full stop.
 */
export function skillPreviewSummary(
  preview: Pick<SkillPreview, "skillCount" | "branches">,
): string {
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const skills = count(preview.skillCount, "skill", "skills");
  return `${skills} on ${count(preview.branches.length, "branch", "branches")}`;
}
