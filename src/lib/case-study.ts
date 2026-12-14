import type { PublicProject } from "@/lib/projects";
import type { MediaItem } from "@/lib/schemas";

/** A project media item with its position in the project's `media` list (used for its ids). */
export interface PlacedMedia {
  item: MediaItem;
  index: number;
}

/**
 * Looks up media items by id, in the order of `ids`. Unknown ids are skipped (the schema already
 * rejects them; this keeps rendering safe for data that bypassed it).
 *
 * @param media - The project's media list, if any.
 * @param ids - The referenced ids, in display order.
 * @returns The matching items with their positions.
 */
export function findMedia(
  media: readonly MediaItem[] | undefined,
  ids: readonly string[] | undefined,
): PlacedMedia[] {
  if (!media || !ids) return [];
  return ids.flatMap((id) => {
    const index = media.findIndex((item) => item.id === id);
    return index === -1 ? [] : [{ item: media[index], index }];
  });
}

/**
 * The positions of the media items a case-study section shows inline (`approachMedia` and every
 * documentation section's `media`), so the closing "Media" section can leave them out.
 *
 * @param project - The project's media and its references.
 * @returns The referenced positions in `media`.
 */
export function referencedMediaIndexes(project: {
  media?: readonly MediaItem[];
  approachMedia?: readonly string[];
  documentation?: readonly { media?: readonly string[] }[];
}): Set<number> {
  const ids = [
    ...(project.approachMedia ?? []),
    ...(project.documentation ?? []).flatMap((section) => section.media ?? []),
  ];
  return new Set(findMedia(project.media, ids).map(({ index }) => index));
}

/**
 * Element id for a case-study section, unique per page and site-wide (Next keeps visited pages
 * mounted, so ids are derived from the slug rather than fixed or from `useId`).
 *
 * @param slug - The project's slug.
 * @param section - The section's key, e.g. `problem` or `doc-0`.
 * @returns The id, e.g. `project-my-app-problem`.
 */
export function caseStudyId(slug: string, section: string): string {
  return `project-${slug}-${section}`;
}

/**
 * Whether a project has any of the skimmable case-study sections (the team alone does not count:
 * it shows in the details panel).
 *
 * @param project - The redacted project.
 * @returns True when `ProjectCaseStudy` renders something.
 */
export function hasCaseStudy(project: PublicProject): boolean {
  return [
    project.problem,
    project.role,
    project.approach,
    project.approachMedia,
    project.keyDecisions,
    project.outcome,
    project.outcomeStats,
    project.doDifferently,
  ].some((field) => field !== undefined);
}
