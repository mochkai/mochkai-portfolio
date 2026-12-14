import { toNameKey } from "@/lib/names";
import type { Project, SkillRank } from "@/lib/schemas";
import { resolveSkillIconName, type SkillIconName } from "@/lib/skill-icons";
import {
  countCompaniesUsingSkill,
  countProjectsUsingSkill,
  rankLabel,
  type TechTagged,
} from "@/lib/skills";

/*
 * The About page skill map: validation, depth derivation, the two layouts (Constellation and
 * World tree) and the path helpers the client component uses for highlighting. Everything here
 * is pure and has no React or DOM dependency, so the server computes both layouts (node
 * positions, connector paths and the bounding box) and the page renders the whole map without
 * measuring anything.
 *
 * The input types are structural (not the zod-inferred ones) so the profile schema can call
 * {@link findSkillTreeIssues} without an import cycle.
 */

/** One skill as written in `profile.json`, before layout. */
export interface SkillTreeSkillInput {
  /** Stable slug, unique across the whole tree, e.g. `nextjs`. */
  id: string;
  /** Display name; also the `/projects?tech=` filter. */
  name: string;
  rank: SkillRank;
  /** Ids of prerequisite skills in the same branch. Missing or empty: hangs off the hub. */
  requires?: readonly string[];
  /** Icon name (a key of `SKILL_ICONS`); defaults to the icon keyed by the skill id. */
  icon?: string;
}

/** One branch as written in `profile.json`, before layout. */
export interface SkillTreeBranchInput {
  id: string;
  name: string;
  /** Icon name for the hub; defaults to the icon keyed by the branch id. */
  icon?: string;
  skills: readonly SkillTreeSkillInput[];
}

/** A validation problem: a message and the path inside the `skillTree` array. */
export interface SkillTreeIssue {
  message: string;
  path: (string | number)[];
}

/** Node id of the start node. Skill and branch ids are slugs, so `@` never collides. */
export const START_ID = "@start";

/**
 * The node id of a branch's hub.
 *
 * @param branchId - The branch id from the data.
 * @returns `@hub-<branchId>`, which can never collide with a skill id (slugs have no `@`).
 */
export function hubNodeId(branchId: string): string {
  return `@hub-${branchId}`;
}

/** The three kinds of node on the map. */
export type SkillMapNodeKind = "start" | "hub" | "skill";

/** A skill after derivation, with everything the map and the details panel need. */
export interface SkillMapSkill {
  id: string;
  name: string;
  rank: SkillRank;
  branchId: string;
  /** Resolved icon, or `null` for the neutral fallback glyph. */
  iconName: SkillIconName | null;
  /** Prerequisite ids (empty for skills that hang off the hub). */
  requires: string[];
  /** Prerequisite names in `requires` order, for the accessible name and the details panel. */
  requiresNames: string[];
  /** Ids of the skills that require this one ("Unlocks ..."), in data order. */
  unlocks: string[];
  /** Longest prerequisite chain: 1 for a skill on the hub, 2 for one that requires it, ... */
  depth: number;
  /** Projects whose `tech` lists the skill name ("Used in N projects"). */
  projectCount: number;
  /** Published experience entries whose `tech` lists the skill name ("Used in N companies"). */
  companyCount: number;
}

/** A branch after derivation: its hub and the ids of its skills. */
export interface SkillMapBranch {
  id: string;
  name: string;
  /** The hub's node id ({@link hubNodeId}). */
  nodeId: string;
  iconName: SkillIconName | null;
  /** Skill ids in data order. */
  skillIds: string[];
  /** Deepest skill depth. */
  depth: number;
}

/** The derived map: branches and skills, without positions. */
export interface SkillMap {
  branches: SkillMapBranch[];
  skills: SkillMapSkill[];
}

/** One connector, between two node ids. */
export interface SkillMapLink {
  from: string;
  to: string;
}

/** The two layouts a visitor can switch between. */
export const SKILL_MAP_LAYOUTS = ["constellation", "tree"] as const;

/** `constellation` (radial, the default) or `tree` (the World tree, start node at the top). */
export type SkillMapLayoutKind = (typeof SKILL_MAP_LAYOUTS)[number];

/** An axis-aligned box in map units. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Which side of its node a label sits on. */
export type LabelSide = "below" | "above" | "right" | "left";

/** Every label side, in the default order of preference. */
export const LABEL_SIDES: readonly LabelSide[] = ["below", "above", "right", "left"];

/** Where a node sits, in map units, and which side its label goes on. */
export interface NodePlacement {
  x: number;
  y: number;
  /** The side chosen by {@link placeLabels} so the label clears every node and label. */
  label: LabelSide;
}

/** Where to draw a label: its anchor point (baseline) and SVG `text-anchor`. */
export interface LabelAnchor {
  x: number;
  y: number;
  textAnchor: "start" | "middle" | "end";
}

/** A connector with its SVG path data. */
export interface SkillMapEdge extends SkillMapLink {
  d: string;
}

/** A complete layout: positions, connector paths and the box that fits every node and label. */
export interface SkillMapLayout {
  kind: SkillMapLayoutKind;
  /** Node id -> placement, for the start node, every hub and every skill. */
  positions: Record<string, NodePlacement>;
  edges: SkillMapEdge[];
  /** Fits every node, ring and label, plus {@link SKILL_MAP_METRICS}`.padding`. */
  bounds: Box;
}

/**
 * Sizes shared by the layout maths and the rendered SVG, in map units (1 unit is 1 CSS px at
 * zoom 1). Labels are part of the bounding box, so the fitted view never clips a name.
 */
export const SKILL_MAP_METRICS = {
  /**
   * Disc radius per node kind: for a hub, the circumradius of its hexagonal crest (about 1.8x a
   * skill's disc, so branches read as categories); the start node stays the largest.
   */
  radius: { start: 52, hub: 42, skill: 23 },
  /** Gap between a skill's disc and its rank ring. */
  ringGap: 5,
  /** How far a hub's outer rune ring (the second hexagon outline) sits outside its crest. */
  hubCrest: 7,
  /** Icon size per node kind (the start node's emblem fills its disc). */
  icon: { hub: 37, skill: 22 },
  /** Label font size per node kind. */
  fontSize: { start: 17, hub: 17, skill: 13 },
  /** Gap between a node's outer edge (ring for skills) and its label's nearest edge. */
  labelGap: 6,
  /** Approximate advance per character as a share of the font size (mono, and display caps). */
  charWidth: { start: 0.78, hub: 0.74, skill: 0.62 },
  /** Space around everything in the fitted box. */
  padding: 16,
} as const;

/** The approved Constellation constants (the "Grouped" prototype for #78). */
export const CONSTELLATION = {
  /** Distance from the start node to each hub. */
  hubRadius: 200,
  /** Distance from the start node to the skills on a hub. */
  firstRing: 400,
  /** Distance between consecutive skill rings. */
  step: 190,
  /** Angle of the first hub (top left); the others follow clockwise. */
  firstHubDeg: -135,
  /** Share of the circle a skill on a hub gets at least; a skill further out gets at least 1. */
  rootSlots: 2,
  /**
   * Arc a skill on a hub gets at least along the first ring, in map units, however many skills
   * share the circle (#84): slots narrow as the map grows, and without this the names on the
   * first ring would collide and push it out.
   */
  rootArc: 96,
  /** Widest angle of one slot, in degrees, so a small map stays grouped. */
  maxSlotDeg: 30,
  /** Lanes the skills that nothing branches off alternate over, from the second ring on. */
  lanes: 2,
  /** Distance between two lanes. */
  laneGap: 75,
  /** How far out of its parent a connector turns towards the child. */
  turn: 75,
  /** How far a ring moves out per attempt while its content does not fit. */
  growBy: 12,
  /** Attempts per ring, a safety stop for impossible data. */
  maxTries: 300,
} as const;

/**
 * The approved World tree constants (prototype for #78), in map units. The start node is at the
 * top; everything else is below it.
 */
