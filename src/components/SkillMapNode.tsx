import type { KeyboardEvent, PointerEvent } from "react";
import { cx } from "@/lib/cx";
import type { SkillRank } from "@/lib/schemas";
import type { SkillIconName } from "@/lib/skill-icons";
import {
  HALO_GAP,
  SKILL_MAP_METRICS,
  drawnRadius,
  hexagonPath,
  labelBox,
  type NodePlacement,
  type SkillMapNodeKind,
} from "@/lib/skill-tree";
import { SkillIcon } from "./SkillIcon";
import { SkillMapLogo } from "./SkillMapLogo";
import { SkillRankRing } from "./SkillRankRing";

/** Props for {@link SkillMapNode}. */
export interface SkillMapNodeProps {
  /** Node id: a skill id, a hub id or the start id. */
  id: string;
  kind: SkillMapNodeKind;
  placement: NodePlacement;
  /** Accessible name, for example "React, Mastered, requires TypeScript". */
  accessibleName: string;
  /** Visible label text (drawn in the label layer); sizes the click target under the label. */
  labelText: string;
  iconName: SkillIconName | null;
  /** Skills only: drives the rank ring. */
  rank?: SkillRank;
  /** On the lit path back to the start node. */
  onPath: boolean;
  /** Its skill card is open (never a hub, which has no card). */
  selected: boolean;
  /** Hubs only: how many skills its collapsed branch hides, or `null` while it is expanded. */
  hiddenCount?: number | null;
  /** The map's one Tab stop (roving tabindex). */
  tabbable: boolean;
  /** Id of the skill card, referenced while this node's card is open. */
  dialogId: string;
  /** Id of the shared radial glow gradient for the start node and hubs. */
  glowId: string;
  /** Id of the node's drawing, which the magnifier redraws above its neighbours. */
  drawingId: string;
  /** Base delay for the rank ring's unlock stagger. */
  unlockDelayMs: number;
  /** A press without movement (click, tap, Enter or Space). */
  onActivate: (id: string) => void;
  /** The node received focus. */
  onFocusNode: (id: string) => void;
  /** The node lost focus. */
  onBlurNode: () => void;
  /** Mouse hover preview; `null` when the pointer leaves. */
  onHover: (id: string | null) => void;
  /** Roving-focus and zoom keys. */
  onKeyDown: (event: KeyboardEvent<SVGGElement>, id: string) => void;
  /** Keeps the element for roving focus. */
  registerNode: (id: string, element: SVGGElement | null) => void;
  /**
   * Drawn as the open card's emblem, in the layer above the card: no click target under the
   * label (the label is under the card), and a mouse press never focuses it before the click.
   */
  emblem?: boolean;
}

/** Disc classes per kind and state. One stroke and one fill per state, so no two compete. */
function discClasses(kind: SkillMapNodeKind, onPath: boolean, selected: boolean): string {
  if (selected) return "fill-accent-soft stroke-foreground";
  // The start emblem (the chat avatar) brings its own ring: no second rim around it.
  if (kind === "start") return "fill-black stroke-none";
  if (kind === "hub" || onPath) return "fill-accent-soft stroke-neon";
  return "fill-surface stroke-neon/40 group-hover:stroke-neon/80";
}

/** Disc stroke width per kind (selected nodes get a heavier rim). */
const DISC_STROKE: Record<SkillMapNodeKind, number> = { start: 2.2, hub: 1.8, skill: 1.5 };

/** The collapsed hub's count badge: its centre and height, in map units. */
const BADGE = { x: 40, y: -32, height: 24 } as const;

/**
 * One node on the skill map: the start node (the largest, drawn with the chat avatar's emblem
 * and no rim of its own, since the emblem has its ring), a branch hub (a hexagonal crest in a
 * double rune ring, about 1.8x a skill's disc) or a round skill (icon plus a rank ring), as an SVG
 * `<g role="button">` placed from the server-computed layout. Its visible name is drawn by the
 * label layer on top of every node, so a neighbour's disc never covers it; a transparent target
 * under the label keeps the name clickable.
 *
 * Focus shows a solid ring (`:focus-visible` only); an open card adds a dashed halo, and the
 * open node is drawn as the card's emblem in a layer above the card (`emblem`). Its drawing
 * (not its hit target) is marked to magnify near a hovering pointer. A click, tap, Enter or
 * Space opens the node's skill card (`aria-haspopup="dialog"`, `aria-expanded`); on a hub it
 * collapses or expands the branch instead (`aria-expanded` is the branch's state), and a
 * collapsed hub wears a badge with the number of skills it hides. Colour changes transition
 * under `motion-safe:` only.
 */
