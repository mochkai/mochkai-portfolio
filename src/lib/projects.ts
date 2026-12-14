import type { Project, ProjectStatus } from "@/lib/schemas";

export type { ProjectStatus };

/**
 * A project's status: its explicit `status` when set, otherwise derived from `endDate` before
 * the dates are removed (`null` is active; a date, or no dates at all, is complete). It carries
 * no date, range or duration.
 *
 * @param project - A full project from the repository.
 * @returns `active` or `complete`.
 */
export function projectStatus(project: Project): ProjectStatus {
  return project.status ?? (project.endDate === null ? "active" : "complete");
}

/**
 * A project as it may leave the server: every field except `startDate` and `endDate`
 * (docs/DESIGN.md "Content and privacy": no dates anywhere), plus its {@link ProjectStatus}.
 */
export type PublicProject = Omit<Project, "startDate" | "endDate" | "order" | "status"> & {
  status: ProjectStatus;
};

/** The optional case-study fields (#98): plain text with no dates, public as they are. */
const CASE_STUDY_KEYS = [
  "problem",
  "role",
  "team",
  "approach",
  "approachMedia",
  "keyDecisions",
  "outcome",
  "outcomeStats",
  "doDifferently",
  "demo",
  "documentation",
] as const satisfies readonly (keyof Project)[];

/** The case-study part of a project. */
type CaseStudy = Pick<Project, (typeof CASE_STUDY_KEYS)[number]>;

/**
 * Copies the case-study fields a project has, leaving absent ones out (no `undefined` keys), so a
 * project without them serializes exactly as before.
 *
 * @param project - A full project from the repository.
 * @returns Only the case-study fields that are set.
 */
function pickCaseStudy(project: Project): CaseStudy {
  const picked: Record<string, unknown> = {};
  for (const key of CASE_STUDY_KEYS) {
    if (project[key] !== undefined) picked[key] = project[key];
  }
  return picked as CaseStudy;
}

/**
 * Redacts one project for public output (pages, API responses, metadata). The date keys are
 * omitted entirely, not set to `null` or an empty string. `media` and the case-study fields pass
 * through unchanged when present. The input is not mutated (the nested `tech`, `links` and `media` values are shared,
 * not copied; repository data is deep-frozen).
 *
 * The repository keeps returning full projects so it can still order them by date; every
 * output boundary must go through this function (or {@link toPublicProjects}).
 *
 * @param project - A full project from the repository.
 * @returns The project without `startDate`/`endDate`/`order`, with `status` set.
 */
export function toPublicProject(project: Project): PublicProject {
  // An allowlist rather than "everything but the dates": a field added to the schema later fails
  // the type check here until it is deliberately listed, so nothing new leaks by default.
  const { slug, title, summary, description, tech, links, featured, image, media } = project;
  return {
    slug,
    title,
    summary,
    description,
    tech,
    links,
    featured,
    image,
    // Media carry no dates; passed through as-is, and the key is left out when there are none.
    ...(media && { media }),
    ...pickCaseStudy(project),
    status: projectStatus(project),
  };
}

/**
 * Redacts a list of projects with {@link toPublicProject}, keeping the input order (the
 * repository's newest-first order).
 *
 * @param projects - Full projects from the repository.
 * @returns The redacted projects, in the same order.
 */
export function toPublicProjects(projects: readonly Project[]): PublicProject[] {
  return projects.map(toPublicProject);
}
