"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImageViewerCanvas } from "@/components/ImageViewerCanvas";
import { MEDIA_FRAME } from "@/components/mediaStyles";
import { Button } from "@/components/ui/Button";
import { useScrollLock } from "@/lib/hooks/use-scroll-lock";
import { isSvgImage } from "@/lib/images";
import type { MediaImage } from "@/lib/schemas";

/**
 * Height cap of the inline image: very tall diagrams (a portrait workflow) shrink to fit it,
 * whole and top-aligned on the paper mat, instead of running past a screen; the viewer shows
 * them at full size. Wide images never reach it.
 */
export const INLINE_IMAGE_MAX_HEIGHT = "max-h-[min(80svh,52rem)]";

/** Props for {@link MediaImageFigure}. */
export interface MediaImageFigureProps {
  /** The image to show. */
  item: MediaImage;
  /**
   * Id of the caption paragraph inside `children`; it names the figure. The viewer's own title
   * gets `${captionId}-viewer`, so no id appears twice on the page.
   */
  captionId: string;
  /** Id of the explanation rendered after the figure, when there is one. */
  descriptionId?: string;
  /** The caption block (server-rendered), placed in the `<figcaption>`. */
  children: ReactNode;
}

/**
 * Whether focus can go back to `element`: still in the document and visible.
 *
 * @param element - The element focused before the viewer opened.
 */
function canRestoreFocus(element: HTMLElement | null): element is HTMLElement {
  if (!element?.isConnected || element === document.body) return false;
  return typeof element.checkVisibility === "function" ? element.checkVisibility() : true;
}

/**
 * An image media item: the image fitted to the content width in the neutral frame (very tall
 * diagrams are capped at {@link INLINE_IMAGE_MAX_HEIGHT} and shown whole, top-aligned, so the
 * page stays skimmable), its caption, and a small full-screen icon button (labelled "View full size") in the frame's bottom-right corner. The button, or a click or
 * tap on the image, opens a full-screen viewer: a native modal `<dialog>` (the page behind is
 * inert, so focus stays inside, and does not scroll, see {@link useScrollLock}) titled by its own
 * copy of the caption, where the whole image pans and zooms ({@link ImageViewerCanvas}). Escape,
 * the Close button and the browser's back gesture for dialogs close it, and focus returns to what
 * opened it (the button when the image itself was clicked). The viewer's content only mounts
 * while it is open, so the server renders the plain figure.
 */
export function MediaImageFigure({
  item,
  captionId,
  descriptionId,
  children,
}: MediaImageFigureProps) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<HTMLDialogElement | null>(null);
  // The panel inside the dialog is the full-screen target: browsers refuse full screen on a
  // `<dialog>` itself ("Dialog elements are invalid"). State, not a ref, so the canvas re-renders
  // with it.
  const [panel, setPanel] = useState<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const viewerTitleId = `${captionId}-viewer`;

  // The page behind never scrolls while the viewer is open; unlocks on close and on unmount.
  useScrollLock(open);

  // Keep the native dialog in step with `open`; focus the pan surface once it shows.
  useEffect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      dialog.querySelector<HTMLElement>("[data-viewer-surface]")?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, dialog]);

  /** Opens the viewer, remembering where focus was (the button when the image was clicked). */
  const openViewer = () => {
    const focused = document.activeElement;
    returnFocus.current =
      focused instanceof HTMLElement && focused !== document.body ? focused : buttonRef.current;
    setOpen(true);
  };

  /** Runs after every close (Escape, Close): leaves full screen and puts focus back. */
  const handleClose = () => {
    setOpen(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    const target = returnFocus.current;
    returnFocus.current = null;
    (canRestoreFocus(target) ? target : buttonRef.current)?.focus();
  };

  return (
    <>
      <figure
        aria-labelledby={captionId}
        aria-describedby={descriptionId}
        data-testid="project-media-item"
        data-media-type="image"
      >
        {/* A pointer shortcut only: keyboard and AT users have the "View full size" button. */}
        <div
          className={`${MEDIA_FRAME} cursor-zoom-in`}
          onClick={openViewer}
          data-testid="media-image-frame"
        >
          <Image
            src={item.src}
            alt={item.alt}
            width={item.width}
            height={item.height}
            unoptimized={isSvgImage(item.src)}
            sizes="(min-width: 1280px) 1152px, 100vw"
            className={`block h-auto w-full object-contain object-top ${INLINE_IMAGE_MAX_HEIGHT}`}
          />
          <button
            ref={buttonRef}
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              openViewer();
            }}
            aria-haspopup="dialog"
            aria-label="View full size"
            aria-describedby={captionId}
            className="absolute right-2 bottom-2 inline-flex size-8 items-center justify-center rounded border border-media-edge bg-media-paper/90 text-media-ink shadow-sm transition-colors hover:bg-media-paper focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 2h4v4M6 14H2v-4M14 2l-4.5 4.5M2 14l4.5-4.5" />
            </svg>
          </button>
        </div>
        <figcaption className="mt-4 flex flex-col gap-4">{children}</figcaption>
      </figure>

      <dialog
        ref={setDialog}
        aria-labelledby={viewerTitleId}
        onClose={handleClose}
        data-testid="image-viewer"
        className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none overscroll-contain bg-background p-0 text-foreground backdrop:bg-background/90"
      >
        {open && (
          <div
            ref={setPanel}
            data-testid="image-viewer-panel"
            className="flex h-full flex-col overscroll-contain bg-background"
          >
            <div className="flex items-center gap-3 border-b border-line bg-surface py-1.5 pr-2 pl-4">
              <h2
                id={viewerTitleId}
                className="min-w-0 flex-1 truncate font-display text-base font-semibold"
              >
                {item.caption}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => dialog?.close()}
                aria-label="Close viewer"
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  ×
                </span>
                Close
              </Button>
            </div>
            <ImageViewerCanvas item={item} fullscreenTarget={panel} />
          </div>
        )}
      </dialog>
    </>
  );
}