export const WORLD_TREE = {
  /** Distance between rows of skills. */
  row: 86,
  /** Distance between skill columns (one per depth). */
  column: 176,
  /** Distance from a branch's trunk right to its first skill column. */
  firstColumn: 100,
  /** Distance from the start node down to the hub row. */
  hubY: 170,
  /** Distance from the hub row down to the first row of skills. */
  firstRow: 105,
  /** Distance from the start node down to the horizontal bus that joins the hubs. */
  busY: 78,
  /** Where a connector turns: this far left of the child's column, clear of both columns' discs. */
  elbow: 78,
  /** Space kept between the labels of neighbouring branches. */
  branchGap: 80,
} as const;

/**
 * Finds every problem that makes a skill tree unusable: duplicate branch or skill ids,
 * duplicate skill names (each name is also a `/projects?tech=` filter), a `requires` that
 * repeats an id, names itself, points to an unknown id or to a skill in another branch, and
 * cycles. The profile schema reports these as zod issues, so bad data fails the build.
 *
 * @param tree - The raw branches (already shape-checked).
 * @returns The issues found, in data order; empty when the tree is valid.
 */
export function findSkillTreeIssues(tree: readonly SkillTreeBranchInput[]): SkillTreeIssue[] {
  const issues: SkillTreeIssue[] = [];
  const branchIds = new Set<string>();
  // Skill id -> index of the branch that owns it (first occurrence wins).
  const owner = new Map<string, number>();
  const names = new Set<string>();

  tree.forEach((branch, branchIndex) => {
    if (branchIds.has(branch.id)) {
      issues.push({ message: `Duplicate branch id "${branch.id}"`, path: [branchIndex, "id"] });
    }
    branchIds.add(branch.id);
    branch.skills.forEach((skill, skillIndex) => {
      if (owner.has(skill.id)) {
        issues.push({
          message: `Duplicate skill id "${skill.id}"`,
          path: [branchIndex, "skills", skillIndex, "id"],
        });
      } else {
        owner.set(skill.id, branchIndex);
      }
      const key = toNameKey(skill.name);
      if (names.has(key)) {
        issues.push({
          message: `Duplicate skill name "${skill.name}"`,
          path: [branchIndex, "skills", skillIndex, "name"],
        });
      }
      names.add(key);
    });
  });

  tree.forEach((branch, branchIndex) => {
    branch.skills.forEach((skill, skillIndex) => {
      const seen = new Set<string>();
      (skill.requires ?? []).forEach((required, requireIndex) => {
        const path = [branchIndex, "skills", skillIndex, "requires", requireIndex];
        if (seen.has(required)) {
          issues.push({ message: `"${skill.id}" requires "${required}" twice`, path });
        } else if (required === skill.id) {
          issues.push({ message: `"${skill.id}" requires itself`, path });
        } else if (!owner.has(required)) {
          issues.push({ message: `"${skill.id}" requires unknown skill "${required}"`, path });
        } else if (owner.get(required) !== branchIndex) {
          issues.push({
            message: `"${skill.id}" requires "${required}" from another branch`,
            path,
          });
        }
        seen.add(required);
      });
    });
    const cycle = findCycle(branch.skills);
    if (cycle) {
      issues.push({
        message: `Cycle in skill tree: ${cycle.join(" -> ")}`,
        path: [branchIndex, "skills"],
      });
    }
  });
  return issues;
}

/**
 * Finds one cycle among a branch's skills, following only `requires` that point to another
 * skill of the same list (unknown, cross-branch and self references are reported separately).
 *
 * @param skills - The branch's skills.
 * @returns The cycle as ids, closing on its first id (`a -> b -> a`), or `null` when acyclic.
 */
export function findCycle(skills: readonly SkillTreeSkillInput[]): string[] | null {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  // 1 = on the current DFS stack, 2 = fully explored.
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];

  /** Depth-first search from `id`; returns a cycle when it reaches a node still on the stack. */
  const visit = (id: string): string[] | null => {
    state.set(id, 1);
    stack.push(id);
    for (const required of byId.get(id)?.requires ?? []) {
      if (required === id || !byId.has(required)) continue;
      const mark = state.get(required);
      if (mark === 1) return [...stack.slice(stack.indexOf(required)), required];
      if (mark === undefined) {
        const found = visit(required);
        if (found) return found;
      }
    }
    stack.pop();
    state.set(id, 2);
    return null;
  };

  for (const skill of skills) {
    if (state.has(skill.id)) continue;
    const found = visit(skill.id);
    if (found) return found;
  }
  return null;
}

/**
 * Each skill's depth: its longest prerequisite chain. A skill with no `requires` hangs off the
 * hub at depth 1; otherwise its depth is one more than its deepest prerequisite. Expects a
 * validated (acyclic, same-branch) list.
 *
 * @param skills - One branch's skills.
 * @returns Skill id -> depth.
 */
export function computeDepths(skills: readonly SkillTreeSkillInput[]): Map<string, number> {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const depths = new Map<string, number>();

  /** Memoised longest-chain depth for one skill. */
  const depthOf = (id: string): number => {
    const known = depths.get(id);
    if (known !== undefined) return known;
    const requires = byId.get(id)?.requires ?? [];
    const depth = 1 + Math.max(0, ...requires.map(depthOf));
    depths.set(id, depth);
    return depth;
  };

  for (const skill of skills) depthOf(skill.id);
  return depths;
}

/**
 * Derives the map from the validated tree: depths, icons, "Unlocks" and usage counts.
 *
 * @param tree - The validated `profile.skillTree`.
 * @param projectCount - "Used in N projects" for a skill name.
 * @param companyCount - "Used in N companies" for a skill name.
 * @returns The branches and skills, in data order. The input is not mutated.
 */
export function deriveSkillMap(
  tree: readonly SkillTreeBranchInput[],
  projectCount: (name: string) => number = () => 0,
  companyCount: (name: string) => number = () => 0,
): SkillMap {
  const branches: SkillMapBranch[] = [];
  const skills: SkillMapSkill[] = [];
  for (const branch of tree) {
    const depths = computeDepths(branch.skills);
    const names = new Map(branch.skills.map((skill) => [skill.id, skill.name]));
    branches.push({
      id: branch.id,
      name: branch.name,
      nodeId: hubNodeId(branch.id),
      iconName: resolveSkillIconName(branch.id, branch.icon),
      skillIds: branch.skills.map((skill) => skill.id),
      depth: Math.max(0, ...depths.values()),
    });
    for (const skill of branch.skills) {
      const requires = [...(skill.requires ?? [])];
      skills.push({
        id: skill.id,
        name: skill.name,
        rank: skill.rank,
        branchId: branch.id,
        iconName: resolveSkillIconName(skill.id, skill.icon),
        requires,
        requiresNames: requires.map((id) => names.get(id) ?? id),
        unlocks: branch.skills
          .filter((other) => other.requires?.includes(skill.id))
          .map((other) => other.id),
        depth: depths.get(skill.id) ?? 1,
        projectCount: projectCount(skill.name),
        companyCount: companyCount(skill.name),
      });
    }
  }
  return { branches, skills };
}

/**
 * Every connector on the map: the start node to each hub, each hub to the skills that hang off
 * it, and each prerequisite to the skills that require it.
 *
 * @param map - The derived map.
 * @returns The links, hubs first, then skills in data order.
 */
export function skillMapLinks(map: SkillMap): SkillMapLink[] {
  const links: SkillMapLink[] = map.branches.map((branch) => ({
    from: START_ID,
    to: branch.nodeId,
  }));
  for (const skill of map.skills) {
    if (skill.requires.length === 0) links.push({ from: hubNodeId(skill.branchId), to: skill.id });
    for (const id of skill.requires) links.push({ from: id, to: skill.id });
  }
  return links;
}

/** Rounds to 0.1 units so path data and positions stay short and stable. */
function round(value: number): number {
  // `+ 0` turns -0 into 0, so the server markup never shows "-0".
  return Math.round(value * 10) / 10 + 0;
}

/** Degrees to radians. */
function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** One turn of a Constellation connector: the ring it runs around and the angle it leaves at. */
interface RadialTurn {
  ring: number;
  a: number;
}

