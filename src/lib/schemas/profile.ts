import { z } from "zod";
import { SKILL_ICON_NAMES, isSkillIconName } from "@/lib/skill-icons";
import { findSkillTreeIssues } from "@/lib/skill-tree";
import { httpUrlSchema, imageSrcSchema } from "./common";

/** A link to an external profile (GitHub, LinkedIn, ...). */
export const socialLinkSchema = z.object({
  label: z.string().min(1),
  url: httpUrlSchema,
});

/**
 * Owner-set skill ranks, from strongest to weakest. Shown as 3, 2 or 1 lit pips plus a text
 * label; never as a percentage, numeric level or years-per-skill (docs/DESIGN.md "Content and privacy").
 */
export const SKILL_RANKS = ["mastered", "proficient", "learning"] as const;

/** A skill rank: `mastered`, `proficient` or `learning` (lowercase in data). */
export const skillRankSchema = z.enum(SKILL_RANKS);

/** A skill or branch id: a lowercase slug such as `nextjs` or `ci-cd`. */
const skillIdSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Skill ids are lowercase slugs, e.g. ci-cd");

/**
 * An optional icon override: a key of `SKILL_ICONS` (`src/lib/skill-icons.ts`). Unknown names
 * fail the build with the list of known ones; leaving it out uses the icon keyed by the id.
 */
const skillIconSchema = z.string().refine(isSkillIconName, {
  error: (issue) =>
    `Unknown icon "${String(issue.input)}". Use one of: ${SKILL_ICON_NAMES.join(", ")}`,
});

/**
 * One skill in the tree, e.g.
 * `{ "id": "react", "name": "React", "rank": "mastered", "requires": ["typescript"] }`.
 * `requires` lists prerequisite skill ids in the same branch; when it is missing or empty the
 * skill hangs directly off the branch hub. `icon` optionally picks another icon (see
 * {@link skillIconSchema}).
 */
export const skillSchema = z.object({
  id: skillIdSchema,
  // Must contain a visible character; also matched against project `tech` after trimming.
  name: z.string().regex(/\S/, "Skill name must not be empty"),
  rank: skillRankSchema,
  requires: z.array(skillIdSchema).optional(),
  icon: skillIconSchema.optional(),
});

/** One branch of the tree (Front end, Back end, ...) with at least one skill; `icon` as above. */
export const skillBranchSchema = z.object({
  id: skillIdSchema,
  name: z.string().regex(/\S/, "Skill branch name must not be empty"),
  icon: skillIconSchema.optional(),
  skills: z.array(skillSchema).min(1),
});

/**
 * The whole skill tree. Besides the shape, it rejects (and so fails the build on) duplicate
 * branch or skill ids, duplicate skill names (compared case-insensitively after trimming,
 * because each name is also a `/projects?tech=` filter), a `requires` that points to an unknown
 * id, to itself or to a skill in another branch, and cycles. See {@link findSkillTreeIssues}.
 */
export const skillTreeSchema = z
  .array(skillBranchSchema)
  .min(1)
  .superRefine((tree, ctx) => {
    for (const issue of findSkillTreeIssues(tree)) {
      ctx.addIssue({ code: "custom", message: issue.message, path: issue.path });
    }
  });

/**
 * One "achievement unlocked" (Home title screen and the Experience page's Key achievements): a
 * short headline metric and what it measured, both taken from the resume, e.g. `{ "value": "40+",
 * "label": "Production serverless integrations deployed" }`. Never invented numbers, never a
 * date, duration of employment or age signal, and never a customer's name (docs/DESIGN.md "Content
 * and privacy"). `experienceId` (optional) is the id of the role in `experience.json` where it
 * was earned; the Experience page links to that role (an unknown id is shown without a link).
 */
export const achievementSchema = z.object({
  value: z.string().regex(/\S/, "Achievement value must not be empty").max(16),
  label: z.string().regex(/\S/, "Achievement label must not be empty").max(90),
  experienceId: z.string().min(1).optional(),
});

/**
 * The site owner's profile. It deliberately has no email, phone or location fields: no
 * personal contact details or whereabouts are published (docs/DESIGN.md "Content and privacy", #37).
 * Contact goes only through the `/contact` form, whose inbox lives in server-only env vars.
 * Unknown keys (such as a stray `email`) are stripped by zod, so they never reach the site.
 */
export const profileSchema = z.object({
  name: z.string().min(1),
  title: z.string().min(1),
  /** The short intro on Home, also the site's meta description. */
  bio: z.string().min(1),
  /**
   * The longer About "Backstory", one string per paragraph (#84). The About page shows `bio`
   * when it is unset or empty.
   */
  about: z.array(z.string().regex(/\S/, "About paragraphs must not be empty")).optional(),
  avatar: imageSrcSchema,
  socials: z.array(socialLinkSchema),
  skillTree: skillTreeSchema,
  /** Scoreboard "Class", e.g. `Full-stack · Backend main`. Falls back to `title` when unset. */
  characterClass: z.string().min(1).optional(),
  /** Scoreboard "Currently learning", e.g. `["LangGraph"]`. The tile is hidden when unset. */
  currentlyLearning: z.array(z.string().min(1)).optional(),
  /** Home "Achievements unlocked" (key resume metrics). The block is hidden when unset or empty. */
  achievements: z
    .array(achievementSchema)
    .max(6)
    .refine(
      (items) =>
        new Set(items.map((item) => item.label.trim().toLowerCase())).size === items.length,
      "Achievement labels must be unique",
    )
    .optional(),
});

export type SocialLink = z.infer<typeof socialLinkSchema>;
export type Achievement = z.infer<typeof achievementSchema>;
export type SkillRank = z.infer<typeof skillRankSchema>;
export type Profile = z.infer<typeof profileSchema>;
