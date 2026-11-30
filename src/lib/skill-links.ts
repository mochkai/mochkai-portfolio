import type { Profile } from "@/lib/schemas";
import { toNameKey } from "@/lib/names";
import { SKILLS_ANCHOR } from "@/lib/skill-preview";

/** The About page search param that opens one skill's card on the skill map. */
export const SKILL_PARAM = "skill";

/**
 * The URL that opens a skill's card on the About skill map, e.g. `/about?skill=react#skills`.
 *
 * @param skillId - A skill id from `profile.skillTree`.
 * @returns The site-relative URL.
 */
export function skillMapHref(skillId: string): string {
  return `/about?${SKILL_PARAM}=${encodeURIComponent(skillId)}#${SKILLS_ANCHOR}`;
}

/**
 * Maps each skill's name key ({@link toNameKey}) to its skill map URL ({@link skillMapHref}), so
 * a technology tag whose name matches a skill can link to it. Names that match nothing are
 * simply absent.
 *
 * @param skillTree - The profile's skill tree.
 * @returns Name key to URL.
 */
export function buildSkillLinks(skillTree: Profile["skillTree"]): Map<string, string> {
  const links = new Map<string, string>();
  for (const branch of skillTree) {
    for (const skill of branch.skills) links.set(toNameKey(skill.name), skillMapHref(skill.id));
  }
  return links;
}

/**
 * Reads the skill to open from a URL's query string.
 *
 * @param search - `location.search` (with or without the leading `?`).
 * @param knownIds - The skill ids on the map; anything else is ignored.
 * @returns The skill id, or `null` when the param is absent, blank or unknown.
 */
export function readSkillParam(search: string, knownIds: ReadonlySet<string>): string | null {
  const value = new URLSearchParams(search).get(SKILL_PARAM)?.trim() ?? "";
  return knownIds.has(value) ? value : null;
}