/**
 * The Constellation connector from a parent to a child: straight out from the parent to a ring,
 * around it, and straight out again, once per turn. With one turn (every connector but the extra
 * ones of a skill with several prerequisites) it leaves the ring at the child's angle. A link
 * from the start node is a straight spoke.
 *
 * @param from - Parent position in polar form (`r` from the start node, angle `a` in radians).
 * @param to - Child position in polar form.
 * @param turns - The turns, the last one at the child's angle.
 * @returns SVG path data.
 */
export function radialEdgePath(
  from: Polar,
  to: Polar,
  turns: readonly RadialTurn[] = directTurns(from, to),
): string {
  const point = (r: number, a: number) => `${round(r * Math.cos(a))},${round(r * Math.sin(a))}`;
  if (from.r === 0) return `M0,0L${point(to.r, to.a)}`;
  let d = `M${point(from.r, from.a)}`;
  let angle = from.a;
  for (const { ring, a } of turns) {
    d += `L${point(ring, angle)}`;
    const sweep = a - angle;
    // Same angle: no arc, the connector runs straight out.
    if (Math.abs(sweep) >= 1e-4) {
      const large = Math.abs(sweep) > Math.PI ? 1 : 0;
      d += `A${round(ring)},${round(ring)} 0 ${large} ${sweep > 0 ? 1 : 0} ${point(ring, a)}`;
    }
    angle = a;
  }
  return `${d}L${point(to.r, to.a)}`;
}

/** The single turn of a connector between a skill and the one it branches off. */
function directTurns(from: Polar, to: Polar): RadialTurn[] {
  return [{ ring: from.r + CONSTELLATION.turn, a: to.a }];
}

/**
 * A stepped circuit line (the World tree's connectors, #27) through a list of corners. Each
 * corner shares its `x` or its `y` with the one before it; repeated corners are dropped.
 *
 * @param corners - The start, every turn and the end.
 * @returns SVG path data: one `M`, then `H` and `V` runs.
 */
export function steppedPath(corners: readonly { x: number; y: number }[]): string {
  const [start, ...rest] = corners.map(({ x, y }) => ({ x: round(x), y: round(y) }));
  let at = start;
  let d = `M${start.x},${start.y}`;
  for (const corner of rest) {
    if (corner.x !== at.x) d += `H${corner.x}`;
    if (corner.y !== at.y) d += `V${corner.y}`;
    at = corner;
  }
  return d;
}

/**
 * The text of a node's visible label.
 *
 * @param kind - The node kind.
 * @param name - The skill or branch name (ignored for the start node).
 * @returns The label text as rendered (hub and start labels are uppercased by CSS, so the
 * estimate uses the same text).
 */
export function nodeLabelText(kind: SkillMapNodeKind, name: string): string {
  return kind === "start" ? "Start" : name;
}

/**
 * A node's outer radius: its disc, plus the rank ring for skills, plus a hair for the stroke.
 *
 * @param kind - The node kind.
 * @returns The radius every other node and label must keep clear of.
 */
export function outerRadius(kind: SkillMapNodeKind): number {
  return drawnRadius(kind) + 2;
}

/**
 * How far a node's drawing reaches from its centre, before any halo: the disc, plus the rank
 * ring for a skill or the outer rune ring for a hub.
 *
 * @param kind - The node kind.
 * @returns The radius, in map units.
 */
export function drawnRadius(kind: SkillMapNodeKind): number {
  const { radius, ringGap, hubCrest } = SKILL_MAP_METRICS;
  return radius[kind] + (kind === "skill" ? ringGap : kind === "hub" ? hubCrest : 0);
}

/** Gap between a node's outer edge (its rank ring for skills) and the dashed selected halo. */
export const HALO_GAP = 9;

/**
 * The radius of a node's dashed "selected" halo, its outermost drawn part while its skill card
 * is open: {@link drawnRadius}, then {@link HALO_GAP}.
 *
 * @param kind - The node kind.
 * @returns The halo radius, in map units.
 */
export function haloRadius(kind: SkillMapNodeKind): number {
  return drawnRadius(kind) + HALO_GAP;
}

/**
 * A pointy-topped regular hexagon centred on the origin, as an SVG path: a hub's crest.
 *
 * @param r - The circumradius, in map units.
 * @returns The path data.
 */
export function hexagonPath(r: number): string {
  const points = Array.from({ length: 6 }, (_, i) => {
    const a = ((-90 + i * 60) * Math.PI) / 180;
    return `${round(r * Math.cos(a))},${round(r * Math.sin(a))}`;
  });
  return `M${points.join("L")}Z`;
}

/**
 * Where a label is drawn for a node and side: centred under or over the node, or beside it,
 * vertically centred, reading away from the node.
 *
 * @param kind - The node kind.
 * @param placement - The node's position and label side.
 * @returns The baseline anchor and `text-anchor`.
 */
export function labelAnchor(kind: SkillMapNodeKind, placement: NodePlacement): LabelAnchor {
  const { fontSize, labelGap } = SKILL_MAP_METRICS;
  const outer = outerRadius(kind);
  const font = fontSize[kind];
  const { x, y } = placement;
  // Cap height is about 0.75 of the font size and descenders about 0.25 below the baseline,
  // so a baseline 0.8 em below the box top (or 0.25 em above its bottom) fits the text.
  switch (placement.label) {
    case "above":
      return { x, y: y - outer - labelGap - font * 0.25, textAnchor: "middle" };
    case "right":
      return { x: x + outer + labelGap, y: y + font * 0.3, textAnchor: "start" };
    case "left":
      return { x: x - outer - labelGap, y: y + font * 0.3, textAnchor: "end" };
    default:
      return { x, y: y + outer + labelGap + font * 0.8, textAnchor: "middle" };
  }
}

/**
 * The box a label takes up, estimated from its length (the fonts are self-hosted, so the
 * estimate is stable): 0.8 em above the baseline and 0.25 em below it.
 *
 * @param kind - The node kind.
 * @param placement - The node's position and label side.
 * @param text - The visible label text.
 * @returns The label's box in map units.
 */
export function labelBox(kind: SkillMapNodeKind, placement: NodePlacement, text: string): Box {
  const { fontSize, charWidth } = SKILL_MAP_METRICS;
  const font = fontSize[kind];
  const width = text.length * charWidth[kind] * font;
  const anchor = labelAnchor(kind, placement);
  const left =
    anchor.textAnchor === "start"
      ? anchor.x
      : anchor.textAnchor === "end"
        ? anchor.x - width
        : anchor.x - width / 2;
  return { x: left, y: anchor.y - font * 0.8, width, height: font * 1.05 };
}

/**
 * The box a node takes up, including its rank ring and its label, for fitting the view.
 *
 * @param kind - The node kind.
 * @param placement - Where the node sits and which side its label is on.
 * @param label - The visible label text.
 * @returns The node's box in map units.
 */
export function nodeBox(kind: SkillMapNodeKind, placement: NodePlacement, label: string): Box {
  const outer = outerRadius(kind);
  const disc = {
    x: placement.x - outer,
    y: placement.y - outer,
    width: outer * 2,
    height: outer * 2,
  };
  return fitBoxes([disc, labelBox(kind, placement, label)]);
}

/**
 * Whether two boxes overlap (touching edges do not count).
 *
 * @param a - A box.
 * @param b - Another box.
 * @returns `true` when they overlap.
 */
export function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * Whether a box overlaps a circle.
 *
 * @param box - A box.
 * @param centre - The circle's centre.
 * @param radius - The circle's radius.
 * @returns `true` when they overlap.
 */
export function boxHitsCircle(box: Box, centre: { x: number; y: number }, radius: number): boolean {
  // The point of the box closest to the centre.
  const x = Math.min(Math.max(centre.x, box.x), box.x + box.width);
  const y = Math.min(Math.max(centre.y, box.y), box.y + box.height);
  // Squared, not Math.hypot: the Constellation planner asks this very often.
  return (x - centre.x) ** 2 + (y - centre.y) ** 2 < radius ** 2;
}

/** Clearance kept between a label and any other node or label, in map units. */
export const LABEL_CLEARANCE = 3;

/** How many labels {@link placeLabels} may move to the front of the queue. */
const LABEL_RETRIES = 4;

/** One node for {@link placeLabels}: where it is, its kind, label text and preferred sides. */
export interface LabelCandidate {
  id: string;
  kind: SkillMapNodeKind;
  x: number;
  y: number;
  text: string;
  /** Sides to try, best first; the rest of {@link LABEL_SIDES} are tried after them. */
  prefer: readonly LabelSide[];
}

