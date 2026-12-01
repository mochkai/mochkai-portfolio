"use client";

import { useId, useState } from "react";
import { DiagramGlyph } from "@/components/DiagramGlyph";
import { EMBED_ASPECT, MEDIA_FRAME, PROVIDER_NAMES } from "@/components/mediaStyles";
import { cx } from "@/lib/cx";
import type { MediaEmbed } from "@/lib/schemas";

/** Props for {@link MediaEmbedFrame}. */
export interface MediaEmbedFrameProps {
  /** The embed to show: its viewer URL, iframe title and provider. */
  item: MediaEmbed;
}

/**
 * Lets the iframe take focus once it mounts after the click, so keyboard focus does not fall back
 * to the page when the facade's button disappears. Module-level, so the ref callback is stable.
 *
 * @param frame - The mounted iframe, or `null` on unmount.
 */
function focusOnMount(frame: HTMLIFrameElement | null): void {
  frame?.focus();
}

/**
 * Sandbox for the provider's viewer: scripts and its own origin's storage (it is a different
 * origin, so `allow-same-origin` does not grant access to this site), forms for its sign-in, and
 * popups for its own "open" actions.
 */
const SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox";

/**
 * The visual part of an embedded document: a click-to-load facade, then the provider's iframe.
 * Nothing is requested from the provider until the visitor presses "Load interactive diagram"
 * (privacy and performance); the facade is a neutral graph-paper placeholder that says where the
 * diagram comes from. After the click the iframe replaces the facade in the same frame and takes
 * focus. The caption and the "Open in ..." link live in the surrounding `<figcaption>`.
 */
export function MediaEmbedFrame({ item }: MediaEmbedFrameProps) {
  const [loaded, setLoaded] = useState(false);
  const noteId = useId();
  const provider = PROVIDER_NAMES[item.provider];

  return (
    <div className={cx(MEDIA_FRAME, EMBED_ASPECT, "w-full")} data-testid="media-embed">
      {loaded ? (
        <iframe
          ref={focusOnMount}
          src={item.src}
          title={item.title}
          sandbox={SANDBOX}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 block h-full w-full border-0 bg-media-paper"
        />
      ) : (
        <div
          data-testid="media-embed-facade"
          className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[linear-gradient(var(--media-grid)_1px,transparent_1px),linear-gradient(90deg,var(--media-grid)_1px,transparent_1px)] bg-size-[24px_24px] bg-center p-6 text-center"
        >
          <DiagramGlyph />
          <p className="max-w-xs text-sm leading-relaxed text-media-ink-muted" id={noteId}>
            The diagram loads from {provider} only when you ask.
          </p>
          <button
            type="button"
            onClick={() => setLoaded(true)}
            aria-describedby={noteId}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-media-ink px-4 py-2 font-display text-sm font-semibold text-media-paper hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-media-ink motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-out motion-reduce:transition-none"
          >
            Load interactive diagram
          </button>
        </div>
      )}
    </div>
  );
}
