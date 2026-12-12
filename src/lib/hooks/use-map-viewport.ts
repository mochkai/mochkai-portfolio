"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import {
  DEFAULT_SCALE,
  ZOOM_STEP,
  boxViewBox,
  clampScale,
  decayVelocity,
  easeInOutCubic,
  ensureVisible,
  fitArea,
  fitView,
  interpolateView,
  isDrag,
  mapToFrame,
  panBy,
  pinchView,
  startScale,
  startView,
  viewBoxFor,
  viewWithPointAt,
  zoomAt,
  zoomLimits,
  type MapView,
  type Point,
  type Size,
  type StartPin,
  type StartReach,
} from "@/lib/map-view";
import type { Box } from "@/lib/skill-tree";

/** Options for {@link useMapViewport}. */
export interface MapViewportOptions {
  /** The current layout's fitted box (the server's `viewBox`, and what Full view fits). */
  bounds: Box;
  /** The start node's position: the map opens centred on it at `DEFAULT_SCALE`. */
  start: Point;
  /** The scale at which the smallest label is readable (it widens the zoom range). */
  readable: number;
  /** Changes when the layout changes; the view then resets to the start view. */
  viewKey: string;
  /** Instant zooms and no inertia when `true`. */
  reducedMotion: boolean;
  /**
   * The most the full view keeps clear at the frame's top and bottom, in CSS px, for the
   * floating toolbars (see `fitArea`).
   */
  edgeInset?: number;
  /**
   * Called when the visitor starts to pan or zoom the map: a drag past the threshold, a second
   * finger (a pinch), Ctrl or Cmd + wheel, the zoom buttons and keys, Full view, Centre and a
   * double tap. The map uses it to close an open skill card; the action itself goes ahead from
   * the view on screen, in the same gesture.
   */
  onInteract?: () => void;
  /**
   * Pin the start node near the top of the start view instead of centring it (the World tree,
   * which starts there): its highest point reaches `above` map units over its centre and sits
   * `topPx` CSS px below the frame's top (see `startView`).
   */
  startPin?: Omit<StartPin, "frame"> | null;
  /**
   * What the start view should show around the start node: a frame too narrow for it opens zoomed
   * out (see `startScale`). Left out, the start view is always at `DEFAULT_SCALE`.
   */
  startReach?: StartReach | null;
  /**
   * Open at the full view (`fitView` of `bounds`) instead of the start node at `DEFAULT_SCALE`;
   * Centre then returns there too. The image viewer uses it, so a picture opens whole.
   */
  startAtFit?: boolean;
  /**
   * What a double tap or double click on empty space does: `centre` (default) returns to the
   * start view; `zoom` zooms in four steps at that point, or back to the start view once zoomed
   * all the way in.
   */
  doubleTap?: "centre" | "zoom";
  /**
   * Which wheel turns zoom: `modifier` (default) only Ctrl or Cmd + wheel, so a plain wheel
   * scrolls the page; `always` every wheel (a full-screen viewer with no page to scroll).
   */
  wheelZoom?: "modifier" | "always";
}