/**
 * Picks each node's label side so no label overlaps another node's disc and ring or another
 * label. Nodes are placed in order; each takes its first preferred side that is clear (with
 * {@link LABEL_CLEARANCE}), else the side with the fewest collisions. Diagonal single-file
 * chains in the Constellation, where the label under one skill would sit on the next, end up
 * with their labels beside the nodes.
 *
 * When a label finds no clear side because earlier labels took the room, it is moved to the
 * front of the queue and the labels are placed again, so the ones with more choice step aside.
 *
 * @param nodes - Every node, in priority order (start node, hubs, then skills).
 * @returns Node id -> placement.
 */
export function placeLabels(nodes: readonly LabelCandidate[]): Record<string, NodePlacement> {
  let order = [...nodes];
  let best = placeLabelsInOrder(order);
  const promoted = new Set<string>();
  let current = best;
  while (current.stuck.length > 0 && promoted.size < LABEL_RETRIES) {
    const next = current.stuck.find((id) => !promoted.has(id));
    if (next === undefined) break;
    promoted.add(next);
    order = [...order.filter(({ id }) => id === next), ...order.filter(({ id }) => id !== next)];
    current = placeLabelsInOrder(order);
    if (current.stuck.length < best.stuck.length) best = current;
  }
  return best.positions;
}

/**
 * One pass of {@link placeLabels}, in the given order.
 *
 * @param nodes - Every node, in the order to place them.
 * @returns The placements, and the ids of the nodes that found no clear side.
 */
function placeLabelsInOrder(nodes: readonly LabelCandidate[]): {
  positions: Record<string, NodePlacement>;
  stuck: string[];
} {
  const placed: Box[] = [];
  const positions: Record<string, NodePlacement> = {};
  const stuck: string[] = [];
  /** Collisions of one label box with other nodes and the labels placed so far. */
  const collisions = (node: LabelCandidate, box: Box) => {
    const grown = {
      x: box.x - LABEL_CLEARANCE,
      y: box.y - LABEL_CLEARANCE,
      width: box.width + LABEL_CLEARANCE * 2,
      height: box.height + LABEL_CLEARANCE * 2,
    };
    let hits = 0;
    for (const other of nodes) {
      if (other !== node && boxHitsCircle(grown, other, outerRadius(other.kind))) hits++;
    }
    for (const label of placed) if (boxesOverlap(grown, label)) hits++;
    return hits;
  };
  for (const node of nodes) {
    const sides = [...node.prefer, ...LABEL_SIDES.filter((side) => !node.prefer.includes(side))];
    let best: { side: LabelSide; box: Box; hits: number } | null = null;
    for (const side of sides) {
      const box = labelBox(node.kind, { x: node.x, y: node.y, label: side }, node.text);
      const hits = collisions(node, box);
      if (best === null || hits < best.hits) best = { side, box, hits };
      if (hits === 0) break;
    }
    if (best === null) continue;
    if (best.hits > 0) stuck.push(node.id);
    placed.push(best.box);
    positions[node.id] = { x: node.x, y: node.y, label: best.side };
  }
  return { positions, stuck };
}

/**
 * The smallest box containing every box, grown by `padding` on each side.
 *
 * @param boxes - Boxes to fit (at least one).
 * @param padding - Space to add around the union.
 * @returns The fitted box.
 */
export function fitBoxes(boxes: readonly Box[], padding = 0): Box {
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.width));
  const maxY = Math.max(...boxes.map((box) => box.y + box.height));
  return {
    x: round(minX - padding),
    y: round(minY - padding),
    width: round(maxX - minX + padding * 2),
    height: round(maxY - minY + padding * 2),
  };
}

/**
 * Every node's kind and visible label, in label priority order (start node, hubs, skills).
 *
 * @param map - The derived map.
 * @returns Node id, kind and label text.
 */
export function nodeLabels(map: SkillMap): { id: string; kind: SkillMapNodeKind; label: string }[] {
  return [
    { id: START_ID, kind: "start", label: nodeLabelText("start", "") },
    ...map.branches.map((branch) => ({
      id: branch.nodeId,
      kind: "hub" as const,
      label: branch.name,
    })),
    ...map.skills.map((skill) => ({ id: skill.id, kind: "skill" as const, label: skill.name })),
  ];
}

/**
 * The input for {@link placeLabels}: every node with its position and preferred sides.
 *
 * @param map - The derived map.
 * @param where - A node's position and preferred label sides.
 * @returns The candidates, start node first, then hubs, then skills.
 */
function labelCandidates(
  map: SkillMap,
  where: (
    id: string,
    kind: SkillMapNodeKind,
  ) => { x: number; y: number; prefer: readonly LabelSide[] },
): LabelCandidate[] {
  return nodeLabels(map).map(({ id, kind, label }) => ({
    id,
    kind,
    text: label,
    ...where(id, kind),
  }));
}

/**
 * Finishes a layout: the box that fits every node, ring and label.
 *
 * @param map - The derived map.
 * @param kind - Which layout this is.
 * @param positions - Every node's placement.
 * @param edges - The connectors with their paths.
 * @returns The layout.
 */
function finishLayout(
  map: SkillMap,
  kind: SkillMapLayoutKind,
  positions: Record<string, NodePlacement>,
  edges: SkillMapEdge[],
): SkillMapLayout {
  const boxes = nodeLabels(map).map((node) => nodeBox(node.kind, positions[node.id], node.label));
  return { kind, positions, edges, bounds: fitBoxes(boxes, SKILL_MAP_METRICS.padding) };
}

/** A point in polar form: distance from the start node and angle in radians. */
interface Polar {
  r: number;
  a: number;
}

/**
 * The skill a skill is placed next to in both layouts: its deepest prerequisite, the first one
 * listed when several are as deep. It is always exactly one step less deep.
 *
 * @param skill - A skill.
 * @param byId - The branch's skills by id.
 * @returns The parent, or `null` for a skill on the hub.
 */
function parentSkill(
  skill: SkillMapSkill,
  byId: ReadonlyMap<string, SkillMapSkill>,
): SkillMapSkill | null {
  const required = skill.requires.flatMap((id) => byId.get(id) ?? []);
  return required.reduce<SkillMapSkill | null>(
    (deepest, next) => (deepest === null || next.depth > deepest.depth ? next : deepest),
    null,
  );
}

/**
 * The node every skill is placed next to: its deepest prerequisite, or its branch's hub.
 *
 * @param map - The derived map.
 * @returns Skill id -> node id.
 */
export function parentNodeIds(map: SkillMap): Map<string, string> {
  const byId = new Map(map.skills.map((skill) => [skill.id, skill]));
  return new Map(
    map.skills.map((skill) => [
      skill.id,
      parentSkill(skill, byId)?.id ?? hubNodeId(skill.branchId),
    ]),
  );
}

/**
 * The map without the skills of collapsed branches: what focus can move through
 * ({@link focusOrder}, {@link treeFocusTarget}). The hubs stay.
 *
 * @param map - The derived map.
 * @param collapsed - The collapsed branches' ids.
 * @returns The visible part of the map.
 */
export function withoutBranches(map: SkillMap, collapsed: ReadonlySet<string>): SkillMap {
  return {
    branches: map.branches.map((branch) =>
      collapsed.has(branch.id) ? { ...branch, skillIds: [] } : branch,
    ),
    skills: map.skills.filter((skill) => !collapsed.has(skill.branchId)),
  };
}

/**
 * A branch's skills grouped by the one they are placed next to ({@link parentSkill}).
 *
 * @param skills - One branch's skills.
 * @returns Parent id (`null` for the hub) -> its children, in data order.
 */
function childSkills(skills: readonly SkillMapSkill[]): Map<string | null, SkillMapSkill[]> {
  const byId = new Map(skills.map((skill) => [skill.id, skill]));
  const children = new Map<string | null, SkillMapSkill[]>();
  for (const skill of skills) {
    const parent = parentSkill(skill, byId)?.id ?? null;
    children.set(parent, [...(children.get(parent) ?? []), skill]);
  }
  return children;
}

