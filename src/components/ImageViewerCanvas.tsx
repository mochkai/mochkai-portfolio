"use client";

import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { cx } from "@/lib/cx";
import { useMapViewport } from "@/lib/hooks/use-map-viewport";
import { usePrefersReducedMotion } from "@/lib/hooks/use-prefers-reduced-motion";
import type { MediaImage } from "@/lib/schemas";
import { MAP_SQUARE_BUTTON } from "@/components/SkillMapZoomControls";
import { buttonClasses } from "@/components/ui/buttonStyles";

/** Props for {@link ImageViewerCanvas}. */
export interface ImageViewerCanvasProps {
  /** The image to show: its file, intrinsic size and alt text. */
  item: MediaImage;
  /** The element to put into full screen: the viewer's panel (never the `<dialog>`, which browsers refuse). */
  fullscreenTarget: HTMLElement | null;
}

/** How far an arrow key pans, in CSS px. */
const ARROW_PAN_PX = 80;

/** Space kept around the whole image in the fitted view, as a share of its larger side. */
const FIT_PADDING = 0.02;

/** Toolbar text buttons and the file link: compact secondary buttons (44 px tall). */
const TEXT_BUTTON = buttonClasses("secondary", undefined, "sm");

/**
 * Whether the browser can put an element into full screen. Read on the client only: the canvas
 * mounts when the viewer opens, never on the server.
 */
function fullscreenSupported(): boolean {
  return (
    typeof document !== "undefined" &&
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === "function"
  );
}

/**
 * The image viewer's pan-and-zoom surface and toolbar. It reuses the skill map's viewport
 * (`useMapViewport`, maths in `src/lib/map-view.ts`) with the image as the "map": the SVG's
 * `viewBox` is the view, so a drag, a pinch, the wheel (no modifier needed here), double click or
 * tap (zoom in at that point; at full zoom, back to fit), the − / + / Fit buttons and the
 * + / − / 0 and arrow keys all move the same view. It opens fitted to the frame. Changes are
 * instant and nothing glides under reduced motion. "Full screen" uses the Fullscreen API on the
 * viewer and is only offered where the browser supports it.
 */
export function ImageViewerCanvas({ item, fullscreenTarget }: ImageViewerCanvasProps) {
  const reducedMotion = usePrefersReducedMotion();
  const hintId = useId();
  const pad = Math.round(Math.max(item.width, item.height) * FIT_PADDING);
  const viewport = useMapViewport({
    bounds: { x: -pad, y: -pad, width: item.width + pad * 2, height: item.height + pad * 2 },
    start: { x: item.width / 2, y: item.height / 2 },
    // At 1 CSS px per image pixel the image is at its natural size; zoom goes to 2.5x that.
    readable: 1,
    viewKey: item.src,
    reducedMotion,
    startAtFit: true,
    doubleTap: "zoom",
    wheelZoom: "always",
  });
  const { attachSurface, surfaceProps, dragging, viewBox, scale } = viewport;
  const [canFullscreen] = useState(fullscreenSupported);
  const [fullscreen, setFullscreen] = useState(false);

  // Track full screen however it ends (the button, Escape, the browser's own controls).
  useEffect(() => {
    /** Mirrors whether the viewer is the full-screen element. */
    const onChange = () =>
      setFullscreen(fullscreenTarget !== null && document.fullscreenElement === fullscreenTarget);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [fullscreenTarget]);

  /** Enters or leaves full screen. A refusal (no user activation, a policy) changes nothing. */
  const toggleFullscreen = () => {
    if (fullscreenTarget === null) return;
    const request = fullscreen
      ? document.exitFullscreen()
      : fullscreenTarget.requestFullscreen({ navigationUI: "hide" });
    request.catch(() => undefined);
  };

  /** Arrow keys pan; + / − / 0 go to the shared viewport handler. */
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const pan: Record<string, [number, number]> = {
      ArrowLeft: [ARROW_PAN_PX, 0],
      ArrowRight: [-ARROW_PAN_PX, 0],
      ArrowUp: [0, ARROW_PAN_PX],
      ArrowDown: [0, -ARROW_PAN_PX],
    };
    const step = pan[event.key];
    if (step && !(event.ctrlKey || event.metaKey || event.altKey)) {
      event.preventDefault();
      viewport.panByPx(step[0], step[1]);
      return;
    }
    surfaceProps.onKeyDown(event);
  };

  return (
    <>
      <div
        ref={attachSurface}
        {...surfaceProps}
        onKeyDown={onKeyDown}
        tabIndex={0}
        role="group"
        aria-label="Zoomable image"
        aria-describedby={hintId}
        data-viewer-surface=""
        data-testid="image-viewer-surface"
        data-scale={scale === null ? undefined : scale.toFixed(4)}
        data-view-box={viewBox}
        data-dragging={dragging}
        className={cx(
          "relative min-h-0 flex-1 touch-none overflow-hidden bg-media-paper select-none",
          "focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-media-ink",
          dragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <svg
          role="img"
          aria-label={item.alt}
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          className="absolute inset-0 block size-full"
        >
          <image href={item.src} width={item.width} height={item.height} />
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line bg-surface px-4 py-2">
        <p id={hintId} className="sr-only">
          Drag, or use the arrow keys, to pan. Use the wheel, a pinch, the plus and minus keys or
          the zoom buttons to zoom. Double-click or double-tap to zoom in at a point. Press 0 to fit
          the image.
        </p>
        <button
          type="button"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={viewport.zoomOut}
          className={MAP_SQUARE_BUTTON}
        >
          <span aria-hidden="true">−</span>
        </button>
        <button
          type="button"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={viewport.zoomIn}
          className={MAP_SQUARE_BUTTON}
        >
          <span aria-hidden="true">+</span>
        </button>
        <button
          type="button"
          title="Fit the whole image"
          onClick={viewport.centre}
          className={TEXT_BUTTON}
        >
          Fit
        </button>
        {canFullscreen && (
          <button
            type="button"
            aria-pressed={fullscreen}
            onClick={toggleFullscreen}
            className={TEXT_BUTTON}
          >
            Full screen
          </button>
        )}
        <a href={item.src} target="_blank" rel="noopener noreferrer" className={TEXT_BUTTON}>
          Open file
          <span aria-hidden="true">↗</span>
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
    </>
  );
}
