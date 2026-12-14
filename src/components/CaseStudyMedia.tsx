import { MediaFigure } from "@/components/MediaFigure";
import type { PlacedMedia } from "@/lib/case-study";

/** Props for {@link CaseStudyMedia}. */
export interface CaseStudyMediaProps {
  /** The project's slug, for the figures' ids. */
  slug: string;
  /** The referenced items, in display order. Nothing renders for an empty list. */
  items: readonly PlacedMedia[];
}

/**
 * Media referenced by a case-study section, shown inline after its text. Each figure keeps the id
 * it would have in the closing "Media" section (`project-media-<slug>-<index>`), where it is then
 * left out, so ids never repeat.
 */
export function CaseStudyMedia({ slug, items }: CaseStudyMediaProps) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-8 flex flex-col gap-10">
      {items.map(({ item, index }) => (
        <li key={index}>
          <MediaFigure item={item} idBase={`project-media-${slug}-${index}`} />
        </li>
      ))}
    </ul>
  );
}