/** Where one skill goes in the Constellation, before its ring's radius is known. */
interface RadialSpot {
  id: string;
  depth: number;
  /** The middle of the skill's slice of the circle, in radians. */
  a: number;
  /** How many lanes out of its ring it sits. */
  lane: number;
}

/** Rounds {@link radialBranches} may take to settle the width of the skills on the hubs. */
const ROOT_ROUNDS = 50;

/** One branch's slice of the circle: the hub's angle and the spot of every skill. */
interface RadialBranch {
  /** The hub's node id. */
  hub: string;
  a: number;
  spots: RadialSpot[];
}

/**
 * Shares the circle out as a tidy radial tree. A skill is as wide as its children together, and
 * at least one slot (on the hub `rootSlots`, and on a big map enough slots for `rootArc` along the
 * first ring); a branch is as wide as its skills on the hub.
 * Branches follow each other clockwise, and every skill sits in the middle of its slice with its
 * children, in data order, side by side in that same slice. So each group stays together and no
 * connector between a skill and its parent ever leaves the group's slice: none can cross another.
 *
 * Skills with no children (past the hub's ring) alternate over `lanes`, which leaves room for
 * their names: along each ring, clockwise across every branch, a leaf takes the lane after its
 * neighbour's, and a skill with children stays on the ring itself (lane 0). So a leaf next to a
 * skill with children, or next to a leaf of the neighbouring branch, is never on the same lane
 * as it, however narrow the slots get on a big map.
 *
 * @param map - The derived map.
 * @returns One entry per branch, in data order.
 */
function radialBranches(map: SkillMap): RadialBranch[] {
  const { firstHubDeg, rootSlots, rootArc, firstRing, maxSlotDeg, lanes } = CONSTELLATION;
  const childrenByBranch = map.branches.map((branch) =>
    childSkills(map.skills.filter((skill) => skill.branchId === branch.id)),
  );
  /** Every branch's widths in slots, when a skill on the hub needs at least `rootMin` slots. */
  const measureAll = (rootMin: number) =>
    map.branches.map((branch, index) => {
      const children = childrenByBranch[index];
      const widths = new Map<string, number>();
      /** A skill's width in slots, from its children up. */
      const measure = (skill: SkillMapSkill): number => {
        const inner = (children.get(skill.id) ?? []).reduce((sum, c) => sum + measure(c), 0);
        const width = Math.max(skill.depth === 1 ? rootMin : 1, inner);
        widths.set(skill.id, width);
        return width;
      };
      const slots = (children.get(null) ?? []).reduce((sum, skill) => sum + measure(skill), 0);
      // A branch with no skills still needs room for its hub.
      return { hub: branch.nodeId, children, widths, slots: Math.max(slots, rootMin) };
    });
  /** One slot's angle and the circle's share per slot, for the measured branches. */
  const angles = (measured: readonly { slots: number }[]) => {
    const turn = (Math.PI * 2) / measured.reduce((sum, { slots }) => sum + slots, 0);
    return { turn, slot: Math.min(turn, radians(maxSlotDeg)) };
  };
  const plain = measureAll(rootSlots);
  let branches = plain;
  let { turn, slot } = angles(plain);
  // On a big map, widen the skills on the hubs until each has `rootArc` along the first ring.
  // Wider roots narrow every slot, so repeat until the width settles. When it never does (the
  // first ring cannot hold every root at that arc), keep `rootSlots` and let the rings grow.
  let rootMin: number = rootSlots;
  for (let round = 0; ; round++) {
    const wanted = Math.max(rootSlots, rootArc / (firstRing * slot));
    if (Math.abs(wanted - rootMin) < 1e-6) break;
    if (round === ROOT_ROUNDS) {
      branches = plain;
      ({ turn, slot } = angles(plain));
      break;
    }
    rootMin = wanted;
    branches = measureAll(rootMin);
    ({ turn, slot } = angles(branches));
  }
  let edge = radians(firstHubDeg) - ((branches[0]?.slots ?? 0) * turn) / 2;
  // Skills that something is placed next to; every other skill is a leaf.
  const parents = new Set(branches.flatMap(({ children }) => [...children.keys()]));
  const radial = branches.map(({ hub, children, widths, slots }): RadialBranch => {
    const middle = edge + (slots * turn) / 2;
    edge += slots * turn;
    const spots: RadialSpot[] = [];
    /** Places the children of a skill (or of the hub) side by side, centred on its angle. */
    const place = (parent: string | null, centre: number) => {
      const group = children.get(parent) ?? [];
      const total = group.reduce((sum, { id }) => sum + (widths.get(id) ?? 1), 0);
      let from = centre - (total * slot) / 2;
      for (const { id, depth } of group) {
        const width = (widths.get(id) ?? 1) * slot;
        spots.push({ id, depth, a: from + width / 2, lane: 0 });
        place(id, from + width / 2);
        from += width;
      }
    };
    place(null, middle);
    return { hub, a: middle, spots };
  });
  assignLanes(radial, lanes, (spot) => spot.depth > 1 && !parents.has(spot.id));
  return radial;
}

/**
 * Sets the lane of every leaf, ring by ring: walking each ring clockwise across all branches, a
 * leaf takes the lane after the previous skill's on that ring (wrapping after the last lane), and
 * any other skill keeps lane 0. Mutates the spots' `lane`.
 *
 * @param branches - The planned branches; their spots' angles increase clockwise.
 * @param lanes - How many lanes a leaf may use.
 * @param isLeaf - Whether a spot alternates (a skill with no children, past the hub's ring).
 */
function assignLanes(
  branches: readonly RadialBranch[],
  lanes: number,
  isLeaf: (spot: RadialSpot) => boolean,
): void {
  const rows = new Map<number, RadialSpot[]>();
  for (const spot of branches.flatMap((branch) => branch.spots)) {
    rows.set(spot.depth, [...(rows.get(spot.depth) ?? []), spot]);
  }
  for (const row of rows.values()) {
    // With no neighbour yet, the first leaf of a ring starts on the ring itself.
    let previous = lanes - 1;
    for (const spot of [...row].sort((p, q) => p.a - q.a)) {
      spot.lane = isLeaf(spot) ? (previous + 1) % lanes : 0;
      previous = spot.lane;
    }
  }
}

/**
 * Whether a Constellation connector (see {@link radialEdgePath}) passes closer than `clear` to a
 * point.
 *
 * @param from - The parent's position.
 * @param to - The child's position.
 * @param turns - The connector's turns.
 * @param at - The point to keep clear of.
 * @param clear - The distance to keep.
 * @returns `true` when the connector runs through that circle.
 */
export function radialEdgeHits(
  from: Polar,
  to: Polar,
  turns: readonly RadialTurn[],
  at: Polar,
  clear: number,
): boolean {
  /** Distance from the point to a straight leg along angle `a`, between two radii. */
  const legDistance = (a: number, r1: number, r2: number) => {
    const along = at.r * Math.cos(at.a - a);
    const r = Math.min(Math.max(along, Math.min(r1, r2)), Math.max(r1, r2));
    return Math.hypot(along - r, at.r * Math.sin(at.a - a));
  };
  if (from.r === 0) return legDistance(to.a, 0, to.r) < clear;
  let { r, a } = from;
  for (const next of turns) {
    if (legDistance(a, r, next.ring) < clear) return true;
    // Beside the arc itself; past its ends the legs are closer.
    const onArc = at.a > Math.min(a, next.a) && at.a < Math.max(a, next.a);
    if (onArc && Math.abs(at.r - next.ring) < clear) return true;
    r = next.ring;
    a = next.a;
  }
  return legDistance(a, r, to.r) < clear;
}

/** A node's id, kind and visible label ({@link nodeLabels}). */
type MapNodeLabel = ReturnType<typeof nodeLabels>[number];

/** A node of a Constellation being planned. */
interface RadialDisc extends MapNodeLabel {
  at: Polar;
  x: number;
  y: number;
  /** The radius to keep clear ({@link outerRadius}). */
  r: number;
}

/**
 * Places the labels of the planned nodes.
 *
 * @param discs - The nodes placed so far, in label priority order.
 * @returns Node id -> placement.
 */
