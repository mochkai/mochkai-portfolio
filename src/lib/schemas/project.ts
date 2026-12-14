import { z } from "zod";
import {
  HTML_ELEMENT_PATTERN,
  httpUrlSchema,
  imageSrcSchema,
  orderSchema,
  plainTextSchema,
  refineDateRange,
  slugSchema,
  yearMonthSchema,
} from "./common";
import { mediaIdSchema, mediaItemSchema, type MediaItem } from "./media";

/** Whether a project is finished (`complete`) or still being worked on (`active`). */
export const projectStatusSchema = z.enum(["complete", "active"]);

/** External links for a project. Both are optional. */
export const projectLinksSchema = z.object({
  repo: httpUrlSchema.optional(),
  live: httpUrlSchema.optional(),
});

/**
 * Case-study plain text of at most `max` characters: rejects real HTML elements but allows
 * code-like angle brackets such as `Promise<void>` (see {@link HTML_ELEMENT_PATTERN}).
 */
function caseStudyText(max: number) {
  return plainTextSchema(max, HTML_ELEMENT_PATTERN);
}

/** Longest case-study paragraph, in characters. */
export const CASE_STUDY_PARAGRAPH_MAX = 1200;

/** Most paragraphs in one top-of-page case-study section (kept short so the top skims fast). */
export const CASE_STUDY_MAX_PARAGRAPHS = 4;

/** Most paragraphs in one documentation section. */
export const DOC_SECTION_MAX_PARAGRAPHS = 12;

/** Most documentation sections per project. */
export const DOC_SECTIONS_MAX = 12;

/** Most key decisions per project (the case study asks for two or three). */
export const KEY_DECISIONS_MAX = 4;

/** Most outcome numbers per project. */
export const OUTCOME_STATS_MAX = 4;

/** Most diagrams shown with the approach. */
export const APPROACH_MEDIA_MAX = 2;

/**
 * 1 to `max` plain-text paragraphs of at most {@link CASE_STUDY_PARAGRAPH_MAX} characters each,
 * rendered as `<p>` elements in order. No Markdown or HTML.
 */
function paragraphsSchema(max: number) {
  return z.array(caseStudyText(CASE_STUDY_PARAGRAPH_MAX)).min(1).max(max);
}

/** A short top-of-page case-study section: 1 to {@link CASE_STUDY_MAX_PARAGRAPHS} paragraphs. */
export const caseStudyParagraphsSchema = paragraphsSchema(CASE_STUDY_MAX_PARAGRAPHS);

/** One trade-off: a short `title` and the `explanation` (one plain-text paragraph) of why. */
export const keyDecisionSchema = z.object({
  title: caseStudyText(120),
  explanation: caseStudyText(CASE_STUDY_PARAGRAPH_MAX),
});

/** A number from the outcome, e.g. `{ "value": "40%", "label": "Faster onboarding" }`. Real only. */
export const outcomeStatSchema = z.object({
  value: caseStudyText(16),
  label: caseStudyText(60),
});

/**
 * The demo slot: `key` names a component in the demo registry (`src/components/demos/registry.ts`);
 * nothing renders while no component is registered under it. `kind` says what it is (a `rebuild`
 * or a `simulation`, always with made-up data, and labelled so); `caption` is an optional line
 * about what it shows.
 */
export const projectDemoSchema = z.object({
  key: slugSchema,
  kind: z.enum(["rebuild", "simulation"]),
  caption: caseStudyText(200).optional(),
});

/**
 * One section of a project's "Documentation": a `heading` and its plain-text `paragraphs`, then
 * optionally the project `media` items it references by `id`, shown in that order after the text.
 */
export const docSectionSchema = z.object({
  heading: caseStudyText(100),
  paragraphs: paragraphsSchema(DOC_SECTION_MAX_PARAGRAPHS),
  media: z.array(mediaIdSchema).min(1).optional(),
});

/** A media reference from a case-study section, with the path it was found at. */
interface MediaReference {
  id: string;
  path: (string | number)[];
}

/** Every media reference in a project's case study (`approachMedia`, documentation `media`). */
function mediaReferences(project: {
  approachMedia?: readonly string[];
  documentation?: readonly { media?: readonly string[] }[];
}): MediaReference[] {
  const refs: MediaReference[] = (project.approachMedia ?? []).map((id, index) => ({
    id,
    path: ["approachMedia", index],
  }));
  project.documentation?.forEach((section, sectionIndex) =>
    section.media?.forEach((id, index) =>
      refs.push({ id, path: ["documentation", sectionIndex, "media", index] }),
    ),
  );
  return refs;
}

