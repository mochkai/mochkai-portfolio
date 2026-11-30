import { z } from "zod";

/** A calendar month in `YYYY-MM` form, e.g. `2024-03`. Sorts correctly as a string. */
export const yearMonthSchema = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expected a month in YYYY-MM format");

/**
 * An absolute `http:` or `https:` URL. Rejects `javascript:`, `data:`, `ftp:` and other
 * schemes, since these values are rendered as links and served to API consumers.
 */
export const httpUrlSchema = z.url({
  protocol: /^https?$/,
  error: "Expected an http or https URL",
});

/**
 * A site-relative path such as `/images/x.svg`. Rejects protocol-relative `//host/...`
 * (and `/\host`, which browsers treat the same way), which would load from another origin.
 */
export const sitePathSchema = z
  .string()
  .regex(/^\/(?![/\\])/, "Expected a site-relative path starting with a single '/'");

/**
 * An image reference. Only site-relative paths for now, because `next/image` rejects remote
 * hosts that are not listed in `images.remotePatterns`. When a CMS adapter lands, add its
 * asset host to `remotePatterns` in `next.config.ts` and widen this to
 * `z.union([sitePathSchema, httpUrlSchema])`.
 */
export const imageSrcSchema = sitePathSchema;

/** URL-safe identifier used in routes, e.g. `my-project`. */
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Expected a lowercase, hyphenated slug");

/** Message used when an entry ends before it starts. */
export const END_BEFORE_START_MESSAGE = "endDate must not be before startDate";

/** Message used when only one of `startDate` and `endDate` is set. */
export const DATES_TOGETHER_MESSAGE =
  "Set startDate and endDate together (endDate: null when ongoing), or leave both out";

/**
 * Optional explicit position, `1` first. Orders entries that have no dates (they follow the
 * dated ones) and breaks ties between entries with the same start month. See
 * `sortForDisplay` in `src/lib/data/repository.ts`.
 */
export const orderSchema = z.number().int().positive();

/** The optional date fields shared by projects and experience. */
export interface OptionalDateRange {
  startDate?: string;
  endDate?: string | null;
}

/**
 * True when the dates are either both absent (an undated entry), or both present with
 * `endDate` open (`null`) or not earlier than `startDate`. `YYYY-MM` strings compare
 * chronologically as plain strings.
 */
export function isValidDateRange({ startDate, endDate }: OptionalDateRange): boolean {
  if (startDate === undefined || endDate === undefined) {
    return startDate === undefined && endDate === undefined;
  }
  return endDate === null || endDate >= startDate;
}

/**
 * Adds the date-range issue, if any, to a zod refinement context: {@link DATES_TOGETHER_MESSAGE}
 * when only one date is set, {@link END_BEFORE_START_MESSAGE} when the range runs backwards.
 * Both are reported on `endDate`.
 *
 * @param value - The entry's dates.
 * @param ctx - The `superRefine` context.
 */
export function refineDateRange(value: OptionalDateRange, ctx: z.RefinementCtx): void {
  if (isValidDateRange(value)) return;
  const together = value.startDate === undefined || value.endDate === undefined;
  ctx.addIssue({
    code: "custom",
    message: together ? DATES_TOGETHER_MESSAGE : END_BEFORE_START_MESSAGE,
    path: ["endDate"],
  });
}