function placeRadialLabels(discs: readonly RadialDisc[]): Record<string, NodePlacement> {
  return placeLabels(
    discs.map(({ id, kind, label, x, y }) => ({
      id,
      kind,
      text: label,
      x: round(x),
      y: round(y),
      // Hubs below the start node put their label above, facing the centre.
      prefer: kind === "hub" && y > 1e-6 ? ["above"] : ["below"],
    })),
  );
}

/**
 * The planned nodes as discs, for the ones that have a position already.
 *
 * @param nodes - Every node of the map.
 * @param polar - Node id -> position, for the nodes placed so far.
 * @returns The discs, in the order of `nodes`.
 */
function radialDiscs(
  nodes: readonly MapNodeLabel[],
  polar: ReadonlyMap<string, Polar>,
): RadialDisc[] {
  return nodes.flatMap((node) => {
    const at = polar.get(node.id);
    if (!at) return [];
    const { r, a } = at;
    return [{ ...node, at, x: r * Math.cos(a), y: r * Math.sin(a), r: outerRadius(node.kind) }];
  });
}

/**
 * The turns of a connector. Between a skill and the one it is placed next to (or a hub), one turn
 * is always enough. Any other prerequisite may be anywhere in the branch, so its connector goes
 * around: it turns in the gap beyond its own ring, runs out between the skills in the way, and
 * turns again in the gap below the child. The nearest clear way is taken.
 *
 * @param link - The connector.
 * @param direct - It joins a skill to the one it is placed next to, or to a hub.
 * @param polar - The positions; both ends are placed.
 * @param discs - {@link radialDiscs}.
 * @returns The turns for {@link radialEdgePath}.
 */
function radialTurns(
  link: SkillMapLink,
  direct: boolean,
  polar: ReadonlyMap<string, Polar>,
  discs: readonly RadialDisc[],
): RadialTurn[] {
  const from = polar.get(link.from)!;
  const to = polar.get(link.to)!;
  const straight = directTurns(from, to);
  if (direct) return straight;
  const { laneGap, lanes, step } = CONSTELLATION;
  // From a ring, past its lanes, half way to the next ring.
  const gap = (laneGap * (lanes - 1) + step) / 2;
  const inner = from.r + gap;
  const outer = Math.max(inner, to.r - (step - gap));
  const others = discs.filter(({ id }) => id !== link.from && id !== link.to);
  /** About 20 units along the inner ring per try, to both sides, up to half the circle. */
  const tries = Math.ceil((Math.PI * inner) / 20) * 2;
  for (let i = 0; i <= tries; i++) {
    const a = to.a + ((i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * 20) / inner;
    const turns = [
      { ring: inner, a },
      { ring: outer, a: to.a },
    ];
    if (!others.some(({ at, r }) => radialEdgeHits(from, to, turns, at, r))) return turns;
  }
  return straight;
}

/**
 * Whether everything planned so far has room: no two nodes touch, no connector runs through a
 * node it does not join, and every label is clear of the other nodes and labels. The cheap checks
 * come first, since the planner asks this for every radius it tries.
 *
 * @param discs - {@link radialDiscs}.
 * @param edges - The connectors between them, with their turns.
 * @returns `true` when nothing collides.
 */
function planFits(
  discs: readonly RadialDisc[],
  edges: readonly { link: SkillMapLink; from: Polar; to: Polar; turns: RadialTurn[] }[],
): boolean {
  const touching = discs.some((a, i) =>
    discs.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r + LABEL_CLEARANCE),
  );
  if (touching) return false;
  const crossed = edges.some(({ link, from, to, turns }) =>
    discs.some(
      ({ id, at, r }) =>
        id !== link.from && id !== link.to && radialEdgeHits(from, to, turns, at, r),
    ),
  );
  if (crossed) return false;
  const positions = placeRadialLabels(discs);
  const labels = discs.map(({ id, kind, label }) => labelBox(kind, positions[id], label));
  return labels.every(
    (box, i) =>
      discs.every((disc, j) => i === j || !boxHitsCircle(box, disc, disc.r)) &&
      labels.slice(i + 1).every((other) => !boxesOverlap(box, other)),
  );
}

/**
 * The Constellation layout, a tidy radial tree: the start node at the origin, the hubs on a ring
 * around it (the first at the top left, then clockwise) and the skills on rings further out, one
 * per depth, each group in its own slice of the circle ({@link radialBranches}). Hub labels sit
 * on the side facing the start node. A skill with several prerequisites is placed next to the
 * deepest one ({@link parentSkill}); all its connectors are drawn ({@link radialTurns}).
 *
 * A map that fits keeps the approved radii. Otherwise rings are filled from the inside out, and
 * one moves outward, for the branch that needs it only, until its content fits
 * ({@link planFits}); a ring that never does, up to `maxTries`, stays where it was. No randomness
 * and no measuring: the same data always gives the same map.
 *
 * @param map - The derived map.
 * @returns Positions, connectors and the fitted box.
 */
export function layoutConstellation(map: SkillMap): SkillMapLayout {
  const { hubRadius, firstRing, step, laneGap, growBy, maxTries } = CONSTELLATION;
  const nodes = nodeLabels(map);
  const links = skillMapLinks(map);
  const branches = radialBranches(map);
  const byId = new Map(map.skills.map((skill) => [skill.id, skill]));
  const polar = new Map<string, Polar>([[START_ID, { r: 0, a: 0 }]]);

  /** The planned nodes and connectors, for the positions set so far. */
  const plan = () => {
    const discs = radialDiscs(nodes, polar);
    const edges = links.flatMap((link) => {
      const from = polar.get(link.from);
      const to = polar.get(link.to);
      if (!from || !to) return [];
      const child = byId.get(link.to);
      const direct =
        !byId.has(link.from) || (child && parentSkill(child, byId)?.id === link.from) === true;
      return [{ link, from, to, turns: radialTurns(link, direct, polar, discs) }];
    });
    return { discs, edges };
  };
  /** Sets a ring with `put`, moving it out from `base` until it fits; returns its radius. */
  const settle = (base: number, put: (radius: number) => void): number => {
    for (let tries = 0; tries < maxTries; tries++) {
      const radius = base + tries * growBy;
      put(radius);
      const { discs, edges } = plan();
      if (planFits(discs, edges)) return radius;
    }
    put(base);
    return base;
  };

  const hubRing = settle(hubRadius, (r) => {
    for (const { hub, a } of branches) polar.set(hub, { r, a });
  });
  // Each branch's current ring, so a crowded branch never pushes a sparse one out.
  const rings = branches.map(() => hubRing);
  const deepest = Math.max(0, ...map.branches.map((branch) => branch.depth));
  for (let depth = 1; depth <= deepest; depth++) {
    branches.forEach(({ spots }, index) => {
      const row = spots.filter((spot) => spot.depth === depth);
      if (row.length === 0) return;
      const base = rings[index] + (depth === 1 ? firstRing - hubRadius : step);
      rings[index] = settle(base, (radius) => {
        for (const { id, a, lane } of row) polar.set(id, { r: radius + lane * laneGap, a });
      });
    });
  }

  const { discs, edges } = plan();
  return finishLayout(
    map,
    "constellation",
    placeRadialLabels(discs),
    edges.map(({ link, from, to, turns }) => ({ ...link, d: radialEdgePath(from, to, turns) })),
  );
}

/**
 * The row of each of a branch's skills in the World tree, as a tidy horizontal tree in data
 * order: skills that nothing branches off take the next free row, and a parent sits at the mean
 * row of its children. Subtrees never share rows, so nodes of one column are at least a row apart.
 *
 * @param skills - One branch's skills.
 * @returns Skill id -> row, from 0 down; a parent's row may be a fraction.
 */
function treeRows(skills: readonly SkillMapSkill[]): Map<string, number> {
  const children = childSkills(skills);
  const rows = new Map<string, number>();
  let nextRow = 0;
  /** Places a skill after its whole subtree and returns its row. */
  const place = (skill: SkillMapSkill): number => {
    const below = (children.get(skill.id) ?? []).map(place);
    const row = below.length > 0 ? below.reduce((sum, r) => sum + r, 0) / below.length : nextRow++;
    rows.set(skill.id, row);
    return row;
  };
  children.get(null)?.forEach(place);
  return rows;
}

