import { MediaFigure } from "@/components/MediaFigure";
import type { MediaItem } from "@/lib/schemas";

/** Props for {@link ProjectMedia}. */
export interface ProjectMediaProps {
  /** The project's slug, used to give the section heading an id unique to this page. */
  slug: string;
  /** The items to show, in order. Nothing renders for an empty list. */
  items: readonly MediaItem[];
  /**
   * Positions in `items` to leave out, because a case-study section already shows them inline
   * (see `referencedMediaIndexes`). Nothing renders when every item is left out.
   */
  exclude?: ReadonlySet<number>;
}

/**
 * A project's media section: diagrams, interactive documents and screenshots, framed neutrally so
 * they read as real documentation (docs/DESIGN.md "Project media"). Content-agnostic: it renders each
 * {@link MediaItem} by type, in order. Embeds sit behind a click-to-load facade, so no
 * third-party frame loads until the visitor asks.
 */
export function ProjectMedia({ slug, items, exclude }: ProjectMediaProps) {
  // Each item keeps its position in the full list, so its ids match wherever it renders.
  const shown = items.flatMap((item, index) => (exclude?.has(index) ? [] : [{ item, index }]));
  if (shown.length === 0) return null;
  // Ids are derived from the slug (and each item's position), not fixed or from useId: Next keeps
  // visited pages mounted, so two project pages can be in the document at once.
  const headingId = `project-media-${slug}`;
  return (
    <section aria-labelledby={headingId} className="mt-16" data-testid="project-media">
      <h2 id={headingId} className="mb-6 font-display text-2xl font-semibold tracking-tight">
        Media
      </h2>
      <ul className="flex flex-col gap-12">
        {shown.map(({ item, index }) => (
          // Static, ordered content: the position is a stable key (two items may share a src).
          <li key={index}>
            <MediaFigure item={item} idBase={`${headingId}-${index}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}
