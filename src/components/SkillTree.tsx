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
import { useMapViewport } from "@/lib/hooks/use-map-viewport";
import { useMediaQuery } from "@/lib/hooks/use-media-query";
import { useProximityMagnify } from "@/lib/hooks/use-proximity-magnify";
import { usePrefersReducedMotion } from "@/lib/hooks/use-prefers-reduced-motion";
import { useSkillMapLayout } from "@/lib/hooks/use-skill-map-layout";
import { SITE_HEADER_ATTRIBUTE } from "@/lib/chat/dock-layout";
import { DEFAULT_SCALE, cardAnchorY, readableScale, revealScrollDelta } from "@/lib/map-view";
import { isEscapeClaimed } from "@/lib/toast-focus";
import { readSkillParam } from "@/lib/skill-links";
import { layoutStore } from "@/lib/skill-map-layout";
import {
  SKILL_MAP_METRICS,
  START_ID,
  TREE_CARD_OVERHANG,
  focusOrder,
  haloRadius,
  labelBox,
  nodeLabelText,
  pathToStart,
  reachFromStart,
  rovingIndex,
  withoutBranches,
  treeFocusTarget,
  type SkillMapData,
  type SkillMapLayout,
} from "@/lib/skill-tree";
import { SkillDetails, type SkillMapSelection } from "./SkillDetails";
import { SkillMapCanvas } from "./SkillMapCanvas";
import { SkillMapFoldAllToggle } from "./SkillMapFoldAllToggle";
import { SkillMapLayoutToggle } from "./SkillMapLayoutToggle";
import { SkillMapViewIcon } from "./SkillMapViewIcon";
import { MAP_SQUARE_BUTTON, SkillMapZoomControls } from "./SkillMapZoomControls";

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

/** Room (px) kept between an opened card and the sticky header or the bottom of the screen. */
const PAGE_REVEAL_MARGIN_PX = 16;

/** Space between the top toolbar band and the World tree's start node (its label), in px. */
const TREE_START_GAP_PX = 12;

/**
 * Narrowest frame, in CSS px, where a World tree card hangs to the left of its node. Below this
 * (phones) the 20 rem card would leave the frame, so it is centred under the node.
 */
const SIDE_CARD_MIN_FRAME_PX = 656;