/**
 * The World tree connector between two skills: right from the parent, along the gap before the
 * child's column, then right into the child. When the prerequisite is more than one column back,
 * the line first crosses the columns in between at a height where it meets no skill.
 *
 * @param from - The prerequisite's position.
 * @param to - The child's position.
 * @param skills - The positions of all the branch's skills.
 * @returns SVG path data.
 */
function treeSkillEdge(
  from: { x: number; y: number },
  to: { x: number; y: number },
  skills: readonly { x: number; y: number }[],
): string {
  const { row, column, elbow } = WORLD_TREE;
  // The gaps right after the prerequisite's column and right before the child's.
  const first = from.x + column - elbow;
  const last = to.x - elbow;
  const between = skills.filter(({ x }) => x > first && x < last);
  /** Whether a horizontal line at `y` passes every skill in between. */
  const clear = (y: number) => between.every((s) => Math.abs(s.y - y) >= outerRadius("skill"));
  // The child's own height, else the nearest clear one: past the branch's edge there always is.
  let lane = to.y;
  for (let tries = 1; !clear(lane); tries++) {
    const side = tries % 2 === 0 ? 1 : -1;
    lane = to.y + side * Math.ceil(tries / 2) * (row / 4);
  }
  return steppedPath([
    from,
    { x: first, y: from.y },
    { x: first, y: lane },
    { x: last, y: lane },
    { x: last, y: to.y },
    to,
  ]);
}

/**
 * The World tree layout, read from the top: the start node with its label above it, a horizontal
 * bus to the hubs side by side below it (labels above them too), and under each hub a vertical
 * trunk. The skills on the hub (the master skills) hang off the trunk to the right, in data order
 * from top to bottom, and the skills that require them branch further right, one column per depth
 * ({@link treeRows}). A branch is as wide as its skills and labels. The start node is centred
 * between the first and the last trunk, or as close to that as its open card allows without
 * covering a hub ({@link startOffset}).
 *
 * A skill with several prerequisites is placed beside the deepest one ({@link parentSkill}); all
 * its connectors are drawn.
 *
 * @param map - The derived map.
 * @returns Positions, stepped connectors and the fitted box.
 */
export function layoutWorldTree(map: SkillMap): SkillMapLayout {
  const { row, column, firstColumn, hubY, firstRow, busY, branchGap } = WORLD_TREE;
  const trunks: number[] = [];
  // Skill id -> position relative to its branch's trunk (x) and the start node (y).
  const local = new Map<string, { x: number; y: number }>();
  let right = 0;
  for (const branch of map.branches) {
    const skills = map.skills.filter((skill) => skill.branchId === branch.id);
    const rows = treeRows(skills);
    const boxes = [nodeBox("hub", { x: 0, y: hubY, label: "above" }, branch.name)];
    for (const skill of skills) {
      const x = firstColumn + (skill.depth - 1) * column;
      const y = hubY + firstRow + (rows.get(skill.id) ?? 0) * row;
      local.set(skill.id, { x, y });
      boxes.push(nodeBox("skill", { x, y, label: "below" }, skill.name));
    }
    const box = fitBoxes(boxes);
    trunks.push(right - box.x);
    right += box.width + branchGap;
  }
  const middle = startOffset(
    map.branches.map((branch, index) => ({ trunk: trunks[index], name: branch.name })),
  );
  const points: Record<string, { x: number; y: number }> = { [START_ID]: { x: 0, y: 0 } };
  map.branches.forEach((branch, index) => {
    const trunk = trunks[index] - middle;
    points[branch.nodeId] = { x: round(trunk), y: hubY };
    for (const id of branch.skillIds) {
      const { x, y } = local.get(id) ?? { x: 0, y: 0 };
      points[id] = { x: round(trunk + x), y: round(y) };
    }
  });
  const positions = placeLabels(
    labelCandidates(map, (id, kind) => ({
      ...points[id],
      // Below a skill; above the start node and the hubs, whose lines leave downward.
      prefer: kind === "skill" ? ["below"] : ["above"],
    })),
  );
  const branchOf = new Map(map.skills.map((skill) => [skill.id, skill.branchId]));
  const edges = skillMapLinks(map).map((link) => {
    const from = points[link.from];
    const to = points[link.to];
    let d: string;
    if (link.from === START_ID) {
      d = steppedPath([from, { x: from.x, y: busY }, { x: to.x, y: busY }, to]);
    } else if (!branchOf.has(link.from)) {
      // Down the trunk, then right to a skill on the hub.
      d = steppedPath([from, { x: from.x, y: to.y }, to]);
    } else {
      const branch = branchOf.get(link.to);
      const skills = map.skills.filter((skill) => skill.branchId === branch);
      d = treeSkillEdge(
        from,
        to,
        skills.map(({ id }) => points[id]),
      );
    }
    return { ...link, d };
  });
  return finishLayout(map, "tree", positions, edges);
}

/**
 * How far an open skill card reaches right of its node in the World tree, in map units: the rest
 * of the card hangs to the left, so it never covers the node's children, which are to the right.
 */
export const TREE_CARD_OVERHANG = 72;

/**
 * The width of an open card in the World tree, in map units at the default scale: the 20 rem of
 * `SkillDetails` (`w-[min(20rem,90vw)]`).
 */
export const TREE_CARD_WIDTH = 320;

/** Space kept between the start node's open card and a hub beside it, in map units. */
const START_CARD_CLEARANCE = 8;

/**
 * Where the World tree's start node goes along the hub row: centred between the first and the
 * last trunk, unless its open card (which hangs to the left, {@link TREE_CARD_OVERHANG}) would
 * then cover a hub. Then it moves the shortest way to a spot where the card fits between the
 * hubs. On a map with a hub near the middle this is a small step off centre.
 *
 * @param hubs - Each branch's trunk x (left to right) and name, for its hub's box.
 * @returns The start node's x, in the same units as the trunks.
 */
function startOffset(hubs: readonly { trunk: number; name: string }[]): number {
  const { hubY } = WORLD_TREE;
  const centre = ((hubs[0]?.trunk ?? 0) + (hubs.at(-1)?.trunk ?? 0)) / 2;
  const boxes = hubs.map(({ trunk, name }) =>
    nodeBox("hub", { x: trunk, y: hubY, label: "above" }, name),
  );
  /** Whether the card of a start node at `x` clears every hub, with room to spare. */
  const fits = (x: number) =>
    boxes.every(
      (box) =>
        box.x >= x + TREE_CARD_OVERHANG + START_CARD_CLEARANCE ||
        box.x + box.width <= x + TREE_CARD_OVERHANG - TREE_CARD_WIDTH - START_CARD_CLEARANCE,
    );
  if (fits(centre)) return centre;
  // The card's right edge just left of a hub, or its left edge just right of one.
  const spots = boxes.flatMap((box) => [
    box.x - TREE_CARD_OVERHANG - START_CARD_CLEARANCE,
    box.x + box.width - TREE_CARD_OVERHANG + TREE_CARD_WIDTH + START_CARD_CLEARANCE,
  ]);
  const best = spots.filter(fits).sort((a, b) => Math.abs(a - centre) - Math.abs(b - centre))[0];
  return best ?? centre;
}

/**
 * How far nodes reach from the start node, to the side and up or down, in map units: each node's
 * whole drawing, without its label.
 *
 * @param map - The derived map.
 * @param layout - One of its layouts.
 * @param depth - Skills up to this depth count; 0 for the hubs alone.
 * @returns The furthest reach in either direction, per axis.
 */
export function reachFromStart(
  map: SkillMap,
  layout: SkillMapLayout,
  depth: number,
): { x: number; y: number } {
  const start = layout.positions[START_ID];
  const discs = [
    { id: START_ID, r: outerRadius("start") },
    ...map.branches.map(({ nodeId }) => ({ id: nodeId, r: outerRadius("hub") })),
    ...map.skills
      .filter((skill) => skill.depth <= depth)
      .map(({ id }) => ({ id, r: outerRadius("skill") })),
  ];
  const along = (axis: "x" | "y") =>
    Math.max(...discs.map(({ id, r }) => Math.abs(layout.positions[id][axis] - start[axis]) + r));
  return { x: along("x"), y: along("y") };
}

