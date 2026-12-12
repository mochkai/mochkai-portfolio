import Link from "next/link";
import type { Ref } from "react";
import { CARD_PANEL } from "@/components/ui/Card";
import { cx } from "@/lib/cx";
import { joinNames, type SkillMapBranch, type SkillMapSkill } from "@/lib/skill-tree";
import { questUsageLabel, rankLabel, techFilterHref } from "@/lib/skills";
import { SkillDetailsChip } from "./SkillDetailsChip";
import { SkillDetailsHeading } from "./SkillDetailsHeading";
import { SkillIcon } from "./SkillIcon";
import { SkillRankPips } from "./SkillRankPips";

/** What the skill card shows: the start node, a hub or a skill. */
export type SkillMapSelection =
  | { kind: "start"; branches: readonly SkillMapBranch[] }
  | { kind: "hub"; branch: SkillMapBranch; skills: readonly SkillMapSkill[] }
  | {
      kind: "skill";
      skill: SkillMapSkill;
      branch: SkillMapBranch;
      /** The skills it unlocks, in data order. */
      unlocks: readonly SkillMapSkill[];
    };

/** Props for {@link SkillDetails}. */
export interface SkillDetailsProps {
  /** Element id, referenced by the open node's `aria-controls`. */
  id: string;
  /** The node the card describes. */
  selection: SkillMapSelection;
  /** Heading for the start node (the owner's name). */
  startTitle: string;
  /** Line under the start node's heading (the character class). */
  startSubtitle: string;
  /** Opens the card for another node (an Unlocks, skill or branch chip). */
  onNavigate: (nodeId: string) => void;
  /** Closes the card (the X button; Escape is handled by the map). */
  onClose: () => void;
  /**
   * Where the card sits in the map frame: its top centre, in CSS px, or `null` before the
   * frame is measured (it then sits in the middle).
   */
  position: { x: number; y: number } | null;
  /**
   * How far the card reaches right of `position`, in CSS px, with the rest of it to the left:
   * the World tree's card, which leaves the node's children (to its right) visible. `null`
   * centres the card on `position`.
   */
  overhang: number | null;
  /** The most the card may grow, in CSS px, before its content scrolls. */
  maxHeight: number;
  /**
   * How far the node (the card's emblem, drawn above the card) reaches below the card's top
   * edge, in CSS px: the content starts below it.
   */
  emblemReach: number;
  /** The card element, for focus and measuring its height. */
  ref?: Ref<HTMLDivElement>;
}

/**
 * The skill card: a non-modal dialog (`role="dialog"`, named by its heading) that pops up in
 * the map frame directly below the clicked node and follows the node while the map moves. Its
 * top edge runs through the node's centre: the node itself, drawn in a layer above the card,
 * is the card's emblem, so the card has no icon of its own and its content starts below the
 * node (`emblemReach`). With an `overhang` (the World tree) the node is near the card's right
 * corner instead of its middle, and the X button moves to the free left corner. It shows:
 *
 * - a skill: its branch, name, rank (pips plus label), "Builds on ..." (or the first
 *   skill of its branch), "Unlocks ..." chips that open that skill's card, and "Used in N
 *   quests", which links to `/projects?tech=<name>` when N > 0;
 * - a hub: the branch's skill count and a chip per skill;
 * - the start node: the owner's name and class and a chip per branch.
 *
 * A labelled X button closes it (Escape is handled by `SkillTree`, for the whole page). The card powers up (opacity and glow, no movement)
 * under `motion-safe:` only.
 */
