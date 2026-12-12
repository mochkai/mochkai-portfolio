import type { CSSProperties } from "react";
import type { Point } from "@/lib/map-view";
import { parentNodeIds, type SkillMap } from "@/lib/skill-tree";

/*
 * Collapsing a branch on the skill map: every skill, its name and its connector fold into the
 * node they branch off, the outermost first, until the hub is alone; expanding plays it back.
 * Only the end states are here; the `skill-fold` class (globals.css) transitions between them.
 */

/** Delay between one depth of skills and the next, in ms. */
export const FOLD_STAGGER_MS = 55;

/** How one skill folds. */
export interface SkillFold {
  /** The node it folds into: the skill it is placed next to, or its hub. */
  into: string;
  /** Wait before it folds (the outermost skills go first), in ms. */
  foldDelay: number;
  /** Wait before it unfolds (the skills on the hub go first), in ms. */
  unfoldDelay: number;
}

/**
 * How every skill folds when its branch collapses.
 *
 * @param map - The derived map.
 * @returns Skill id -> its fold.
 */
export function skillFolds(map: SkillMap): Map<string, SkillFold> {
  const parents = parentNodeIds(map);
  const deepest = new Map(map.branches.map((branch) => [branch.id, branch.depth]));
  return new Map(
    map.skills.map(({ id, branchId, depth }) => [
      id,
      {
        into: parents.get(id)!,
        foldDelay: ((deepest.get(branchId) ?? depth) - depth) * FOLD_STAGGER_MS,
        unfoldDelay: (depth - 1) * FOLD_STAGGER_MS,
      },
    ]),
  );
}

/**
 * The inline style of a skill or its name: in place, or folded into another node (there, small,
 * transparent and hidden, which also takes it out of the focus order and the accessibility tree).
 *
 * @param at - The skill's position, in map units.
 * @param into - The position of the node it folds into.
 * @param fold - From {@link skillFolds}.
 * @param folded - The branch is collapsed.
 * @returns The style for an element drawn in map coordinates.
 */
export function foldedNodeStyle(
  at: Point,
  into: Point,
  fold: SkillFold,
  folded: boolean,
): CSSProperties {
  const origin = { transformOrigin: `${at.x}px ${at.y}px` };
  if (!folded) return { ...origin, transitionDelay: `${fold.unfoldDelay}ms` };
  return {
    ...origin,
    ...FOLDED,
    transitionDelay: `${fold.foldDelay}ms`,
    translate: `${round(into.x - at.x)}px ${round(into.y - at.y)}px`,
    scale: "0.25",
  };
}

/**
 * The inline style of a connector: it shrinks into its parent's end, so its far end travels with
 * the skill ({@link foldedNodeStyle}).
 *
 * @param from - The position of the node the connector leaves.
 * @param fold - The fold of the skill it leads to.
 * @param folded - The branch is collapsed.
 * @returns The style for the path.
 */
export function foldedEdgeStyle(from: Point, fold: SkillFold, folded: boolean): CSSProperties {
  const origin = { transformOrigin: `${from.x}px ${from.y}px` };
  if (!folded) return { ...origin, transitionDelay: `${fold.unfoldDelay}ms` };
  return { ...origin, ...FOLDED, transitionDelay: `${fold.foldDelay}ms`, scale: "0" };
}

/** What everything folded shares. */
const FOLDED = { opacity: 0, visibility: "hidden", pointerEvents: "none" } as const;

/** Rounds to 0.1 units, so the inline styles stay short. */
function round(value: number): number {
  return Math.round(value * 10) / 10 + 0;
}
