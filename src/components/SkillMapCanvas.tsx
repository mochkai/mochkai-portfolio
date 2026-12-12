import { useMemo, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import type { MapViewport } from "@/lib/hooks/use-map-viewport";
import { foldedEdgeStyle, foldedNodeStyle, skillFolds } from "@/lib/skill-fold";
import {
  START_ID,
  hubNodeLabel,
  isLinkOnPath,
  nodeLabelText,
  skillNodeLabel,
  startNodeLabel,
  type SkillMap,
  type SkillMapLayout,
  type SkillMapLink,
  type SkillMapSkill,
} from "@/lib/skill-tree";
import { SkillMapLabel } from "./SkillMapLabel";
import { SkillMapNode } from "./SkillMapNode";

/** Props for {@link SkillMapCanvas}. */
export interface SkillMapCanvasProps {
  map: SkillMap;
  layout: SkillMapLayout;
  /** Pan and zoom state and handlers, from `useMapViewport`. */
  viewport: MapViewport;
  /** The floating toolbars, drawn over the map's faded top and bottom edges. */
  controls: ReactNode;
  /** The open skill card, if any, drawn above the map (and below the open node's emblem). */
  overlay: ReactNode;
  /** Node ids on the lit path (empty when nothing is traced). */
  path: ReadonlySet<string>;
  /** The node traced right now (hovered or selected); keys the lit overlay so it re-charges. */
  tracedId: string | null;
  selectedId: string | null;
  /** Ids of the branches folded into their hubs. */
  collapsed: ReadonlySet<string>;
  /** The map's one Tab stop. */
  tabbableId: string;
  /** Prefix for element ids (from `useId`). */
  idPrefix: string;
  /** Id of the skill card, which the open node controls. */
  dialogId: string;
  onActivate: (id: string) => void;
  onFocusNode: (id: string) => void;
  /** Focus left a node. */
  onBlurNode: () => void;
  onHover: (id: string | null) => void;
  onNodeKeyDown: (event: KeyboardEvent<SVGGElement>, id: string) => void;
  registerNode: (id: string, element: SVGGElement | null) => void;
}

/** Delay between consecutive skills in the rank ring unlock stagger. */
export const SKILL_STAGGER_MS = 35;

/**
 * The map area: a fixed-height band (about 70 % of the small viewport height on phones, capped
 * on desktop) with no window around it: no border, panel or rounded box. The map draws
 * straight onto the page background and the page bleeds it to the full viewport width.
 *
 * - Its top and bottom edges fade the map into the page (a `mask-image` gradient, 4.5 rem) under a
 *   thin glowing rune line that dims towards the sides; the band clips its content, so no node
 *   or line ever runs over the content above or below.
 * - The toolbars float in those faded edges, and the skill card pops up above the map.
 * - The SVG is complete on the server, with a `viewBox` that fits the whole map; panning and
 *   zooming only change that `viewBox`. The pan surface has `touch-action: none`, so a finger on
 *   the map pans it while a finger anywhere else still scrolls the page.
 *
 * Layers, bottom to top: connectors, the lit path (a neon copy plus a flowing dash under
 * `motion-safe:`), the start node and one group per branch (hub, then skills), then every
 * label, so no disc ever covers a name (the open node's label is hidden: its card names it).
 * Above the map sits the open skill card (z-20), then the open node itself (z-30), then the
 * toolbars (z-40), so neither the card nor the emblem ever covers a control. While its card is
 * open, the node moves out of the map SVG into that emblem layer (a second SVG with the same
 * `viewBox`, so it stays exactly in place), so the card never hides it.
 *
 * A collapsed branch stays in the DOM, folded into its hub and hidden (`skillFolds`, with the
 * `skill-fold` transition under `motion-safe:`), so nothing else on the map moves.
 */
export function SkillMapCanvas({
  map,
  layout,
  viewport,
  controls,
  overlay,
  path,
  tracedId,
  selectedId,
  collapsed,
  tabbableId,
  idPrefix,
  dialogId,
  onActivate,
  onFocusNode,
  onBlurNode,
  onHover,
  onNodeKeyDown,
  registerNode,
}: SkillMapCanvasProps) {
  const { attachSurface, attachFrame, surfaceProps, dragging, viewBox } = viewport;
  const glowId = `${idPrefix}-glow`;
  const { positions } = layout;
  const litEdges = layout.edges.filter((edge) => isLinkOnPath(edge, path));
  const skillIndex = new Map(map.skills.map((skill, index) => [skill.id, index]));
  const lit = (id: string) => path.has(id) || selectedId === id;
  const skillsById = new Map(map.skills.map((skill) => [skill.id, skill]));
  const hubsById = new Map(map.branches.map((branch) => [branch.nodeId, branch]));
  /** Whether a node is drawn in the map SVG (the open node is drawn in the emblem layer). */
  const inMap = (id: string) => id !== selectedId;
  const folds = useMemo(() => skillFolds(map), [map]);
  /** Whether a skill is folded into its branch's hub. */
  const isFolded = (skill: SkillMapSkill) => collapsed.has(skill.branchId);
  /** The fold props of a skill's node or name. */
  const foldProps = (skill: SkillMapSkill) => {
    const fold = folds.get(skill.id)!;
    const folded = isFolded(skill);
    return {
      className: "skill-fold",
      "data-folded": folded,
      "aria-hidden": folded || undefined,
      style: foldedNodeStyle(positions[skill.id], positions[fold.into], fold, folded),
    };
  };
  /** The fold props of a connector; the ones to the hubs never fold. */
  const edgeFoldProps = (edge: SkillMapLink) => {
    const skill = skillsById.get(edge.to);
    if (!skill) return {};
    const folded = isFolded(skill);
    return {
      className: "skill-fold",
      "data-folded": folded,
      style: foldedEdgeStyle(positions[edge.from], folds.get(skill.id)!, folded),
    };
  };
  /** Props every node shares. */
  const common = (id: string) => ({
    id,
    placement: positions[id],
    onPath: path.has(id),
    selected: selectedId === id,
    tabbable: tabbableId === id,
    dialogId,
    glowId,
    drawingId: `${idPrefix}-node-${id}`,
    onActivate,
    onFocusNode,
    onBlurNode,
    onHover,
    onKeyDown: onNodeKeyDown,
    registerNode,
  });

  /**
   * One node of any kind, by id.
   *
   * @param id - The start id, a hub id or a skill id.
   * @param emblem - Drawn as the open card's emblem (see `SkillMapNode`).
   * @returns The node, or `null` for an unknown id.
   */
  const renderNode = (id: string, emblem = false) => {
    if (id === START_ID) {
      return (
        <SkillMapNode
          key={id}
          {...common(id)}
          emblem={emblem}
          kind="start"
          accessibleName={startNodeLabel(map.branches.length)}
          labelText={nodeLabelText("start", "")}
          iconName={null}
          unlockDelayMs={0}
        />
      );
    }
    const hub = hubsById.get(id);
    if (hub) {
      return (
        <SkillMapNode
          key={id}
          {...common(id)}
          emblem={emblem}
          kind="hub"
          accessibleName={hubNodeLabel(hub)}
          labelText={hub.name}
          iconName={hub.iconName}
          hiddenCount={collapsed.has(hub.id) ? hub.skillIds.length : null}
          unlockDelayMs={0}
        />
      );
    }
    const skill = skillsById.get(id);
    if (!skill) return null;
    return (
      <SkillMapNode
        key={id}
        {...common(id)}
        emblem={emblem}
        kind="skill"
        accessibleName={skillNodeLabel(skill)}
        labelText={skill.name}
        iconName={skill.iconName}
        rank={skill.rank}
        unlockDelayMs={emblem ? 0 : (skillIndex.get(id) ?? 0) * SKILL_STAGGER_MS}
      />
    );
  };

  return (
    <div
      ref={attachFrame}
      data-testid="skill-map-frame"
      className="relative h-[min(70svh,40rem)] min-h-80 overflow-hidden lg:h-[min(88svh,48rem)]"
    >
      {controls}
      <div
        ref={attachSurface}
        {...surfaceProps}
        data-testid="skill-map-surface"
        data-dragging={dragging}
        className={cx(
          "absolute inset-0 touch-none select-none",
          "bg-radial-[at_50%_50%] from-neon/8 to-transparent to-60%",
          // The edge fade: the map dissolves into the page over the top and bottom 4.5 rem, and
          // stays dim (35 %) across the toolbar bands, so a label passing under a control reads
          // as behind it.
          "[mask-image:linear-gradient(to_bottom,transparent,rgb(0_0_0/0.35)_3.5rem,black_4.5rem,black_calc(100%_-_4.5rem),rgb(0_0_0/0.35)_calc(100%_-_3.5rem),transparent)]",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <svg
          role="group"
          aria-label="Skill map"
          data-testid="skill-map"
          data-layout={layout.kind}
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          className="block size-full"
        >
          <defs>
            <radialGradient id={glowId}>
              <stop offset="0" style={{ stopColor: "var(--neon)", stopOpacity: 0.3 }} />
              <stop offset="1" style={{ stopColor: "var(--neon)", stopOpacity: 0 }} />
            </radialGradient>
          </defs>

          <g aria-hidden="true" fill="none" strokeWidth={2} className="stroke-neon/30">
            {layout.edges.map((edge) => (
              <path
                key={`${edge.from}>${edge.to}`}
                d={edge.d}
                vectorEffect="non-scaling-stroke"
                data-testid="skill-edge"
                data-from={edge.from}
                data-to={edge.to}
                data-lit={isLinkOnPath(edge, path)}
                {...edgeFoldProps(edge)}
              />
            ))}
          </g>

          {litEdges.length > 0 && (
            // The glow sits on a wrapper: the charge animation sets `filter` on the inner group,
            // which would otherwise replace the drop-shadow until the animation ends.
            <g aria-hidden="true" fill="none" className="drop-shadow-glow">
              <g
                key={tracedId ?? "none"}
                data-testid="skill-path"
                className="motion-safe:animate-path-charge"
              >
                {litEdges.map((edge) => (
                  <path
                    key={`${edge.from}>${edge.to}`}
                    d={edge.d}
                    strokeWidth={2.5}
                    vectorEffect="non-scaling-stroke"
                    className="stroke-neon"
                  />
                ))}
                {litEdges.map((edge) => (
                  <path
                    key={`flow-${edge.from}>${edge.to}`}
                    d={edge.d}
                    strokeWidth={2}
                    strokeDasharray="3 14"
                    vectorEffect="non-scaling-stroke"
                    data-testid="skill-flow"
                    className="stroke-foreground opacity-85 motion-safe:animate-skill-flow"
                  />
                ))}
              </g>
            </g>
          )}

          {inMap(START_ID) && renderNode(START_ID)}
          {map.branches.map((branch) => (
            <g
              key={branch.id}
              role="group"
              aria-label={`${branch.name} branch`}
              data-testid="skill-branch"
              data-branch-id={branch.id}
            >
              {renderNode(branch.nodeId)}
              {map.skills
                .filter((skill) => skill.branchId === branch.id && inMap(skill.id))
                .map((skill) => (
                  <g key={skill.id} {...foldProps(skill)}>
                    {renderNode(skill.id)}
                  </g>
                ))}
            </g>
          ))}

          {/* The node nearest to a hovering pointer, drawn again above its neighbours. */}
          <use data-magnify-top="" aria-hidden="true" className="pointer-events-none" />

          <g aria-hidden="true">
            {inMap(START_ID) && (
              <SkillMapLabel
                id={START_ID}
                kind="start"
                placement={positions[START_ID]}
                text={nodeLabelText("start", "")}
                lit
              />
            )}
            {map.branches.map((branch) => (
              <SkillMapLabel
                key={branch.id}
                id={branch.nodeId}
                kind="hub"
                placement={positions[branch.nodeId]}
                text={branch.name}
                lit
              />
            ))}
            {/* The open node's name is in its card, so its label hides while it is the emblem. */}
            {map.skills
              .filter((skill) => inMap(skill.id))
              .map((skill) => (
                <g key={skill.id} {...foldProps(skill)}>
                  <SkillMapLabel
                    id={skill.id}
                    kind="skill"
                    placement={positions[skill.id]}
                    text={skill.name}
                    lit={lit(skill.id)}
                  />
                </g>
              ))}
          </g>
        </svg>
      </div>
      {/* The edge dividers: thin glowing rune lines that fade out towards the sides. */}
      <div
        aria-hidden="true"
        data-testid="skill-map-edge"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-linear-to-r from-transparent via-neon/45 to-transparent shadow-glow-sm"
      />
      <div
        aria-hidden="true"
        data-testid="skill-map-edge"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-linear-to-r from-transparent via-neon/45 to-transparent shadow-glow-sm"
      />
      {overlay}
      {selectedId !== null && positions[selectedId] && (
        // The open node, above its card. Only the node takes pointer events, so the rest of the
        // card stays usable; a press on the node never starts a drag.
        <svg
          role="group"
          aria-label="Open skill"
          data-testid="skill-map-emblem"
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          className="pointer-events-none absolute inset-0 z-30 block size-full"
        >
          <g className="pointer-events-auto">{renderNode(selectedId, true)}</g>
        </svg>
      )}
    </div>
  );
}