export function SkillDetails({
  id,
  selection,
  startTitle,
  startSubtitle,
  onNavigate,
  onClose,
  position,
  overhang,
  maxHeight,
  emblemReach,
  ref,
}: SkillDetailsProps) {
  const headingId = `${id}-heading`;
  return (
    <div
      ref={ref}
      id={id}
      role="dialog"
      aria-labelledby={headingId}
      tabIndex={-1}
      data-testid="skill-details"
      style={{
        left: position?.x ?? "50%",
        top: position?.y ?? "50%",
        translate: overhang === null ? "-50%" : `calc(-100% + ${overhang}px)`,
        maxHeight,
        // The content starts a little below the emblem's lower half.
        paddingTop: emblemReach + 8,
      }}
      className={cx(
        CARD_PANEL,
        "absolute z-20 flex w-[min(20rem,90vw)] flex-col gap-4 overflow-y-auto",
        "bg-radial-[at_50%_0%] from-accent-soft to-surface to-70% px-5 pb-5 shadow-glow-lg",
        "outline-none focus-visible:border-neon motion-safe:animate-palette-in",
      )}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className={cx(
          "absolute top-2 z-10 grid size-11 place-items-center rounded-lg text-muted hover:bg-neon/10 hover:text-foreground motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out",
          overhang === null ? "right-2" : "left-2",
        )}
      >
        <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none">
          <path d="M3.5 3.5l9 9m0-9l-9 9" stroke="currentColor" strokeWidth={1.6} />
        </svg>
      </button>

      {selection.kind === "start" && (
        <>
          <SkillDetailsHeading id={headingId} label="Start node" name={startTitle} />
          <p className="text-sm text-muted">{startSubtitle}. Every branch starts here.</p>
          <ul aria-label="Branches" className="flex flex-wrap gap-2">
            {selection.branches.map((branch) => (
              <SkillDetailsChip
                key={branch.id}
                nodeId={branch.nodeId}
                name={branch.name}
                icon={<SkillIcon name={branch.iconName} className="size-4 shrink-0" />}
                onNavigate={onNavigate}
              />
            ))}
          </ul>
        </>
      )}

      {selection.kind === "hub" && (
        <>
          <SkillDetailsHeading id={headingId} label="Branch" name={selection.branch.name} />
          <p className="text-sm text-muted">
            <span className="font-semibold text-foreground">
              {selection.skills.length} {selection.skills.length === 1 ? "skill" : "skills"}
            </span>{" "}
            in this branch.
          </p>
          <ul aria-label={`${selection.branch.name} skills`} className="flex flex-wrap gap-2">
            {selection.skills.map((skill) => (
              <SkillDetailsChip
                key={skill.id}
                nodeId={skill.id}
                name={skill.name}
                icon={<SkillIcon name={skill.iconName} className="size-4 shrink-0" />}
                onNavigate={onNavigate}
              />
            ))}
          </ul>
        </>
      )}

      {selection.kind === "skill" && (
        <>
          <SkillDetailsHeading
            id={headingId}
            label={selection.branch.name}
            name={selection.skill.name}
          />
          <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-glow">
            <SkillRankPips rank={selection.skill.rank} />
            <span className="font-mono text-xs">{rankLabel(selection.skill.rank)}</span>
          </p>
          <p className="text-sm text-muted">
            {selection.skill.requiresNames.length > 0 ? (
              <>
                Builds on{" "}
                <span className="font-semibold text-foreground">
                  {joinNames(selection.skill.requiresNames)}
                </span>
              </>
            ) : (
              <>
                First skill in the{" "}
                <span className="font-semibold text-foreground">{selection.branch.name}</span>{" "}
                branch
              </>
            )}
          </p>
          {selection.unlocks.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted">Unlocks</p>
              <ul
                aria-label={`Unlocked by ${selection.skill.name}`}
                className="flex flex-wrap gap-2"
              >
                {selection.unlocks.map((skill) => (
                  <SkillDetailsChip
                    key={skill.id}
                    nodeId={skill.id}
                    name={skill.name}
                    icon={<SkillIcon name={skill.iconName} className="size-4 shrink-0" />}
                    onNavigate={onNavigate}
                  />
                ))}
              </ul>
            </div>
          )}
          <p className="text-sm">
            {selection.skill.questCount > 0 ? (
              <Link
                href={techFilterHref(selection.skill.name)}
                className="text-neon underline-offset-4 hover:underline"
              >
                {/* The skill name tells the links apart for screen readers. */}
                {questUsageLabel(selection.skill.questCount)}{" "}
                <span className="sr-only">({selection.skill.name})</span>
              </Link>
            ) : (
              <span className="text-muted">{questUsageLabel(selection.skill.questCount)}</span>
            )}
          </p>
        </>
      )}
    </div>
  );
}
