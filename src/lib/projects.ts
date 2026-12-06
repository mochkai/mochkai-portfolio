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

/**
 * Redacts one project for public output (pages, API responses, metadata). The date keys are
 * omitted entirely, not set to `null` or an empty string. The input is not mutated (the nested
 * `tech` and `links` values are shared, not copied; repository data is deep-frozen).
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
  const { slug, title, summary, description, tech, links, featured, image } = project;
  return {
    slug,
    title,
    summary,
    description,
    tech,
    links,
    featured,
    image,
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