/**
 * Checks the media ids and references of a project: ids are unique within its `media`, and every
 * reference names an existing item and is used once (an item renders in one place only, so its
 * element ids stay unique).
 */
function refineMediaReferences(
  project: { media?: readonly MediaItem[] } & Parameters<typeof mediaReferences>[0],
  ctx: z.RefinementCtx,
): void {
  const ids = new Set<string>();
  project.media?.forEach((item, index) => {
    if (item.id === undefined) return;
    if (ids.has(item.id)) {
      ctx.addIssue({
        code: "custom",
        message: `Duplicate media id "${item.id}"`,
        path: ["media", index, "id"],
      });
    }
    ids.add(item.id);
  });
  const used = new Set<string>();
  for (const ref of mediaReferences(project)) {
    if (!ids.has(ref.id)) {
      ctx.addIssue({
        code: "custom",
        message: `No media item has the id "${ref.id}"`,
        path: ref.path,
      });
    } else if (used.has(ref.id)) {
      ctx.addIssue({
        code: "custom",
        message: `Media "${ref.id}" is already shown elsewhere on the page`,
        path: ref.path,
      });
    }
    used.add(ref.id);
  }
}

/**
 * A portfolio project. Dates are optional and only for real, known dates (set both, with
 * `endDate: null` for an ongoing project, or neither). `order` (1 first) places undated projects,
 * which follow any dated ones. `status` says whether it is complete or active; without it, the
 * status comes from `endDate` (`null` is active, anything else complete). `media` is an optional,
 * non-empty list of documentation items (Lucid embeds, screenshots) shown in the page's media
 * section, in order.
 *
 * The case-study fields are all optional and plain text (#98); the page renders each section only
 * when it is present, in this order: `problem` (who had it and why it mattered), `role` and
 * `team` (what the owner did, and the team size), `approach` with up to two `approachMedia`
 * diagrams, `keyDecisions` (trade-offs), `outcome` with `outcomeStats` (numbers), `doDifferently`,
 * the `demo` slot, then `documentation` (the deeper write-up, collapsed by default). Media
 * referenced by id show where they are referenced instead of in the closing media section.
 */
export const projectSchema = z
  .object({
    slug: slugSchema,
    title: z.string().min(1),
    summary: z.string().min(1),
    description: z.string().min(1),
    tech: z.array(z.string().min(1)),
    links: projectLinksSchema,
    featured: z.boolean(),
    image: imageSrcSchema,
    startDate: yearMonthSchema.optional(),
    endDate: yearMonthSchema.nullable().optional(),
    order: orderSchema.optional(),
    status: projectStatusSchema.optional(),
    media: z.array(mediaItemSchema).min(1).optional(),
    problem: caseStudyParagraphsSchema.optional(),
    role: caseStudyParagraphsSchema.optional(),
    team: caseStudyText(80).optional(),
    approach: caseStudyParagraphsSchema.optional(),
    approachMedia: z.array(mediaIdSchema).min(1).max(APPROACH_MEDIA_MAX).optional(),
    keyDecisions: z.array(keyDecisionSchema).min(1).max(KEY_DECISIONS_MAX).optional(),
    outcome: caseStudyParagraphsSchema.optional(),
    outcomeStats: z.array(outcomeStatSchema).min(1).max(OUTCOME_STATS_MAX).optional(),
    doDifferently: caseStudyParagraphsSchema.optional(),
    demo: projectDemoSchema.optional(),
    documentation: z.array(docSectionSchema).min(1).max(DOC_SECTIONS_MAX).optional(),
  })
  .superRefine((project, ctx) => {
    refineDateRange(project, ctx);
    refineMediaReferences(project, ctx);
  });

/** A list of projects with unique slugs. */
export const projectListSchema = z
  .array(projectSchema)
  .refine(
    (projects) => new Set(projects.map((p) => p.slug)).size === projects.length,
    "Project slugs must be unique",
  );

export type ProjectLinks = z.infer<typeof projectLinksSchema>;
export type Project = z.infer<typeof projectSchema>;
export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type KeyDecision = z.infer<typeof keyDecisionSchema>;
export type OutcomeStat = z.infer<typeof outcomeStatSchema>;
export type ProjectDemoSlot = z.infer<typeof projectDemoSchema>;
export type DocSection = z.infer<typeof docSectionSchema>;