/** Everything the map frame needs from {@link useMapViewport}. */
export interface MapViewport {
  /** Attach to the pan surface (the element that holds the SVG). */
  attachSurface: (element: HTMLDivElement | null) => void;
  /**
   * Attach to the whole map frame: Ctrl or Cmd + wheel is handled there, so it zooms the map
   * (and never the page) over the toolbars, the card and the open node's emblem too.
   */
  attachFrame: (element: HTMLDivElement | null) => void;
  /** The attached frame element, or `null` (for frame-wide pointer effects). */
  frameElement: HTMLDivElement | null;
  /** The SVG `viewBox`: the fitted box until the frame is measured, then the live view. */
  viewBox: string;
  /** A drag or pinch is in progress (for the grabbing cursor). */
  dragging: boolean;
  /** Pointer, click and key handlers for the pan surface. */
  surfaceProps: {
    onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLDivElement>) => void;
    onLostPointerCapture: (event: PointerEvent<HTMLDivElement>) => void;
    onClickCapture: (event: MouseEvent<HTMLDivElement>) => void;
    onMouseDown: (event: MouseEvent<HTMLDivElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  };
  zoomIn: () => void;
  zoomOut: () => void;
  /** Fits the whole map (every node), zooming out as far as that needs. */
  fullView: () => void;
  /** Returns to the start view. */
  centre: () => void;
  /** Pans the smallest amount that brings a point (with `radius` around it) into view. */
  reveal: (point: Point, radius: number) => void;
  /**
   * Moves the view (animated unless reduced motion is on) so a map point sits at `frameY` px
   * from the frame's top, horizontally centred, at `scale` (the current scale by default).
   */
  centreOn: (point: Point, frameY: number, scale?: number) => void;
  /** The measured frame size, or `null` before the first measurement. */
  frameSize: Size | null;
  /** Where a map point is in the frame right now, in CSS px; `null` before measuring. */
  toFrame: (point: Point) => Point | null;
  /** Pans by a distance in CSS px (the content follows, as in a drag), animated. */
  panByPx: (dx: number, dy: number) => void;
  /** The current scale (CSS px per map unit), or `null` before the frame is measured. */
  scale: number | null;
}

/** How long an animated zoom or pan takes. */
const ANIMATION_MS = 280;

/** Two taps on empty space within this time and distance return to the start view. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 30;
/** How far a double tap zooms in with `doubleTap: "zoom"`: four zoom steps (about 3.8x). */
const DOUBLE_TAP_ZOOM = ZOOM_STEP ** 4;

/** Only pointer samples this recent count towards the release velocity. */
const VELOCITY_WINDOW_MS = 90;

/** Releases slower than this (px per ms) do not glide. */
const MIN_GLIDE_SPEED = 0.08;

/** Per-gesture bookkeeping, kept in a ref because it changes on every pointer event. */
interface Gesture {
  /** Active pointers, in frame px. */
  pointers: Map<number, Point>;
  /** The view and pointer positions when the current phase (one or two fingers) began. */
  begin: { view: MapView; points: Point[] } | null;
  /** The latest view set by this gesture. */
  view: MapView | null;
  /** The press moved past the drag threshold or became a pinch: it is never a click. */
  moved: boolean;
  /** Swallow the click that follows a drag. */
  suppressClick: boolean;
  /** Recent single-pointer positions with timestamps, for the release velocity. */
  samples: { t: number; x: number; y: number }[];
  /** The last tap on empty space, for double-tap detection. */
  lastTap: { t: number; x: number; y: number } | null;
}

/**
 * Pan and zoom for the skill map, hand-rolled on pointer events (no dependency):
 *
 * - One pointer (mouse or a finger) drags to pan once it travels `DRAG_THRESHOLD_PX`;
 *   a press that never does is left alone so it can select a node, and a drag's click is
 *   swallowed. Two fingers pinch to zoom; Ctrl or Cmd + wheel (and trackpad pinch) zooms at
 *   the pointer while a plain wheel scrolls the page. A double tap on empty space returns to
 *   the start view. + / − / 0 zoom and reset while focus is inside the surface. Each of these
 *   calls `onInteract` as it starts (an open skill card closes) and then goes ahead.
 * - Panning is never constrained: the whole map may be dragged out of view (Centre or a double
 *   tap brings it back), and nothing eases or snaps back after a drag or when a card closes.
 *   Only the scale has limits.
 * - The map opens on the start node at `DEFAULT_SCALE`, or zoomed out on a frame too narrow for
 *   `startReach` (`startView`: centred, or
 *   pinned near the top with `startPin`), or whole with `startAtFit` (the image viewer); Centre
 *   and a double tap (or, with `doubleTap: "zoom"`, a double tap at full zoom) return there and Full view fits every node clear of the toolbar bands (`fitArea`).
 * - Releasing a fast drag glides to a stop, and the buttons animate, unless reduced motion is
 *   on: then every change is instant and there is no inertia.
 * - The server and the first client render use the fitted box as the `viewBox`; the view is
 *   set only once a `ResizeObserver` has measured the frame, so hydration always matches.
 *
 * @param options - The layout's box, start point, readable scale, reset key, motion flag and
 *   the `onInteract` callback.
 * @returns The `viewBox`, the surface ref and handlers, and the zoom actions.
 */
