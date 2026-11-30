import type { Experience, Profile, Project } from "@/lib/schemas";

/** Filters accepted by {@link PortfolioRepository.getProjects}. */
export interface GetProjectsOptions {
  /** When set, return only projects whose `featured` flag matches. */
  featured?: boolean;
}

/**
 * Read-only access to portfolio content, independent of where it is stored.
 *
 * Pages and API routes depend only on this interface. Each adapter (local JSON today,
 * a headless CMS or a separate content API later) implements it and must validate what
 * it returns against the schemas in `@/lib/schemas`.
 */
export interface PortfolioRepository {
  /** Returns the site owner's profile. */
  getProfile(): Promise<Profile>;
  /** Returns projects in display order (see {@link sortForDisplay}), optionally filtered. */
  getProjects(options?: GetProjectsOptions): Promise<Project[]>;
  /** Returns one project, or `null` when no project has that slug. */
  getProjectBySlug(slug: string): Promise<Project | null>;
  /** Returns work experience in display order: dated roles newest first, then by `order`. */
  getExperience(): Promise<Experience[]>;
}

/** The fields {@link sortForDisplay} orders by. */
export interface Sortable {
  startDate?: string;
  order?: number;
}

/**
 * Sorts items for display without mutating the input: dated items first, newest `startDate`
 * (YYYY-MM) first; then undated items. Within the same start month, and among undated items,
 * a lower `order` comes first and items without an `order` go last. Otherwise the input order
 * is kept (the sort is stable).
 *
 * @param items - Projects or experience entries.
 * @returns A new, sorted array.
 */
export function sortForDisplay<T extends Sortable>(items: readonly T[]): T[] {
  const byOrder = (a: T, b: T) => {
    if (a.order === b.order) return 0;
    if (a.order === undefined) return 1;
    if (b.order === undefined) return -1;
    return a.order - b.order;
  };
  return [...items].sort((a, b) => {
    if (a.startDate !== undefined && b.startDate !== undefined) {
      return b.startDate.localeCompare(a.startDate) || byOrder(a, b);
    }
    if (a.startDate !== undefined) return -1;
    if (b.startDate !== undefined) return 1;
    return byOrder(a, b);
  });
}

/**
 * Recursively freezes `value` in place and returns it, so memoized content shared across
 * requests cannot be changed by callers. Mutation then throws in strict-mode code.
 */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
