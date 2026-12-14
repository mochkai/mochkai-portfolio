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

/**
 * Matches anything that looks like an HTML tag (`<b>`, `</p>`, `<!-- -->`). Content text is
 * rendered as plain text and never parsed, so text containing a tag is rejected: nobody should
 * write markup expecting it to render.
 */
export const HTML_TAG_PATTERN = /<\/?[a-z!][^>]*>/i;

/** Message used when content text contains something that looks like HTML. */
export const PLAIN_TEXT_MESSAGE = "Plain text only, no HTML";

/** HTML element names {@link HTML_ELEMENT_PATTERN} looks for. */
const HTML_ELEMENT_NAMES = [
  "a",
  "abbr",
  "address",
  "area",
  "article",
  "aside",
  "audio",
  "b",
  "base",
  "bdi",
  "bdo",
  "blockquote",
  "body",
  "br",
  "button",
  "canvas",
  "caption",
  "cite",
  "code",
  "col",
  "colgroup",
  "data",
  "datalist",
  "dd",
  "del",
  "details",
  "dfn",
  "dialog",
  "div",
  "dl",
  "dt",
  "em",
  "embed",
  "fieldset",
  "figcaption",
  "figure",
  "font",
  "footer",
  "form",
  "frame",
  "frameset",
  "h[1-6]",
  "head",
  "header",
  "hr",
  "html",
  "i",
  "iframe",
  "img",
  "input",
  "ins",
  "kbd",
  "label",
  "legend",
  "li",
  "link",
  "main",
  "map",
  "mark",
  "marquee",
  "math",
  "menu",
  "meta",
  "meter",
  "nav",
  "noscript",
  "object",
  "ol",
  "optgroup",
  "option",
  "output",
  "p",
  "param",
  "picture",
  "pre",
  "progress",
  "q",
  "rp",
  "rt",
  "ruby",
  "s",
  "samp",
  "script",
  "section",
  "select",
  "slot",
  "small",
  "source",
  "span",
  "strong",
  "style",
  "sub",
  "summary",
  "sup",
  "svg",
  "table",
  "tbody",
  "td",
  "template",
  "textarea",
  "tfoot",
  "th",
  "thead",
  "time",
  "title",
  "tr",
  "track",
  "u",
  "ul",
  "var",
  "video",
  "wbr",
];

/**
 * Matches the start of a real HTML element (`<b>`, `</p>`, `<img src=x`, `<br/>`), a comment or a
 * doctype, but not other angle-bracket text such as `Promise<void>`, `<slug>` or `a < b`. Used
 * for case-study text, where code-like notation is normal prose. An element name only counts when
 * a space, `/` or `>` follows it, so even an unclosed `<script src=...` is caught.
 */
export const HTML_ELEMENT_PATTERN = new RegExp(
  `<(?:!--|!doctype|/?(?:${HTML_ELEMENT_NAMES.join("|")})(?=[\\s/>]))`,
  "i",
);

/**
 * Trimmed, non-empty plain text of at most `max` characters that does not match `htmlPattern`.
 * Rendered as text, never parsed as Markdown or HTML.
 *
 * @param max - Longest allowed text, in characters (after trimming).
 * @param htmlPattern - What counts as HTML. Defaults to the strict {@link HTML_TAG_PATTERN} (any
 *   tag-like text); case-study text passes {@link HTML_ELEMENT_PATTERN}.
 * @returns The zod schema.
 */
export function plainTextSchema(max: number, htmlPattern: RegExp = HTML_TAG_PATTERN) {
  return z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((text) => !htmlPattern.test(text), PLAIN_TEXT_MESSAGE);
}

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