export function useMapViewport({
  bounds,
  start,
  readable,
  viewKey,
  reducedMotion,
  edgeInset = 0,
  onInteract,
  startPin = null,
  startReach = null,
  startAtFit = false,
  doubleTap = "centre",
  wheelZoom = "modifier",
}: MapViewportOptions): MapViewport {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [frameElement, setFrameElement] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  // The view belongs to one layout; a different key means "not set yet for this layout".
  const [stored, setStored] = useState<{ key: string; view: MapView } | null>(null);
  const [dragging, setDragging] = useState(false);
  const frameRequest = useRef<number | null>(null);
  // Where the running zoom animation ends, so quick repeated presses build on each other.
  const animationTarget = useRef<MapView | null>(null);
  const gesture = useRef<Gesture>({
    pointers: new Map(),
    begin: null,
    view: null,
    moved: false,
    suppressClick: false,
    samples: [],
    lastTap: null,
  });

  /** The start view's pin for a frame size, when the start node is pinned to the top. */
  const pinFor = (frame: Size) => (startPin === null ? undefined : { frame, ...startPin });

  // Where the full view fits: clear of the toolbar bands.
  const area = size === null ? null : fitArea(size, edgeInset);
  const limits = area === null ? null : zoomLimits(fitView(bounds, area).scale, readable);
  // The stored scale is re-clamped every render, so a resize never leaves it outside the new
  // limits. The position is never constrained.
  /** The view the map opens at and Centre returns to, for a measured frame. */
  const homeView = (frame: Size, inner: Size): MapView =>
    startAtFit
      ? fitView(bounds, inner)
      : startView(
          start,
          startReach === null ? DEFAULT_SCALE : startScale(inner, startReach),
          pinFor(frame),
        );
  const view: MapView | null =
    size === null || limits === null || area === null
      ? null
      : stored?.key === viewKey
        ? clampScale(stored.view, limits)
        : homeView(size, area);

  /** Stores a new view (its scale kept in range) for the current layout. */
  const setView = (next: MapView) => {
    if (limits === null) return;
    const settled = clampScale(next, limits);
    gesture.current.view = settled;
    setStored({ key: viewKey, view: settled });
  };

  /** Stops any running zoom animation or glide. */
  const stopMotion = () => {
    if (frameRequest.current !== null) cancelAnimationFrame(frameRequest.current);
    frameRequest.current = null;
    animationTarget.current = null;
  };

  /**
   * Moves to `target`, animated unless reduced motion is on.
   *
   * @param target - The view to end on (its scale kept in range here).
   */
  const animateTo = (target: MapView) => {
    if (view === null || limits === null) return;
    stopMotion();
    const to = clampScale(target, limits);
    if (reducedMotion) {
      gesture.current.view = to;
      setStored({ key: viewKey, view: to });
      return;
    }
    const from = view;
    const began = performance.now();
    /** One animation frame: blend from `from` to `to`. */
    const step = (now: number) => {
      const progress = Math.min(1, (now - began) / ANIMATION_MS);
      setStored({ key: viewKey, view: interpolateView(from, to, easeInOutCubic(progress)) });
      frameRequest.current = progress < 1 ? requestAnimationFrame(step) : null;
      if (progress >= 1) animationTarget.current = null;
    };
    animationTarget.current = to;
    frameRequest.current = requestAnimationFrame(step);
  };

  /** Glides after a fast drag release, slowing to a stop. */
  const glide = (initial: Point) => {
    let velocity: Point | null = initial;
    let last = performance.now();
    /** One glide frame: move by the velocity, then let friction slow it. */
    const step = (now: number) => {
      const elapsed = Math.min(64, now - last);
      last = now;
      if (velocity === null) {
        frameRequest.current = null;
        return;
      }
      const { x, y } = velocity;
      setStored((previous) => {
        const current = previous?.key === viewKey ? previous.view : null;
        if (current === null) return previous;
        return { key: viewKey, view: panBy(current, x * elapsed, y * elapsed) };
      });
      velocity = decayVelocity(velocity, elapsed);
      frameRequest.current = velocity === null ? null : requestAnimationFrame(step);
    };
    stopMotion();
    frameRequest.current = requestAnimationFrame(step);
  };

  // Measure the frame; the first measurement makes the view live.
  useEffect(() => {
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width < 1 || height < 1) return;
      setSize((previous) =>
        previous !== null &&
        Math.abs(previous.width - width) < 1 &&
        Math.abs(previous.height - height) < 1
          ? previous
          : { width, height },
      );
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  // A layout switch or unmount cancels any animation still running for the old view.
  useEffect(
    () => () => {
      // Same as stopMotion(), inlined so the effect depends on nothing but the layout.
      if (frameRequest.current !== null) cancelAnimationFrame(frameRequest.current);
      frameRequest.current = null;
      animationTarget.current = null;
    },
    [viewKey],
  );

  /**
   * Forgets a pointer whose press ended where the surface never heard about it (released
   * outside the frame before the drag captured it, or the capture was lost). Without this a
   * stale pointer would make the next hover pan the map, swallow the next click or turn the
   * next touch drag into a pinch. No click or tap follows such a release.
   */
  const abandonPointer = (pointerId: number) => {
    const g = gesture.current;
    if (!g.pointers.delete(pointerId)) return;
    g.samples = [];
    if (g.pointers.size > 0) {
      if (g.view) {
        g.begin = { view: g.view, points: [...g.pointers.values()] };
      }
      return;
    }
    g.begin = null;
    g.moved = false;
    g.suppressClick = false;
    setDragging(false);
  };

  /** A pointer ended anywhere on the page. */
  const onWindowPointerEnd = useEffectEvent((pointerId: number) => abandonPointer(pointerId));

  // Presses that end outside the surface still end the gesture. (A release on the surface is
  // handled first by React, so by the time it reaches the window the pointer is gone.)
  useEffect(() => {
    const listener = (event: globalThis.PointerEvent) => onWindowPointerEnd(event.pointerId);
    window.addEventListener("pointerup", listener);
    window.addEventListener("pointercancel", listener);
    return () => {
      window.removeEventListener("pointerup", listener);
      window.removeEventListener("pointercancel", listener);
    };
  }, []);

  /**
   * Ctrl or Cmd + wheel (and trackpad pinch) zooms at the pointer; a plain wheel scrolls, unless
   * `wheelZoom` is `always`.
   */
  const onWheel = useEffectEvent((event: WheelEvent) => {
    const zooms = wheelZoom === "always" || event.ctrlKey || event.metaKey;
    if (!zooms || view === null || size === null || limits === null) return;
    event.preventDefault();
    onInteract?.();
    stopMotion();
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    // Lines and pages are scaled to pixels so every device zooms at a similar rate.
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1);
    const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    setView(zoomAt(view, Math.exp(-delta * 0.002), anchor, size, limits));
  });

  // React's wheel listeners are passive, so preventing the page zoom needs a native one. It
  // listens on the whole frame (the frame and the surface share one box, so the anchor maths is
  // the same), falling back to the surface.
  const wheelTarget = frameElement ?? element;
  useEffect(() => {
    if (wheelTarget === null) return;
    const listener = (event: WheelEvent) => onWheel(event);
    wheelTarget.addEventListener("wheel", listener, { passive: false });
    return () => wheelTarget.removeEventListener("wheel", listener);
  }, [wheelTarget]);

  /** A pointer's position inside the surface, in CSS px. */
  const localPoint = (event: PointerEvent<HTMLDivElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  /** Starts a new gesture phase from the current pointers (one finger or two). */
  const rebase = (current: MapView) => {
    const g = gesture.current;
    g.begin = { view: current, points: [...g.pointers.values()] };
    g.view = current;
  };

  /** Starts a press: one pointer may become a drag, a second one starts a pinch. */
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (view === null || (event.pointerType === "mouse" && event.button !== 0)) return;
    const g = gesture.current;
    // A press stops any ease or glide where it is: the gesture starts from the view on screen.
    const current = view;
    stopMotion();
    if (g.pointers.size === 0) {
      g.moved = false;
      g.suppressClick = false;
    }
    const point = localPoint(event);
    g.pointers.set(event.pointerId, point);
    rebase(g.pointers.size === 1 ? current : (g.view ?? current));
    g.samples = [{ t: event.timeStamp, ...point }];
    if (g.pointers.size >= 2) {
      // A pinch is never a click.
      if (!g.moved) onInteract?.();
      g.moved = true;
      setDragging(true);
      event.currentTarget.setPointerCapture(event.pointerId);
    }
  };

  /** Pans or pinches once the press is a drag. */
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g.pointers.has(event.pointerId) || g.begin === null || size === null || limits === null) {
      return;
    }
    // A mouse with no button down is not dragging, whatever we last heard.
    if (event.pointerType === "mouse" && event.buttons === 0) {
      abandonPointer(event.pointerId);
      return;
    }
    const point = localPoint(event);
    g.pointers.set(event.pointerId, point);
    const points = [...g.pointers.values()];
    const { begin } = g;
    if (points.length === 1) {
      if (!g.moved) {
        if (!isDrag(begin.points[0], point)) return;
        onInteract?.();
        g.moved = true;
        setDragging(true);
        // Capture only once it is a drag, so a plain press still clicks the node under it.
        event.currentTarget.setPointerCapture(event.pointerId);
      }
      g.samples = [
        ...g.samples.filter((sample) => event.timeStamp - sample.t < VELOCITY_WINDOW_MS),
        { t: event.timeStamp, ...point },
      ];
      setView(panBy(begin.view, point.x - begin.points[0].x, point.y - begin.points[0].y));
    } else if (begin.points.length >= 2) {
      setView(
        pinchView(
          begin.view,
          [begin.points[0], begin.points[1]],
          [points[0], points[1]],
          size,
          limits,
        ),
      );
    }
  };

  /** Zooms by `factor` around the frame centre. */
  const zoomBy = (factor: number) => {
    if (view === null || size === null || limits === null) return;
    onInteract?.();
    const middle = { x: size.width / 2, y: size.height / 2 };
    const from = animationTarget.current ?? view;
    animateTo(zoomAt(from, factor, middle, size, limits));
  };
  /** One zoom step in. */
  const zoomIn = () => zoomBy(ZOOM_STEP);
  /** One zoom step out. */
  const zoomOut = () => zoomBy(1 / ZOOM_STEP);
  /** Fits every node, clear of the toolbar bands. */
  const fullView = () => {
    if (area === null) return;
    onInteract?.();
    animateTo(fitView(bounds, area));
  };
  /** Returns to the start view (or the full view, with `startAtFit`). */
  const centre = () => {
    onInteract?.();
    if (size === null || area === null) return;
    animateTo(homeView(size, area));
  };
  /** Pans by `dx`, `dy` CSS px, animated (arrow keys in the image viewer). */
  const panByPx = (dx: number, dy: number) => {
    if (view === null) return;
    onInteract?.();
    animateTo(panBy(animationTarget.current ?? view, dx, dy));
  };
  /**
   * A double tap or click at `point` (frame px): zooms in four steps there, or returns to the
   * start view when already zoomed all the way in.
   */
  const doubleTapZoom = (point: Point) => {
    if (view === null || size === null || limits === null) return;
    if (view.scale >= limits.max * 0.98) {
      centre();
      return;
    }
    onInteract?.();
    animateTo(zoomAt(view, DOUBLE_TAP_ZOOM, point, size, limits));
  };
  /** Pans a point into view if it is not already. */
  const reveal = (point: Point, radius: number) => {
    if (view === null || size === null) return;
    const next = ensureVisible(view, size, point, radius);
    if (next !== view) animateTo(next);
  };

  /**
   * Puts a map point at `frameY` px from the frame's top, horizontally centred, at `scale` (the
   * current scale by default).
   */
  const centreOn = (point: Point, frameY: number, scale?: number) => {
    if (view === null || size === null) return;
    animateTo(viewWithPointAt(view, size, point, frameY, scale));
  };

  /** Ends one pointer; shared by pointer up and cancel. */
  const release = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const g = gesture.current;
    if (!g.pointers.delete(event.pointerId)) return;
    if (g.pointers.size > 0) {
      // One finger left after a pinch: keep panning from where the pinch left the view, with
      // no velocity history, so lifting the last finger never glides.
      if (g.view) rebase(g.view);
      g.samples = [];
      return;
    }
    if (g.moved) {
      setDragging(false);
      g.suppressClick = !cancelled;
      const first = g.samples[0];
      const last = g.samples[g.samples.length - 1];
      const elapsed = last && first ? last.t - first.t : 0;
      if (!cancelled && !reducedMotion && elapsed > 0 && g.begin?.points.length === 1) {
        const velocity = { x: (last.x - first.x) / elapsed, y: (last.y - first.y) / elapsed };
        if (Math.hypot(velocity.x, velocity.y) > MIN_GLIDE_SPEED) glide(velocity);
      }
      return;
    }
    if (cancelled) return;
    // A tap on empty space (not on a node): two in a row return to the start view.
    const onNode = event.target instanceof Element && event.target.closest("[data-node-id]");
    if (onNode) return;
    const point = localPoint(event);
    const previous = g.lastTap;
    if (
      previous &&
      event.timeStamp - previous.t < DOUBLE_TAP_MS &&
      Math.hypot(point.x - previous.x, point.y - previous.y) < DOUBLE_TAP_PX
    ) {
      g.lastTap = null;
      if (doubleTap === "zoom") doubleTapZoom(point);
      else centre();
    } else {
      g.lastTap = { t: event.timeStamp, ...point };
    }
  };

  return {
    attachSurface: setElement,
    attachFrame: setFrameElement,
    frameElement,
    viewBox: view === null || size === null ? boxViewBox(bounds) : viewBoxFor(view, size),
    dragging,
    surfaceProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: (event) => release(event, false),
      onPointerCancel: (event) => release(event, true),
      onLostPointerCapture: (event) => {
        // Only the surface's own capture counts. Chrome implicitly captures a touch to the child
        // under the finger, and when the surface takes the capture (a drag past the threshold or
        // a second pinch finger) that child's `lostpointercapture` bubbles up here: the gesture
        // is still going.
        if (event.target === event.currentTarget) abandonPointer(event.pointerId);
      },
      onClickCapture: (event) => {
        if (!gesture.current.suppressClick) return;
        // The click that ends a drag never selects anything.
        gesture.current.suppressClick = false;
        event.stopPropagation();
        event.preventDefault();
      },
      // Keeps a mouse press from focusing (and so selecting) a node before we know it is not a
      // drag, and from selecting text; a click without movement focuses the node itself.
      onMouseDown: (event) => event.preventDefault(),
      onKeyDown: (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const action =
          event.key === "+" || event.key === "="
            ? zoomIn
            : event.key === "-" || event.key === "_"
              ? zoomOut
              : event.key === "0"
                ? centre
                : null;
        if (action === null) return;
        event.preventDefault();
        action();
      },
    },
    zoomIn,
    zoomOut,
    fullView,
    centre,
    reveal,
    centreOn,
    frameSize: size,
    toFrame: (point) => (view === null || size === null ? null : mapToFrame(view, size, point)),
    panByPx,
    scale: view?.scale ?? null,
  };
}