/**
 * The About page skill map: a game-like map of every skill that the visitor can pan and zoom,
 * in one of two layouts (Constellation, the default, or World tree; the choice is remembered
 * per visitor). It has no window: it spans the full width it is given, with its toolbars
 * floating in the faded top and bottom edges.
 *
 * - The whole map renders on the server (Constellation, fitted); pan, zoom and the stored
 *   layout are client enhancements applied after hydration, so the markup always matches.
 *   The live map opens on the start node at the default scale (`DEFAULT_SCALE`, the same
 *   whatever the number of skills): centred in the Constellation (zoomed out on a phone, enough
 *   to show the hubs and the skills on them; `startScale`), near the top and horizontally
 *   centred in the World tree (which starts there); Centre and a double tap return there and
 *   Full view fits every node.
 * - Hover previews a node's path back to the start node (so does keyboard focus); hover never
 *   opens anything.
 * - A click, tap, Enter or Space on a branch's hub folds the whole branch into it, or unfolds it
 *   (`skillFolds`). Nothing else moves, both layouts share the state, and all branches start
 *   expanded. The Collapse all button does it for every branch at once.
 *   Anything that leads to a hidden skill (`?skill=`) expands its branch first.
 * - On any other node it opens the node's skill card (a non-modal dialog): the map
 *   eases to the default scale (instantly under reduced motion) so the node, drawn above the
 *   card as its emblem, and the card hanging from its centre are centred together between the
 *   toolbar bands. In the World tree, whose children are to the right of their parent, the card
 *   hangs to the left of the node where the frame is wide enough, so it leaves them visible.
 *   Focus moves into the card and returns to the node when the X button or
 *   Escape closes it; a click or tap outside the card closes it too (not anything inside the
 *   command palette). Another node, or a chip in the card, swaps the card for that node's.
 * - Panning is never constrained: the whole map may be dragged out of view, and Centre brings
 *   the start node back. Nothing eases or snaps back after a drag or when a card closes.
 * - Any pan or zoom while a card is open (a drag past the threshold, a pinch, Ctrl or Cmd +
 *   wheel, the zoom buttons and keys, Full view, Centre, a double tap) closes the card and goes
 *   ahead in the same gesture, from the view on screen; focus is left where it is.
 * - With a hovering mouse or pen, nodes near the pointer magnify (dock-style, off under
 *   reduced motion, while dragging and for the open node).
 * - The nodes are one Tab stop (roving tabindex): arrow keys, Home and End move between them, in
 *   reading order in the Constellation (start, then each hub and its skills; `rovingIndex`) and
 *   following the picture in the World tree (down the trunk, right to a skill's children, left
 *   to its parent; `treeFocusTarget`), focus pans the node into view, and
 *   +, − and 0 zoom and reset while focus is in the map.
 * - Motion (the path power-up and flowing dash, ring unlock, card power-up, zoom and centring
 *   animations, the drag glide and the proximity magnification) runs only when the visitor
 *   allows motion.
 *
 * - A `?skill=<id>` search param (`skillMapHref`, used by the Experience page's skill tags) opens
 *   that skill's card once the map is measured, centred like a click, with focus in the card.
 *   It is read from `location` in an effect, so the server render and the static page are
 *   unaffected; an unknown id is ignored.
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
  // Branches folded into their hubs, in both layouts; all expanded on load.
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  // The roving Tab stop: the last node focused or opened.
  const [rovingId, setRovingId] = useState<string>(START_ID);
  const nodeRefs = useRef(new Map<string, SVGGElement>());
  const cardRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // The node to focus once a closed card's node is back in the map (it moves out of the emblem
  // layer, which mounts it afresh).
  const focusAfterClose = useRef<string | null>(null);
  // Set while a quiet close restores focus: that one focus must not pan the map.
  const skipReveal = useRef(false);
  // The zoom, Full view and Centre group: a press there is never an outside click (Centre
  // closes the card itself).
  const viewGroupRef = useRef<HTMLDivElement>(null);
  // The Collapse all button, which closes the card itself too.
  const foldAllRef = useRef<HTMLButtonElement>(null);
  const startReach = useMemo(
    () =>
      layoutKind === "tree"
        ? null
        : { near: reachFromStart(map, layout, 0), far: reachFromStart(map, layout, 1) },
    [map, layout, layoutKind],
  );
  const viewport = useMapViewport({
    bounds: layout.bounds,
    start: layout.positions[START_ID],
    readable: READABLE_SCALE,
    viewKey: layoutKind,
    reducedMotion,
    edgeInset: CARD_EDGE_RESERVE_PX,
    // The World tree starts at the top: its start view pins the start node there.
    startPin: layoutKind === "tree" ? treeStartPin(layout) : null,
    // On a phone the Constellation opens zoomed out, to show the hubs and the skills on them.
    startReach,
    // Any pan or zoom closes an open card, and the pan or zoom goes ahead in the same gesture.
    // Focus that was inside the closing card goes back to its node, without the reveal pan that
    // would fight the gesture; focus anywhere else (a pressed toolbar button) stays put.
    onInteract: () => {
      if (openId === null) return;
      const active = document.activeElement;
      const inCard = active !== null && (cardRef.current?.contains(active) ?? false);
      closeCard(inCard, inCard);
    },
  });
  /** The branch a hub or skill belongs to (none for the start node). */
  const branchOf = (id: string) =>
    map.branches.find((branch) => branch.nodeId === id || branch.skillIds.includes(id));
  // Dock-style magnification near a hovering mouse or pen; never under reduced motion, on a
  // hover-less (touch) device or while dragging.
  const canHover = useMediaQuery("(hover: hover)");
  useProximityMagnify(viewport.frameElement, {
    enabled: canHover && !reducedMotion && !viewport.dragging,
    instant: reducedMotion,
    locate: (id) => {
      const placement = layout.positions[id];
      const frame = placement && viewport.toFrame(placement);
      if (!frame || viewport.scale === null || id === openId) return null;
      const branch = branchOf(id);
      const isSkill = branch !== undefined && branch.nodeId !== id;
      if (isSkill && collapsed.has(branch.id)) return null;
      const kind = isSkill ? "skill" : branch ? "hub" : "start";
      return { kind, frame, map: placement, scale: viewport.scale };
    },
    revision: [layoutKind, viewport.viewBox, openId, ...collapsed].join(" "),
  });

  const dialogId = `${uid}-card`;
  const tracedId = hoveredId ?? openId ?? focusedId;
  const path = useMemo(() => pathToStart(map, tracedId), [map, tracedId]);
  const allCollapsed = map.branches.every((branch) => collapsed.has(branch.id));
  // What focus can move through: everything but the skills of collapsed branches.
  const visibleMap = useMemo(() => withoutBranches(map, collapsed), [map, collapsed]);
  const order = useMemo(() => focusOrder(visibleMap), [visibleMap]);
  const selection = useMemo(() => selectionFor(data, openId), [data, openId]);
  const anchor = openId === null ? null : viewport.toFrame(layout.positions[openId]);
  const frameHeight = viewport.frameSize?.height ?? 0;
  // In the World tree the card hangs to the left, off the node's children, where it fits.
  const sideCard =
    layoutKind === "tree" && (viewport.frameSize?.width ?? 0) >= SIDE_CARD_MIN_FRAME_PX;
  // How far the open node (the card's emblem) reaches below and above its centre, in CSS px,
  // at the default scale every card opens at.
  const emblemReach = selection === null ? 0 : haloRadius(selection.kind) * DEFAULT_SCALE;

  /** Folds a branch into its hub, or unfolds it. */
  const setBranchCollapsed = (branchId: string, fold: boolean) => {
    if (collapsed.has(branchId) === fold) return;
    const next = new Set(collapsed);
    if (fold) next.add(branchId);
    else next.delete(branchId);
    setCollapsed(next);
  };

  /**
   * Moves focus to a hub or the start node without panning the map, closing any open card. A
   * card's closing moves focus once its node is back in the map (`restoreNodeFocus`).
   */
  const focusQuietly = (id: string) => {
    if (openId !== null) {
      setOpenId(null);
      setFocusedId(null);
      focusAfterClose.current = id;
      skipReveal.current = true;
      return;
    }
    const node = nodeRefs.current.get(id);
    if (!node || document.activeElement === node) return;
    skipReveal.current = true;
    node.focus({ preventScroll: true });
  };

  /**
   * A press on a hub: folds its branch, or unfolds it. The map stays where it is, and the hub
   * becomes the Tab stop. An open card closes, and focus left in it or on a skill about to hide
   * goes to the hub; any other focus stays. (A mouse press or a tap does not focus the hub: the
   * pan surface prevents that for every node, see `onMouseDown` in `useMapViewport`.)
   */
  const toggleBranch = (hubId: string) => {
    const branch = branchOf(hubId);
    if (!branch) return;
    setBranchCollapsed(branch.id, !collapsed.has(branch.id));
    setHoveredId((id) => (id !== null && branch.skillIds.includes(id) ? null : id));
    setRovingId(hubId);
    const active = document.activeElement;
    const hiding = branch.skillIds.some((id) => nodeRefs.current.get(id) === active);
    if (hiding || openId !== null) focusQuietly(hubId);
  };

  /**
   * The Collapse all button: folds every branch, or unfolds them all once every one is folded.
   * The map stays where it is and an open card closes, as for a single hub. Focus stays on the
   * button; where a press does not focus it (Safari), focus left in the card or on a skill about
   * to hide goes to that skill's hub (or the card's node), and so does the Tab stop.
   */
  const toggleAllBranches = () => {
    const fold = !allCollapsed;
    setCollapsed(new Set(fold ? map.branches.map(({ id }) => id) : []));
    /** Where focus on a node goes: its hub if the node is about to hide. */
    const visible = (id: string) => (fold ? (branchOf(id)?.nodeId ?? id) : id);
    setHoveredId((id) => (id === null || visible(id) === id ? id : null));
    setRovingId(visible(rovingId));
    const active = document.activeElement;
    if (openId !== null) {
      const onButton = active !== null && active === foldAllRef.current;
      if (onButton) closeCard(false);
      else focusQuietly(visible(openId));
      return;
    }
    const focused = order.find((id) => nodeRefs.current.get(id) === active);
    if (focused !== undefined && visible(focused) !== focused) focusQuietly(visible(focused));
  };

  /** Goes to a hub (a branch chip in the start node's card): centred, with its branch expanded. */
  const showHub = (hubId: string) => {
    const branch = branchOf(hubId);
    if (!branch) return;
    setBranchCollapsed(branch.id, false);
    focusQuietly(hubId);
    viewport.centreOn(layout.positions[hubId], frameHeight / 2, DEFAULT_SCALE);
  };

  /** Whether a node is a branch's hub. */
  const isHub = (id: string) => branchOf(id)?.nodeId === id;
  /** A click, tap, Enter or Space on a node: a hub folds or unfolds, any other opens its card. */
  const activate = (id: string) => (isHub(id) ? toggleBranch(id) : openCard(id));
  /** A chip in the card: a branch goes to its hub, a skill opens its card. */
  const navigate = (id: string) => (isHub(id) ? showHub(id) : openCard(id));

  /**
   * Opens a node's card (or re-centres it when it is already open). The node moves into the
   * emblem layer (it is mounted afresh, so it never fires a blur) and focus moves into the card,
   * so no node keeps the focused state that would keep its path lit.
   */
  const openCard = (id: string) => {
    const branch = branchOf(id);
    if (branch) setBranchCollapsed(branch.id, false);
    setOpenId(id);
    setFocusedId(null);
    setOpenCount((count) => count + 1);
    setRovingId(id);
  };

  /**
   * Closes the card.
   *
   * @param restoreFocus - Move focus back to the node (the X button, Escape, an outside click
   *   that left focus nowhere useful, or a pan or zoom while focus was in the card).
   * @param quiet - Restore focus without panning the node into view (a pan or zoom is moving
   *   the map right now).
   */
  const closeCard = (restoreFocus: boolean, quiet = false) => {
    const id = openId;
    setOpenId(null);
    // The node moves back into the map without a blur; focusing it again (below) re-marks it.
    setFocusedId(null);
    focusAfterClose.current = restoreFocus ? id : null;
    skipReveal.current = restoreFocus && quiet;
  };

  /** Focuses the node whose card just closed, now back in the map. */
  const restoreNodeFocus = useEffectEvent(() => {
    const id = focusAfterClose.current;
    focusAfterClose.current = null;
    if (id !== null) nodeRefs.current.get(id)?.focus({ preventScroll: true });
    // Only that one focus is quiet.
    skipReveal.current = false;
  });

  /**
   * Brings the open node to the default scale, horizontally centred, with the emblem and card
   * together centred between the toolbar bands (`cardAnchorY`).
   */
  const centreCard = useEffectEvent((): number | undefined => {
    const card = cardRef.current;
    const placement = openId === null ? undefined : layout.positions[openId];
    if (!card || !placement || viewport.frameSize === null) return undefined;
    const anchorY = cardAnchorY(
      viewport.frameSize.height,
      card.offsetHeight,
      CARD_EDGE_RESERVE_PX,
      emblemReach,
    );
    viewport.centreOn(placement, anchorY, DEFAULT_SCALE);
    return anchorY;
  });

  /**
   * Scrolls the page, only when needed, so the opened block (the emblem down to the card's
   * bottom, where `centreCard` is moving it, `anchorY` px below the frame's top) is on screen,
   * clear of the sticky header (#67). A click on a node near the bottom of the screen would
   * otherwise move its card below the fold. Smooth, or instant under reduced motion.
   */
  const revealCardOnPage = useEffectEvent((anchorY: number) => {
    // The frame is the canvas's root element.
    const frame = rootRef.current?.firstElementChild;
    const card = cardRef.current;
    if (!frame || !card) return;
    const rect = frame.getBoundingClientRect();
    // Hidden (the page is kept mounted after client navigation): nothing to show.
    if (rect.height === 0) return;
    const header = document.querySelector(`[${SITE_HEADER_ATTRIBUTE}]`);
    const headerBottom = Math.max(0, header?.getBoundingClientRect().bottom ?? 0);
    const delta = revealScrollDelta(
      rect.top + anchorY - emblemReach,
      rect.top + anchorY + card.offsetHeight,
      headerBottom + PAGE_REVEAL_MARGIN_PX,
      window.innerHeight - PAGE_REVEAL_MARGIN_PX,
    );
    if (delta !== 0) {
      window.scrollBy({ top: delta, behavior: reducedMotion ? "instant" : "smooth" });
    }
  });

  /** Moves focus into a newly opened card. */
  const focusCard = useEffectEvent(() => cardRef.current?.focus({ preventScroll: true }));

  // A newly opened (or swapped, or pressed again) card: centre its node, move focus into it and
  // scroll the page if the card would be off screen.
  // A layout effect, so the card's height is measured before the browser paints it.
  useLayoutEffect(() => {
    if (openId === null) {
      restoreNodeFocus();
      return;
    }
    const anchorY = centreCard();
    focusCard();
    if (anchorY !== undefined) revealCardOnPage(anchorY);
  }, [openId, openCount]);

  /**
   * A click or tap anywhere else closes the card. Left alone: clicks on the card itself, on a
   * node (whose own click opens its card), on the zoom and view buttons and Collapse all (they
   * close the card themselves, keeping focus on the button), and anything while a modal
   * dialog such as the command palette is open or inside another `<dialog>`. The click that
   * ends a map drag never reaches here: the pan surface stops it in the capture phase (the drag
   * closed the card as it began).
   */
  const onDocumentClick = useEffectEvent((event: MouseEvent) => {
    const card = cardRef.current;
    if (modalDialogOpen()) return;
    // The path as it was at dispatch, matched by id: a chip may have swapped the card already.
    const path = event.composedPath();
    if (path.some((target) => target instanceof Element && target.id === dialogId)) return;
    if (path.some((target) => target instanceof HTMLDialogElement)) return;
    if (viewGroupRef.current && path.includes(viewGroupRef.current)) return;
    if (foldAllRef.current && path.includes(foldAllRef.current)) return;
    // A node of this map. Matched by attribute within this map's root, not by element: opening
    // a card moves the node into the emblem layer, so the clicked element may be gone already.
    const onNode =
      rootRef.current !== null &&
      path.includes(rootRef.current) &&
      path.some((target) => target instanceof Element && target.hasAttribute("data-node-id"));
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

  /** Opens the card named by the URL's `?skill=` param, if it is a skill on this map. */
  const openFromUrl = useEffectEvent(() => {
    const id = readSkillParam(window.location.search, new Set(map.skills.map((s) => s.id)));
    if (id !== null) openCard(id);
  });

  // Once the frame is measured (the card is centred in it), and again whenever the page is shown
  // after client navigation (Next keeps it mounted, hidden, and re-runs its effects). Deferred
  // one frame, so a stored World tree layout has applied before the card is centred.
  const frameMeasured = viewport.frameSize !== null;
  useEffect(() => {
    if (!frameMeasured) return;
    const frame = requestAnimationFrame(() => openFromUrl());
    return () => cancelAnimationFrame(frame);
  }, [frameMeasured]);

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
    if (skipReveal.current) {
      skipReveal.current = false;
      return;
    }
    const placement = layout.positions[id];
    if (placement) viewport.reveal(placement, REVEAL_RADIUS);
  };

  /** Enter and Space act like a click; arrows, Home and End move focus through the nodes. */
  const onNodeKeyDown = (event: KeyboardEvent<SVGGElement>, id: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      activate(id);
      return;
    }
    // In the World tree the arrows follow the picture; elsewhere, the reading order.
    let next: string | null;
    if (layoutKind === "tree") {
      next = treeFocusTarget(visibleMap, layout.positions, event.key, id);
    } else {
      const index = rovingIndex(event.key, order.indexOf(id), order.length);
      next = index === null ? null : order[index];
    }
    if (next === null) return;
    event.preventDefault();
    nodeRefs.current.get(next)?.focus({ preventScroll: true });
  };

  /** Keeps a node's element for roving focus. */
  const registerNode = (id: string, element: SVGGElement | null) => {
    if (element) nodeRefs.current.set(id, element);
    else nodeRefs.current.delete(id);
  };

  const controls = (
    <>
      <div data-map-toolbar className="pointer-events-none absolute inset-x-0 top-0 z-40">
        <div className="mx-auto flex max-w-7xl px-4 pt-3 sm:px-6">
          <div className="pointer-events-auto flex gap-2">
            <SkillMapLayoutToggle layout={layoutKind} onChange={layoutStore.set} />
            <SkillMapFoldAllToggle
              ref={foldAllRef}
              allCollapsed={allCollapsed}
              onToggle={toggleAllBranches}
            />
          </div>
        </div>
      </div>
      <div data-map-toolbar className="pointer-events-none absolute inset-x-0 bottom-0 z-40">
        {/* Where the content's right edge reaches the floating chat bubble's column (below
            88 rem, `beside-chat-bubble`, #67), the buttons step left of it, so the bubble never
            covers Centre. */}
        <div className="mx-auto flex max-w-7xl justify-end px-4 pb-3 sm:px-6 beside-chat-bubble:pr-24">
          <div
            ref={viewGroupRef}
            role="group"
            aria-label="Map view"
            className="pointer-events-auto flex gap-2"
          >
            <SkillMapZoomControls onZoomIn={viewport.zoomIn} onZoomOut={viewport.zoomOut} />
            {/* Square icon buttons like the zoom buttons, named and titled by their action. */}
            <button
              type="button"
              aria-label="Full view"
              title="Full view"
              onClick={viewport.fullView}
              className={MAP_SQUARE_BUTTON}
            >
              <SkillMapViewIcon name="full-view" />
            </button>
            <button
              type="button"
              aria-label="Centre"
              title="Centre"
              onClick={viewport.centre}
              className={MAP_SQUARE_BUTTON}
            >
              <SkillMapViewIcon name="centre" />
            </button>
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
        onNavigate={navigate}
        onClose={() => closeCard(true)}
        position={anchor}
        overhang={sideCard ? TREE_CARD_OVERHANG * DEFAULT_SCALE : null}
        maxHeight={Math.max(160, frameHeight - CARD_EDGE_RESERVE_PX * 2 - emblemReach)}
        emblemReach={emblemReach}
      />
    ) : null;

  return (
    <div ref={rootRef} data-testid="skill-tree" className="flex flex-col gap-3">
      <SkillMapCanvas
        map={map}
        layout={layout}
        viewport={viewport}
        controls={controls}
        overlay={overlay}
        path={path}
        tracedId={tracedId}
        selectedId={openId}
        collapsed={collapsed}
        tabbableId={rovingId}
        idPrefix={uid}
        dialogId={dialogId}
        onActivate={activate}
        onFocusNode={onFocusNode}
        onBlurNode={() => setFocusedId(null)}
        onHover={setHoveredId}
        onNodeKeyDown={onNodeKeyDown}
        registerNode={registerNode}
      />
      <p className="mx-auto w-full max-w-7xl px-4 font-mono text-xs text-muted sm:px-6">
        <span className="pointer-coarse:hidden">
          Click a skill for details, or a category to collapse or expand it. Drag to pan, Ctrl or ⌘
          + scroll to zoom, double-click empty space to recentre.
        </span>
        <span className="hidden pointer-coarse:inline">
          Tap a skill for details, or a category to collapse or expand it. Drag to pan, pinch to
          zoom, double-tap empty space to recentre.
        </span>
      </p>
    </div>
  );
}

/**
 * Where the World tree's start view pins its start node: its highest point (its label, above it)
 * sits {@link TREE_START_GAP_PX} below the top toolbar band, with the branches under it.
 *
 * @param layout - The World tree layout.
 * @returns The pin for `useMapViewport`'s `startPin`.
 */
function treeStartPin(layout: SkillMapLayout): { above: number; topPx: number } {
  const start = layout.positions[START_ID];
  const label = labelBox("start", start, nodeLabelText("start", ""));
  const above = start.y - Math.min(label.y, start.y - haloRadius("start"));
  return { above, topPx: CARD_EDGE_RESERVE_PX + TREE_START_GAP_PX };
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
 * @returns The selection, or `null` for nothing (or a hub, or an unknown id).
 */
function selectionFor({ map }: SkillMapData, id: string | null): SkillMapSelection | null {
  if (id === null) return null;
  if (id === START_ID) return { kind: "start", branches: map.branches };
  const byId = new Map(map.skills.map((skill) => [skill.id, skill]));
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