export function SkillMapNode({
  id,
  kind,
  placement,
  accessibleName,
  labelText,
  iconName,
  rank,
  onPath,
  selected,
  hiddenCount = null,
  tabbable,
  dialogId,
  glowId,
  drawingId,
  unlockDelayMs,
  onActivate,
  onFocusNode,
  onBlurNode,
  onHover,
  onKeyDown,
  registerNode,
  emblem = false,
}: SkillMapNodeProps) {
  const { radius: radii, hubCrest, icon } = SKILL_MAP_METRICS;
  const radius = radii[kind];
  const outer = drawnRadius(kind);
  // The click target under the label, relative to the node centre: the label only, never a
  // neighbour's disc.
  const label = labelBox(kind, placement, labelText);
  const hit = { ...label, x: label.x - placement.x, y: label.y - placement.y };
  const testId = kind === "skill" ? "skill-node" : kind === "hub" ? "skill-hub" : "skill-start";

  /** Hover previews only for a mouse: a touch "hover" would fight the tap that follows. */
  const hover = (event: PointerEvent<SVGGElement>, value: string | null) => {
    if (event.pointerType === "mouse") onHover(value);
  };

  return (
    <g
      ref={(element) => registerNode(id, element)}
      role="button"
      tabIndex={tabbable ? 0 : -1}
      aria-label={accessibleName}
      aria-haspopup={kind === "hub" ? undefined : "dialog"}
      aria-expanded={kind === "hub" ? hiddenCount === null : selected}
      aria-controls={selected ? dialogId : undefined}
      data-testid={testId}
      data-node-id={id}
      data-skill-id={kind === "skill" ? id : undefined}
      data-on-path={onPath}
      data-selected={selected}
      transform={`translate(${placement.x},${placement.y})`}
      className="group cursor-pointer outline-none"
      onClick={() => onActivate(id)}
      onFocus={() => onFocusNode(id)}
      onBlur={onBlurNode}
      onKeyDown={(event) => onKeyDown(event, id)}
      onPointerEnter={(event) => hover(event, id)}
      onPointerLeave={(event) => hover(event, null)}
      onMouseDown={emblem ? (event) => event.preventDefault() : undefined}
    >
      {!emblem && <rect {...hit} fill="transparent" />}
      {/* The drawn node; it magnifies near a hovering pointer (`useProximityMagnify`), about its
          own centre, except as the emblem. */}
      <g data-magnify={emblem ? undefined : id}>
        {kind !== "skill" && <circle r={radius * 1.6} fill={`url(#${glowId})`} />}
        {/* The drawing proper, without the see-through glow, which would show twice. */}
        <g id={emblem ? undefined : drawingId}>
          <circle
            r={outer + HALO_GAP}
            fill="none"
            strokeWidth={1.2}
            strokeDasharray="2 5"
            data-testid="node-halo"
            className={cx("stroke-neon", selected ? "opacity-100" : "opacity-0")}
          />
          <circle
            r={outer + 5}
            fill="none"
            strokeWidth={2}
            data-testid="node-focus-ring"
            className="stroke-foreground opacity-0 group-focus-visible:opacity-100"
          />
          {kind === "hub" ? (
            // A branch hub is a hexagonal crest inside a double rune ring, so it reads as a
            // category rather than a skill.
            <>
              <path
                d={hexagonPath(radius + hubCrest)}
                fill="none"
                strokeWidth={1}
                strokeDasharray="3 4"
                data-testid="hub-rune-ring"
                className="stroke-neon/50"
              />
              <path
                d={hexagonPath(radius + hubCrest / 2)}
                fill="none"
                strokeWidth={1.2}
                data-testid="hub-rune-ring"
                className="stroke-neon/70"
              />
              <path
                d={hexagonPath(radius)}
                strokeWidth={selected ? 2.4 : DISC_STROKE[kind]}
                strokeLinejoin="round"
                data-testid="node-disc"
                className={cx(
                  "motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out",
                  discClasses(kind, onPath, selected),
                )}
              />
            </>
          ) : (
            <circle
              r={radius}
              strokeWidth={selected ? 2.4 : DISC_STROKE[kind]}
              data-testid="node-disc"
              className={cx(
                "motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out",
                discClasses(kind, onPath, selected),
              )}
            />
          )}
          {kind === "skill" && rank && (
            <SkillRankRing rank={rank} radius={outer} unlockDelayMs={unlockDelayMs} />
          )}
          {kind === "start" ? (
            <SkillMapLogo x={-radius} y={-radius} width={radius * 2} height={radius * 2} />
          ) : (
            <SkillIcon
              name={iconName}
              x={-icon[kind] / 2}
              y={-icon[kind] / 2}
              width={icon[kind]}
              height={icon[kind]}
              className={cx(onPath || selected ? "text-foreground" : "text-glow")}
            />
          )}
          {hiddenCount !== null && <CountBadge count={hiddenCount} />}
        </g>
      </g>
    </g>
  );
}

/** A collapsed hub's badge: "+13" on a solid pill at the crest's top right corner. */
function CountBadge({ count }: { count: number }) {
  const text = `+${count}`;
  const width = 16 + text.length * 8.5;
  return (
    <g
      data-testid="hub-count"
      transform={`translate(${BADGE.x},${BADGE.y})`}
      className="motion-safe:transition-opacity motion-safe:duration-300 starting:opacity-0"
    >
      <rect
        x={-width / 2}
        y={-BADGE.height / 2}
        width={width}
        height={BADGE.height}
        rx={BADGE.height / 2}
        strokeWidth={3}
        className="fill-neon stroke-background"
      />
      <text y={5} fontSize={14} textAnchor="middle" className="fill-background font-mono font-bold">
        {text}
      </text>
    </g>
  );
}
