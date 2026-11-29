"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/Button";
import { useMapViewport } from "@/lib/hooks/use-map-viewport";
import { usePrefersReducedMotion } from "@/lib/hooks/use-prefers-reduced-motion";
import { useSkillMapLayout } from "@/lib/hooks/use-skill-map-layout";
import { cardAnchorY, readableScale } from "@/lib/map-view";
import { isEscapeClaimed } from "@/lib/toast-focus";
import { layoutStore } from "@/lib/skill-map-layout";
import {
  SKILL_MAP_METRICS,
  START_ID,
  focusOrder,
  pathToStart,
  rovingIndex,
  type SkillMapData,
} from "@/lib/skill-tree";
import { SkillDetails, type SkillMapSelection } from "./SkillDetails";
import { SkillMapCanvas } from "./SkillMapCanvas";
import { SkillMapLayoutToggle } from "./SkillMapLayoutToggle";
import { SkillMapZoomControls } from "./SkillMapZoomControls";

/** Props for {@link SkillTree}. */
export interface SkillTreeProps {
  /** The derived map and both layouts, from `buildSkillMap` on the server. */
  data: SkillMapData;
  /** Heading for the start node's card (the owner's name). */
  startTitle: string;
  /** Line under it (the character class). */
  startSubtitle: string;
}

/** The scale at which the smallest (skill) label is readable. */
const READABLE_SCALE = readableScale(SKILL_MAP_METRICS.fontSize.skill);

/** Room kept around a revealed node for its label, in map units. */
const REVEAL_RADIUS = 60;

/**
 * The faded edge bands at the frame's top and bottom where the toolbars float (a 44 px control
 * plus its 12 px inset, and a little air), in CSS px: the skill card stays out of them, and the
 * full view keeps the map out of them when there is room.
 */
const CARD_EDGE_RESERVE_PX = 64;

/**
 * The About page skill map: a game-like map of every skill that the visitor can pan and zoom,
 * in one of two layouts (Constellation, the default, or World tree; the choice is remembered
 * per visitor). It has no window: it spans the full width it is given, with its toolbars
 * floating in the faded top and bottom edges.
 *
 * - The whole map renders on the server (Constellation, fitted); pan, zoom and the stored
 *   layout are client enhancements applied after hydration, so the markup always matches.
 * - Hover previews a node's path back to the start node (so does keyboard focus); hover never
 *   opens anything.
 * - A click, tap, Enter or Space opens the node's skill card (a non-modal dialog): the map
 *   centres the node (instantly under reduced motion), higher when the card needs the room,
 *   and the card appears just below it, over the lower half of its icon. Focus moves into the
 *   card and returns to the node when the X button or Escape closes it; a click or tap outside
 *   the card closes it too (not the click that ends a map drag, the zoom and view buttons, or
 *   anything inside the command palette). Another node, or a chip
 *   in the card, swaps the card for that node's.
 * - While a card is open the map may pan past its edges, so any node can be centred, and the
 *   card follows its node when the map is dragged or zoomed. Closing eases the map back in.
 * - The nodes are one Tab stop (roving tabindex): arrow keys, Home and End move between them in
 *   reading order (start, then each hub and its skills), focus pans the node into view, and
 *   +, − and 0 zoom and reset while focus is in the map.
 * - Motion (the path power-up and flowing dash, ring unlock, card power-up, zoom and centring
 *   animations and the drag glide) runs only when the visitor allows motion.
 *
 * Ids come from `useId`, because Next keeps the previous page mounted during navigation.
 */
