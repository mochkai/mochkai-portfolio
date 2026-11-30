import type { Experience } from "@/lib/schemas";

/** Every public field of an entry except the dates, plus date-free derived flags. */
interface PublicExperienceBase {
  id: string;
  company: string;
  role: string;
  /** A short line about the employer, when the data has one. */
  companyDescription?: string;
  /** The role in one sentence ("my main role there"), when the data has one. */
  summary?: string;
  highlights: readonly string[];
  tech: readonly string[];
  /** Whether the role is one of the main roles (open by default), not "Earlier experience". */
  featured: boolean;
  /**
   * Whether the role is ongoing (`endDate: null`). Carries no date, range or duration, so it is
   * kept on undated entries too and may be shown as "Current".
   */
  current: boolean;
}

/** An entry whose data sets `showDates: true`: it keeps `startDate` and `endDate`. */
export interface DatedExperience extends PublicExperienceBase {
  startDate: string;
  endDate: string | null;
}

/**
 * Any other entry: `startDate` and `endDate` are absent (the keys are omitted, not `null` or
 * empty), and the type forbids setting them.
 */
export interface UndatedExperience extends PublicExperienceBase {
  startDate?: never;
  endDate?: never;
}

/** An experience entry as it may leave the server (page HTML, RSC payload, API responses). */
export type PublicExperience = DatedExperience | UndatedExperience;

/**
 * Narrows a {@link PublicExperience} to a {@link DatedExperience}.
 *
 * @param entry - A redacted entry.
 * @returns `true` when the entry kept its dates.
 */
export function isDatedExperience(entry: PublicExperience): entry is DatedExperience {
  return entry.startDate !== undefined;
}

/**
 * Redacts experience for public output. Order is kept. Only entries with `showDates: true` (and
 * real dates, which the schema requires for that flag) keep `startDate`/`endDate`; every other
 * entry has both keys removed. `order` and `showDates` are never output. Every entry gets a
 * date-free `current` flag and a `featured` boolean. The input is not mutated
 * (nested arrays are shared, not copied; repository data is deep-frozen).
 *
 * The repository keeps returning full entries so it can still order them by date; every output
 * boundary (the Experience page, `/api/experience`, Home, any future metadata or feed) must go
 * through this function.
 *
 * @param entries - Full entries from the repository, newest first.
 * @returns The redacted entries, in the same order.
 */
export function toPublicExperience(entries: readonly Experience[]): PublicExperience[] {
  return entries.map((entry): PublicExperience => {
    // An allowlist rather than "everything but the dates": a field added to the schema later
    // is not published until it is deliberately listed here, so nothing new leaks by default.
    const { id, company, role, companyDescription, summary, highlights, tech } = entry;
    const base: PublicExperienceBase = {
      id,
      company,
      role,
      // Optional text keys are left out entirely when unset, so the JSON stays minimal.
      ...(companyDescription !== undefined && { companyDescription }),
      ...(summary !== undefined && { summary }),
      highlights,
      tech,
      featured: entry.featured === true,
      current: entry.endDate === null,
    };
    const { startDate, endDate } = entry;
    if (entry.showDates !== true || startDate === undefined || endDate === undefined) return base;
    return { ...base, startDate, endDate };
  });
}

/** The Experience page's two groups. */
export interface QuestLogGroups<T> {
  /** Featured roles, in the given order: the main quest log, open by default. */
  main: T[];
  /** Every other role, in the given order: compact rows under "Earlier experience". */
  others: T[];
}

/**
 * Splits entries into the main quest log (featured roles) and "Earlier experience" (the rest), keeping
 * the given order within each group.
 *
 * @param entries - Redacted entries, newest first.
 * @returns The two groups.
 */
export function groupQuestLog<T extends Pick<PublicExperience, "featured">>(
  entries: readonly T[],
): QuestLogGroups<T> {
  return {
    main: entries.filter((entry) => entry.featured),
    others: entries.filter((entry) => !entry.featured),
  };
}

/** Prefix of every role anchor on the Experience page, so the ids stay unique site-wide. */
export const QUEST_ANCHOR_PREFIX = "quest-role-";

/**
 * The anchor id of a role on the Experience page (its list item), e.g. `quest-role-bigpanda`.
 * The Class progression sidebar and the Key achievements link to it, and a `#quest-role-…` hash
 * opens that role.
 *
 * @param id - The entry id from the content data.
 * @returns The element id.
 */
export function questAnchorId(id: string): string {
  return `${QUEST_ANCHOR_PREFIX}${id}`;
}
