import { MediaEmbedFrame } from "@/components/MediaEmbedFrame";
import { MediaExternalLink } from "@/components/MediaExternalLink";
import { MediaImageFigure } from "@/components/MediaImageFigure";
import { PROVIDER_NAMES } from "@/components/mediaStyles";
import type { MediaItem } from "@/lib/schemas";

/** Props for {@link MediaFigure}. */
export interface MediaFigureProps {
  /** The embed or image to render. */
  item: MediaItem;
  /**
   * Prefix for this item's ids, unique in the document (e.g. `project-media-<slug>-<index>`): the
   * caption is `<idBase>-caption`, the explanation `<idBase>-description`. Passed in rather than
   * `useId()`: this is a Server Component, whose ids restart on every page, and Next keeps the
   * previous page mounted, so they would collide.
   */
  idBase: string;
}

/**
 * One media item: a `<figure>` with the neutral frame (the image, or the embed facade), a
 * `<figcaption>` with the caption and an action, then the optional explanation paragraphs as body
 * text. An image's action is "View full size", which opens the pan-and-zoom viewer
 * ({@link MediaImageFigure}); an embed's is "Open in Lucid" (new tab) with a "provided by" note.
 * The figure is named by its caption alone and described by the explanation.
 */
export function MediaFigure({ item, idBase }: MediaFigureProps) {
  const captionId = `${idBase}-caption`;
  const descriptionId = item.description ? `${idBase}-description` : undefined;
  const caption = (
    <div className="max-w-prose">
      <p id={captionId} className="leading-relaxed text-foreground">
        {item.caption}
      </p>
      {item.type === "embed" && (
        <p className="mt-1 text-sm text-muted">
          Interactive viewer provided by {PROVIDER_NAMES[item.provider]}.
        </p>
      )}
    </div>
  );

  return (
    <>
      {item.type === "embed" ? (
        <figure
          aria-labelledby={captionId}
          aria-describedby={descriptionId}
          data-testid="project-media-item"
          data-media-type="embed"
        >
          <MediaEmbedFrame item={item} />
          <figcaption className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            {caption}
            <MediaExternalLink href={item.openUrl}>
              {`Open in ${PROVIDER_NAMES[item.provider]}`}
            </MediaExternalLink>
          </figcaption>
        </figure>
      ) : (
        <MediaImageFigure item={item} captionId={captionId} descriptionId={descriptionId}>
          {caption}
        </MediaImageFigure>
      )}
      {item.description && (
        <div
          id={descriptionId}
          data-testid="media-description"
          className="mt-5 flex max-w-prose flex-col gap-4 leading-relaxed text-muted"
        >
          {item.description.map((paragraph, index) => (
            // Static, ordered text: the position is a stable key.
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      )}
    </>
  );
}