export function SkillTree({ data, startTitle, startSubtitle }: SkillTreeProps) {
  const uid = useId();
  const { map, layouts } = data;
  const layoutKind = useSkillMapLayout();
  const layout = layouts[layoutKind];
  const reducedMotion = usePrefersReducedMotion();
  // The node whose card is open, the focused node and the hovered one.
  const [openId, setOpenId] = useState<string | null>(null);
  // Bumped on every open, so pressing the open node again re-centres it.
  const [openCount, setOpenCount] = useState(0);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // The roving Tab stop: the last node focused or opened.
  const [rovingId, setRovingId] = useState<string>(START_ID);
  const nodeRefs = useRef(new Map<string, SVGGElement>());
  const cardRef = useRef<HTMLDivElement>(null);
  // The zoom, Full view and Centre group: pressing them keeps the card open.
  const viewGroupRef = useRef<HTMLDivElement>(null);
  const viewport = useMapViewport({
    bounds: layout.bounds,
    start: layout.positions[START_ID],
    readable: READABLE_SCALE,
    viewKey: layoutKind,
    reducedMotion,
    edgeInset: CARD_EDGE_RESERVE_PX,
    loose: openId !== null,
  });

  const dialogId = `${uid}-card`;
  const tracedId = hoveredId ?? openId ?? focusedId;
  const path = useMemo(() => pathToStart(map, tracedId), [map, tracedId]);
  const order = useMemo(() => focusOrder(map), [map]);
  const selection = useMemo(() => selectionFor(data, openId), [data, openId]);
  const anchor = openId === null ? null : viewport.toFrame(layout.positions[openId]);
  const frameHeight = viewport.frameSize?.height ?? 0;

  /** Opens a node's card (or re-centres it when it is already open). */
  const openCard = (id: string) => {
    setOpenId(id);
    setOpenCount((count) => count + 1);
    setRovingId(id);
  };

  /**
   * Closes the card.
   *
   * @param restoreFocus - Move focus back to the node (the X button, Escape, or an outside
   *   click that left focus nowhere useful).
   */
  const closeCard = (restoreFocus: boolean) => {
    const id = openId;
    setOpenId(null);
    if (restoreFocus && id !== null) nodeRefs.current.get(id)?.focus({ preventScroll: true });
  };

  /** Centres the open node, high enough for its card to fit below it. */
  const centreCard = useEffectEvent(() => {
    const card = cardRef.current;
    const placement = openId === null ? undefined : layout.positions[openId];
    if (!card || !placement || viewport.frameSize === null) return;
    viewport.centreOn(
      placement,
      cardAnchorY(viewport.frameSize.height, card.offsetHeight, CARD_EDGE_RESERVE_PX),
    );
  });

  /** Moves focus into a newly opened card. */
  const focusCard = useEffectEvent(() => cardRef.current?.focus({ preventScroll: true }));

  // A newly opened (or swapped, or pressed again) card: centre its node and move focus into it.
  // A layout effect, so the card's height is measured before the browser paints it.
  useLayoutEffect(() => {
    if (openId === null) return;
    centreCard();
    focusCard();
  }, [openId, openCount]);

  /**
   * A click or tap anywhere else closes the card. Left alone: clicks on the card itself, on a
   * node (whose own click opens its card), on the zoom and view buttons (zooming keeps the card
   * on its node, as the wheel and a pinch do), and anything while a modal dialog such as the
   * command palette is open or inside another `<dialog>`. The click that ends a map drag never
   * reaches here: the pan surface stops it in the capture phase.
   */
  const onDocumentClick = useEffectEvent((event: MouseEvent) => {
    const card = cardRef.current;
    if (modalDialogOpen()) return;
    // The path as it was at dispatch, matched by id: a chip may have swapped the card already.
    const path = event.composedPath();
    if (path.some((target) => target instanceof Element && target.id === dialogId)) return;
    if (path.some((target) => target instanceof HTMLDialogElement)) return;
    if (viewGroupRef.current && path.includes(viewGroupRef.current)) return;
    const onNode = path.some(
      (target) =>
        target instanceof Element &&
        target.hasAttribute("data-node-id") &&
        [...nodeRefs.current.values()].includes(target as SVGGElement),
    );
    if (onNode) return;
    const active = document.activeElement;
    // Focus left in the closing card (or nowhere) goes back to the node; elsewhere it stays.
    closeCard(active === null || active === document.body || (card?.contains(active) ?? false));
  });

  /**
   * Escape closes the card from anywhere, unless a modal dialog (the command palette) or another
   * handler claims it. Listening in the capture phase and claiming the press means one Escape
   * closes only the card, never a toast as well.
   */
  const onDocumentKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape" || isEscapeClaimed(event)) return;
    event.preventDefault();
    closeCard(true);
  });

  const cardOpen = openId !== null;
  useEffect(() => {
    if (!cardOpen) return;
    const onClick = (event: MouseEvent) => onDocumentClick(event);
    const onKeyDown = (event: globalThis.KeyboardEvent) => onDocumentKeyDown(event);
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [cardOpen]);

  /** A node received focus: it becomes the Tab stop, lights its path and pans into view. */
  const onFocusNode = (id: string) => {
    setFocusedId(id);
    setRovingId(id);
    const placement = layout.positions[id];
    if (placement) viewport.reveal(placement, REVEAL_RADIUS);
  };

  /** Enter and Space open the card; arrows, Home and End move focus through the nodes. */
  const onNodeKeyDown = (event: KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openCard(id);
      return;
    }
    const next = rovingIndex(event.key, order.indexOf(id), order.length);
    if (next === null) return;
    event.preventDefault();
    nodeRefs.current.get(order[next])?.focus({ preventScroll: true });
  };

  /** Keeps a node's element for roving focus. */
  const registerNode = (id: string, element: SVGGElement | null) => {
    if (element) nodeRefs.current.set(id, element);
    else nodeRefs.current.delete(id);
  };

  const controls = (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10">
        <div className="mx-auto flex max-w-5xl px-4 pt-3 sm:px-6">
          <div className="pointer-events-auto">
            <SkillMapLayoutToggle layout={layoutKind} onChange={layoutStore.set} />
          </div>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10">
        <div className="mx-auto flex max-w-5xl justify-end px-4 pb-3 sm:px-6">
          <div
            ref={viewGroupRef}
            role="group"
            aria-label="Map view"
            className="pointer-events-auto flex gap-2"
          >
            <SkillMapZoomControls onZoomIn={viewport.zoomIn} onZoomOut={viewport.zoomOut} />
            <Button
              variant="secondary"
              size="sm"
              onClick={viewport.fullView}
              className="bg-background/85 backdrop-blur-sm"
            >
              Full view
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={viewport.centre}
              className="bg-background/85 backdrop-blur-sm"
            >
              Centre
            </Button>
          </div>
        </div>
      </div>
    </>
  );

  const overlay =
    selection !== null && openId !== null ? (
      <SkillDetails
        key={openId}
        ref={cardRef}
        id={dialogId}
        selection={selection}
        startTitle={startTitle}
        startSubtitle={startSubtitle}
        onNavigate={openCard}
        onClose={() => closeCard(true)}
        position={anchor}
        maxHeight={Math.max(160, frameHeight - CARD_EDGE_RESERVE_PX * 2)}
      />
    ) : null;

  return (
    <div data-testid="skill-tree" className="flex flex-col gap-3">
      <SkillMapCanvas
        map={map}
        layout={layout}
        viewport={viewport}
        controls={controls}
        overlay={overlay}
        path={path}
        tracedId={tracedId}
        selectedId={openId}
        tabbableId={rovingId}
        idPrefix={uid}
        dialogId={dialogId}
        onActivate={openCard}
        onFocusNode={onFocusNode}
        onBlurNode={() => setFocusedId(null)}
        onHover={setHoveredId}
        onNodeKeyDown={onNodeKeyDown}
        registerNode={registerNode}
      />
      <p className="mx-auto w-full max-w-5xl px-4 font-mono text-xs text-muted sm:px-6">
        <span className="pointer-coarse:hidden">
          Click a skill for details. Drag to pan, Ctrl or ⌘ + scroll to zoom, double-click empty
          space to recentre.
        </span>
        <span className="hidden pointer-coarse:inline">
          Tap a skill for details. Drag to pan, pinch to zoom, double-tap empty space to recentre.
        </span>
      </p>
    </div>
  );
}