/** Everything the About page passes to the client skill map. */
export interface SkillMapData {
  map: SkillMap;
  layouts: Record<SkillMapLayoutKind, SkillMapLayout>;
}

/**
 * Derives the map and both layouts for the About page, with usage counts from the projects and
 * the experience entries.
 *
 * @param tree - The validated `profile.skillTree`.
 * @param projects - All projects (only `tech` is read).
 * @param experience - The published (redacted) experience entries (only `tech` is read); omit
 *   when the company counts are not shown.
 * @returns The map and its Constellation and World tree layouts. The input is not mutated.
 */
export function buildSkillMap(
  tree: readonly SkillTreeBranchInput[],
  projects: readonly Pick<Project, "tech">[],
  experience: readonly TechTagged[] = [],
): SkillMapData {
  const map = deriveSkillMap(
    tree,
    (name) => countProjectsUsingSkill(name, projects),
    (name) => countCompaniesUsingSkill(name, experience),
  );
  return {
    map,
    layouts: { constellation: layoutConstellation(map), tree: layoutWorldTree(map) },
  };
}

/**
 * The nodes on the path from a node back to the start node: for a skill, the skill, every
 * transitive prerequisite, the hub (reached through the skills that hang off it) and the start
 * node; for a hub, the hub and the start node; for the start node, itself.
 *
 * @param map - The derived map.
 * @param id - A node id, or `null`.
 * @returns The node ids on the path; empty for `null` or an unknown id.
 */
export function pathToStart(map: SkillMap, id: string | null): Set<string> {
  const path = new Set<string>();
  if (id === null) return path;
  if (id === START_ID) return path.add(START_ID);
  const branch = map.branches.find((item) => item.nodeId === id);
  if (branch) return path.add(branch.nodeId).add(START_ID);
  const byId = new Map(map.skills.map((skill) => [skill.id, skill]));
  const pending = byId.has(id) ? [id] : [];
  while (pending.length > 0) {
    const current = byId.get(pending.pop()!);
    if (!current || path.has(current.id)) continue;
    path.add(current.id);
    if (current.requires.length === 0) path.add(hubNodeId(current.branchId)).add(START_ID);
    pending.push(...current.requires);
  }
  return path;
}

/**
 * Whether a connector is on a traced path: both of its ends are on it.
 *
 * @param link - A connector.
 * @param path - From {@link pathToStart}.
 * @returns `true` when the connector should light up.
 */
export function isLinkOnPath(link: SkillMapLink, path: ReadonlySet<string>): boolean {
  return path.has(link.from) && path.has(link.to);
}

/**
 * The order the roving focus moves through: the start node, then each branch's hub followed by
 * its skills in data order.
 *
 * @param map - The derived map.
 * @returns Node ids in focus order.
 */
export function focusOrder(map: SkillMap): string[] {
  return [START_ID, ...map.branches.flatMap((branch) => [branch.nodeId, ...branch.skillIds])];
}

/**
 * Joins names as English prose: `A`, `A and B`, `A, B and C`.
 *
 * @param names - Names to join.
 * @returns The joined text (empty for no names).
 */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * What a screen reader reads for a skill node: name, rank and prerequisites, for example
 * `React, Mastered, requires TypeScript` or `Git, Mastered` for a skill on the hub.
 *
 * @param node - A skill.
 * @returns The accessible name.
 */
export function skillNodeLabel(node: Pick<SkillMapSkill, "name" | "rank" | "requiresNames">) {
  const base = `${node.name}, ${rankLabel(node.rank)}`;
  return node.requiresNames.length > 0
    ? `${base}, requires ${joinNames(node.requiresNames)}`
    : base;
}

/**
 * What a screen reader reads for a hub, for example `Front end branch, 6 skills`.
 *
 * @param branch - A branch.
 * @returns The accessible name.
 */
export function hubNodeLabel(branch: Pick<SkillMapBranch, "name" | "skillIds">): string {
  const count = branch.skillIds.length;
  return `${branch.name} branch, ${count} ${count === 1 ? "skill" : "skills"}`;
}

/**
 * What a screen reader reads for the start node, for example `Start, 4 branches`.
 *
 * @param branchCount - How many branches leave the start node.
 * @returns The accessible name.
 */
export function startNodeLabel(branchCount: number): string {
  return `Start, ${branchCount} ${branchCount === 1 ? "branch" : "branches"}`;
}

/**
 * Roving focus through the map nodes in {@link focusOrder}, as the Constellation uses it: the
 * index a key press moves to, wrapping at both ends. ArrowRight and ArrowDown move forward by one
 * (away from the start node), ArrowLeft and ArrowUp back by one. Home and End jump to the first
 * and last node.
 *
 * @param key - `KeyboardEvent.key`.
 * @param index - The current index (an index outside the list counts as before the first).
 * @param length - Number of items.
 * @returns The new index, or `null` when the key does not move focus.
 */
export function rovingIndex(key: string, index: number, length: number): number | null {
  if (length === 0) return null;
  const forward = key === "ArrowRight" || key === "ArrowDown";
  const backward = key === "ArrowLeft" || key === "ArrowUp";
  if (key === "Home") return 0;
  if (key === "End") return length - 1;
  if (forward) return index < 0 || index >= length - 1 ? 0 : index + 1;
  if (backward) return index <= 0 || index >= length ? length - 1 : index - 1;
  return null;
}

/**
 * Roving focus in the World tree, where the arrows follow the picture:
 *
 * - start node: ArrowDown or ArrowRight to the first hub;
 * - hub: ArrowLeft and ArrowRight to the hubs beside it, ArrowDown to its first skill, ArrowUp to
 *   the start node;
 * - skill: ArrowRight to the first skill that branches off it, ArrowLeft to the one it branches
 *   off (or the hub), ArrowUp and ArrowDown to its neighbours in the same column of the branch;
 *   ArrowUp from the top of a column goes back to the one the skill branches off (or the hub).
 *
 * Where there is nothing in that direction, focus stays. Home and End go to the first and last
 * node of {@link focusOrder}. Every node can be reached.
 *
 * @param map - The derived map, without its hidden skills ({@link withoutBranches}).
 * @param positions - The World tree's positions.
 * @param key - `KeyboardEvent.key`.
 * @param id - The focused node.
 * @returns The node to focus, or `null` when the key does not move focus.
 */
export function treeFocusTarget(
  map: SkillMap,
  positions: SkillMapLayout["positions"],
  key: string,
  id: string,
): string | null {
  const order = focusOrder(map);
  if (key === "Home") return order[0];
  if (key === "End") return order[order.length - 1];
  if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(key)) return null;

  const hubs = map.branches.map((branch) => branch.nodeId);
  if (id === START_ID) return key === "ArrowDown" || key === "ArrowRight" ? (hubs[0] ?? id) : id;
  const byId = new Map(map.skills.map((skill) => [skill.id, skill]));
  /** The top skill of a list, or the focused node for an empty one. */
  const top = (skills: readonly SkillMapSkill[]) =>
    [...skills].sort((a, b) => positions[a.id].y - positions[b.id].y)[0]?.id ?? id;
  const skill = byId.get(id);
  if (!skill) {
    if (key === "ArrowUp") return START_ID;
    if (key === "ArrowDown") {
      return top(map.skills.filter((s) => s.depth === 1 && hubNodeId(s.branchId) === id));
    }
    return hubs[hubs.indexOf(id) + (key === "ArrowRight" ? 1 : -1)] ?? id;
  }
  const hub = hubNodeId(skill.branchId);
  if (key === "ArrowLeft") return parentSkill(skill, byId)?.id ?? hub;
  if (key === "ArrowRight") return top(map.skills.filter((s) => parentSkill(s, byId) === skill));
  const neighbours = map.skills
    .filter((s) => s.branchId === skill.branchId && s.depth === skill.depth)
    .sort((a, b) => positions[a.id].y - positions[b.id].y);
  const at = neighbours.indexOf(skill);
  if (key === "ArrowDown") return neighbours[at + 1]?.id ?? id;
  return neighbours[at - 1]?.id ?? parentSkill(skill, byId)?.id ?? hub;
}
