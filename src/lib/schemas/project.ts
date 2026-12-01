import { z } from "zod";
import {
  httpUrlSchema,
  imageSrcSchema,
  orderSchema,
  refineDateRange,
  slugSchema,
  yearMonthSchema,
} from "./common";
import { mediaItemSchema } from "./media";

/** Whether a project is finished (`complete`) or still being worked on (`active`). */
export const projectStatusSchema = z.enum(["complete", "active"]);

/** External links for a project. Both are optional. */
export const projectLinksSchema = z.object({
  repo: httpUrlSchema.optional(),
  live: httpUrlSchema.optional(),
});

/**
 * A portfolio project. Dates are optional and only for real, known dates (set both, with
 * `endDate: null` for an ongoing project, or neither). `order` (1 first) places undated projects,
 * which follow any dated ones. `status` says whether it is complete or active; without it, the
 * status comes from `endDate` (`null` is active, anything else complete). `media` is an optional,
 * non-empty list of documentation items (Lucid embeds, screenshots) shown in the page's media
 * section, in order.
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
  })
  .superRefine(refineDateRange);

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