/**
 * Whether a modal `<dialog>` (such as the command palette) is showing.
 *
 * @returns `true` while one is open; `false` where `:modal` is unsupported.
 */
function modalDialogOpen(): boolean {
  try {
    return document.querySelector("dialog:modal") !== null;
  } catch {
    return false;
  }
}

/**
 * What the skill card shows for a node id.
 *
 * @param data - The derived map.
 * @param id - The open node id, or `null`.
 * @returns The selection, or `null` for nothing (or an unknown id).
 */
function selectionFor({ map }: SkillMapData, id: string | null): SkillMapSelection | null {
  if (id === null) return null;
  if (id === START_ID) return { kind: "start", branches: map.branches };
  const byId = new Map(map.skills.map((skill) => [skill.id, skill]));
  const hub = map.branches.find((branch) => branch.nodeId === id);
  if (hub) {
    return {
      kind: "hub",
      branch: hub,
      skills: hub.skillIds.flatMap((skillId) => byId.get(skillId) ?? []),
    };
  }
  const skill = byId.get(id);
  const branch = skill && map.branches.find((item) => item.id === skill.branchId);
  if (!skill || !branch) return null;
  return {
    kind: "skill",
    skill,
    branch,
    unlocks: skill.unlocks.flatMap((unlockId) => byId.get(unlockId) ?? []),
  };
}
