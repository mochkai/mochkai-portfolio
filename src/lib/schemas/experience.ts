import { z } from "zod";
import { orderSchema, refineDateRange, yearMonthSchema } from "./common";

/**
 * One role at one company. Dates are optional: set both (`endDate: null` means the role is
 * current, otherwise it must not be before `startDate`) only when they are real, or leave both
 * out and give the entry an `order` (undated entries follow the dated ones). Dates are used for
 * ordering only and are redacted from every output by `toPublicExperience`. There is
 * deliberately no location field (no PII, #37).
 */
export const experienceSchema = z
  .object({
    id: z.string().min(1),
    company: z.string().min(1),
    role: z.string().min(1),
    startDate: yearMonthSchema.optional(),
    endDate: yearMonthSchema.nullable().optional(),
    order: orderSchema.optional(),
    highlights: z.array(z.string().min(1)),
    tech: z.array(z.string().min(1)),
  })
  .superRefine(refineDateRange);

/** A list of experience entries with unique ids. */
export const experienceListSchema = z
  .array(experienceSchema)
  .refine(
    (entries) => new Set(entries.map((e) => e.id)).size === entries.length,
    "Experience ids must be unique",
  );

export type Experience = z.infer<typeof experienceSchema>;
