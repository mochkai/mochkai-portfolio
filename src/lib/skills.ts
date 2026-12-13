import type { Project, SkillRank } from "@/lib/schemas";
import { toNameKey } from "@/lib/names";

/** How many of the 3 pips are lit for each rank. */
export const RANK_PIPS: Readonly<Record<SkillRank, 1 | 2 | 3>> = {
  mastered: 3,
  proficient: 2,
  learning: 1,
};

/** Total pips shown per skill. */
export const PIP_COUNT = 3;

/**
 * The display label for a rank: the lowercase data value, capitalised (`mastered` -> `Mastered`).
 *
 * @param rank - A skill rank from the data.
 * @returns The label shown next to the pips and read by screen readers.
 */
export function rankLabel(rank: SkillRank): string {
  return rank.charAt(0).toUpperCase() + rank.slice(1);
}

/** Anything with a list of technology names: a project or an (optionally redacted) role. */
export interface TechTagged {
  readonly tech: readonly string[];
}

/**
 * Whether a project lists a technology in its `tech`, compared case-insensitively after
 * trimming. A blank name never matches.
 *
 * @param project - A project (only `tech` is read).
 * @param name - A skill or technology name.
 * @returns `true` when one of the project's technologies is that name.
 */
export function projectUsesTech(project: TechTagged, name: string): boolean {
  const key = toNameKey(name);
  return key !== "" && project.tech.some((tech) => toNameKey(tech) === key);
}

/**
 * The projects that use a technology ({@link projectUsesTech}), in their original order.
 *
 * @param projects - Projects to filter.
 * @param name - A skill or technology name, for example from `/projects?tech=`.
 * @returns The matching projects; empty for an unknown or blank name.
 */
export function filterProjectsByTech<T extends Pick<Project, "tech">>(
  projects: readonly T[],
  name: string,
): T[] {
  return projects.filter((project) => projectUsesTech(project, name));
}

/**
 * Counts the projects that use a skill: "Used in N projects".
 *
 * @param name - The skill name.
 * @param projects - All projects.
 * @returns How many projects list the skill in their `tech`.
 */
export function countProjectsUsingSkill(
  name: string,
  projects: readonly Pick<Project, "tech">[],
): number {
  return filterProjectsByTech(projects, name).length;
}

/**
 * Whether an experience entry lists a technology in its `tech`. Same rule as
 * {@link projectUsesTech}: case-insensitive after trimming, and a blank name never matches.
 *
 * @param entry - An experience entry (only `tech` is read).
 * @param name - A skill or technology name.
 * @returns `true` when one of the entry's technologies is that name.
 */
export function experienceUsesTech(entry: TechTagged, name: string): boolean {
  return projectUsesTech(entry, name);
}

/**
 * The experience entries that use a technology ({@link experienceUsesTech}), in their original
 * order.
 *
 * @param entries - Entries to filter (pass redacted entries on any output path).
 * @param name - A skill or technology name, for example from `/experience?tech=`.
 * @returns The matching entries; empty for an unknown or blank name.
 */
export function filterExperienceByTech<T extends TechTagged>(
  entries: readonly T[],
  name: string,
): T[] {
  return entries.filter((entry) => experienceUsesTech(entry, name));
}

/**
 * Counts the experience entries (companies) that use a skill: "Used in N companies".
 *
 * @param name - The skill name.
 * @param entries - The published experience entries.
 * @returns How many entries list the skill in their `tech`.
 */
export function countCompaniesUsingSkill(name: string, entries: readonly TechTagged[]): number {
  return filterExperienceByTech(entries, name).length;
}

/**
 * The project usage text for a skill: `Used in 1 project`, `Used in 3 projects`, or
 * `No projects yet` for 0.
 *
 * @param count - Projects that use the skill.
 * @returns The text to show.
 */
export function projectUsageLabel(count: number): string {
  if (count === 0) return "No projects yet";
  return `Used in ${count} ${count === 1 ? "project" : "projects"}`;
}

/**
 * The company usage text for a skill: `Used in 1 company`, `Used in 3 companies`, or
 * `No companies yet` for 0.
 *
 * @param count - Experience entries that use the skill.
 * @returns The text to show.
 */
export function companyUsageLabel(count: number): string {
  if (count === 0) return "No companies yet";
  return `Used in ${count} ${count === 1 ? "company" : "companies"}`;
}

/**
 * The `/projects` URL filtered to one technology.
 *
 * @param name - The skill name.
 * @returns `/projects?tech=<name, URL-encoded>`.
 */
export function techFilterHref(name: string): string {
  return `/projects?tech=${encodeURIComponent(name)}`;
}

/**
 * The `/experience` URL filtered to one technology.
 *
 * @param name - The skill name.
 * @returns `/experience?tech=<name, URL-encoded>`.
 */
export function experienceTechFilterHref(name: string): string {
  return `/experience?tech=${encodeURIComponent(name)}`;
}

/**
 * Reads the `tech` search param of `/projects` and `/experience`.
 *
 * @param value - The raw value from `searchParams` (a repeated param arrives as an array).
 * @returns `null` when the param is absent (no filter), else the first value as given; an
 *   empty string is a filter that matches nothing.
 */
export function parseTechParam(value: string | string[] | undefined): string | null {
  if (value === undefined) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}
