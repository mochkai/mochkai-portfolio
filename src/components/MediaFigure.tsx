import Image from "next/image";
import { MediaEmbedFrame } from "@/components/MediaEmbedFrame";
import { MediaExternalLink } from "@/components/MediaExternalLink";
import { MEDIA_FRAME, PROVIDER_NAMES } from "@/components/mediaStyles";
import { isSvgImage } from "@/lib/images";
import type { MediaItem } from "@/lib/schemas";

/** Props for {@link MediaFigure}. */
export interface MediaFigureProps {
  /** The embed or image to render. */
  item: MediaItem;
  /**
   * Id for the caption, unique in the document (e.g. `project-media-<slug>-<index>-caption`).
   * Passed in rather than `useId()`: this is a Server Component, whose ids restart on every page,
   * and Next keeps the previous page mounted, so they would collide.
   */
  captionId: string;
}

/**
 * One media item as a `<figure>`: the neutral frame with the image or the embed facade, then a
 * `<figcaption>` with the caption, where it comes from, and a link to view it full screen in a new
 * tab ("Open in Lucid" for an embed, "View full size" for an image). The figure is named by its
 * caption.
 */
export function MediaFigure({ item, captionId }: MediaFigureProps) {
  const isEmbed = item.type === "embed";
  // The figure is named by its caption alone (the whole figcaption would add the note and link).
  return (
    <figure
      aria-labelledby={captionId}
      data-testid="project-media-item"
      data-media-type={item.type}
    >
      {isEmbed ? (
        <MediaEmbedFrame item={item} />
      ) : (
        <div className={MEDIA_FRAME}>
          <Image
            src={item.src}
            alt={item.alt}
            width={item.width}
            height={item.height}
            unoptimized={isSvgImage(item.src)}
            sizes="(min-width: 1280px) 1152px, 100vw"
            className="block h-auto w-full"
          />
        </div>
      )}
      <figcaption className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="max-w-prose">
          <p id={captionId} className="leading-relaxed text-foreground">
            {item.caption}
          </p>
          {isEmbed && (
            <p className="mt-1 text-sm text-muted">
              Interactive viewer provided by {PROVIDER_NAMES[item.provider]}.
            </p>
          )}
        </div>
        {isEmbed ? (
          <MediaExternalLink href={item.openUrl}>
            {`Open in ${PROVIDER_NAMES[item.provider]}`}
          </MediaExternalLink>
        ) : (
          <MediaExternalLink href={item.src}>View full size</MediaExternalLink>
        )}
      </figcaption>
    </figure>
  );
}
