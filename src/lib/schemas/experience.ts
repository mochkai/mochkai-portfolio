import { z } from "zod";
import { orderSchema, refineDateRange, yearMonthSchema } from "./common";

/** Message used when `showDates` is set on an entry without real dates. */
export const SHOW_DATES_NEEDS_DATES_MESSAGE =
  "showDates needs both startDate and endDate (endDate: null when ongoing)";

/**
 * One role at one company.
 *
 * - Dates are optional: set both (`endDate: null` means the role is current, otherwise it must
 *   not be before `startDate`) only when they are real, or leave both out and give the entry an
 *   `order` (undated entries follow the dated ones).
 * - `showDates: true` publishes the month range for that role (page and API); every other entry's
 *   dates are used for ordering only and are redacted by `toPublicExperience`. It requires both
 *   dates.
 * - `featured: true` puts the role in the main quest log, open by default; the rest are grouped,
 *   as compact rows, collapsed, under "Earlier experience".
 * - `companyDescription` is a short line about the employer (for example
 *   `AI observability startup · ~300 people`) and `summary` the role in one sentence ("my main
 *   role there", the resume's line under the company), shown above the bullets. Both are
 *   optional; the earlier roles have only a `summary` so far.
 *
 * There is deliberately no location field (no PII, #37).
 */
export const experienceSchema = z
  .object({
    id: z.string().min(1),
    company: z.string().min(1),
    role: z.string().min(1),
    companyDescription: z.string().trim().min(1).optional(),
    summary: z.string().trim().min(1).optional(),
    startDate: yearMonthSchema.optional(),
    endDate: yearMonthSchema.nullable().optional(),
    showDates: z.boolean().optional(),
    featured: z.boolean().optional(),
    order: orderSchema.optional(),
    highlights: z.array(z.string().min(1)),
    tech: z.array(z.string().min(1)),
  })
  .superRefine(refineDateRange)
  .superRefine((entry, ctx) => {
    if (entry.showDates && (entry.startDate === undefined || entry.endDate === undefined)) {
      ctx.addIssue({
        code: "custom",
        message: SHOW_DATES_NEEDS_DATES_MESSAGE,
        path: ["showDates"],
      });
    }
  });

/** A list of experience entries with unique ids. */
export const experienceListSchema = z
  .array(experienceSchema)
  .refine(
    (entries) => new Set(entries.map((e) => e.id)).size === entries.length,
    "Experience ids must be unique",
  );

export type Experience = z.infer<typeof experienceSchema>;
