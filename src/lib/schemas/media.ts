import { z } from "zod";
import { LUCID_ORIGIN } from "../embed-origins";
import { plainTextSchema, slugSchema } from "./common";

/** Escapes RegExp metacharacters so an origin matches literally. */
const LUCID = LUCID_ORIGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A lowercase or uppercase UUID, as Lucid uses for document ids. */
const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/**
 * Lucid's embedded viewer for one document: exactly `https://lucid.app/documents/embedded/<uuid>`,
 * with no query, fragment, port or credentials. It is the iframe `src`, and `frame-src` in
 * `next.config.ts` allows only this origin.
 */
export const lucidEmbedUrlSchema = z
  .string()
  .regex(
    new RegExp(`^${LUCID}/documents/embedded/${UUID}$`),
    "Expected https://lucid.app/documents/embedded/<document id>",
  );

/**
 * A link that opens a document in Lucid's full viewer: any `https://lucid.app/...` path. The
 * regex leaves no room for credentials (`user@`), a port or another host; `z.url` then checks it
 * parses as a URL.
 */
export const lucidLinkSchema = z
  .string()
  .regex(new RegExp(`^${LUCID}/[^\\s@]*$`), "Expected an https://lucid.app/ link")
  .pipe(z.url({ protocol: /^https$/, hostname: /^lucid\.app$/ }));

/**
 * A local image under `/images/`, e.g. `/images/projects/x/diagram.png`. No other origin, no
 * `..` segments, no query string.
 */
export const mediaImageSrcSchema = z
  .string()
  .regex(/^\/images\/[A-Za-z0-9_-][A-Za-z0-9._/-]*$/, "Expected a local /images/... path")
  .refine((path) => !path.split("/").includes(".."), "Expected a path without '..' segments");

/**
 * Optional id for a media item, unique within its project (a lowercase, hyphenated slug such as
 * `architecture`). A project's case-study sections (`approachMedia`, a documentation section's
 * `media`) reference items by it, which shows them inline there instead of in the closing
 * "Media" section.
 */
export const mediaIdSchema = slugSchema;

/** Text shown under every media item. */
const captionSchema = z.string().trim().min(1);

/** Longest explanation paragraph, in characters. */
export const MEDIA_PARAGRAPH_MAX = 1200;

/** Most explanation paragraphs per item. */
export const MEDIA_DESCRIPTION_MAX_PARAGRAPHS = 8;

/**
 * Optional explanation rendered after an item as body text: 1 to
 * {@link MEDIA_DESCRIPTION_MAX_PARAGRAPHS} plain-text paragraphs of at most
 * {@link MEDIA_PARAGRAPH_MAX} characters. Plain text only: it is rendered as text (never parsed),
 * and anything that looks like an HTML tag is rejected so nobody writes markup expecting it to
 * render.
 */
export const mediaDescriptionSchema = z
  .array(plainTextSchema(MEDIA_PARAGRAPH_MAX))
  .min(1)
  .max(MEDIA_DESCRIPTION_MAX_PARAGRAPHS);

/**
 * An interactive document from a third-party viewer, loaded behind a click-to-load facade.
 * `provider` names the viewer (only `lucid` today); `src` is its embed URL, `openUrl` its full
 * viewer and `title` the iframe's accessible name. `id` (optional) lets a case-study section
 * reference it; `description` is optional explanation text.
 */
export const mediaEmbedSchema = z.object({
  type: z.literal("embed"),
  id: mediaIdSchema.optional(),
  provider: z.literal("lucid"),
  src: lucidEmbedUrlSchema,
  openUrl: lucidLinkSchema,
  title: z.string().trim().min(1),
  caption: captionSchema,
  description: mediaDescriptionSchema.optional(),
});

/**
 * A screenshot or diagram image served from `public/images/`. `alt` is required (describe what
 * it shows); `width` and `height` are its intrinsic size, so the page reserves the right space
 * and the viewer knows the image's extent. `id` (optional) lets a case-study section reference it;
 * `description` is optional explanation text.
 */
export const mediaImageSchema = z.object({
  type: z.literal("image"),
  id: mediaIdSchema.optional(),
  src: mediaImageSrcSchema,
  alt: z.string().trim().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  caption: captionSchema,
  description: mediaDescriptionSchema.optional(),
});

/** One documentation item on a project page: an `embed` or an `image`. */
export const mediaItemSchema = z.discriminatedUnion("type", [mediaEmbedSchema, mediaImageSchema]);

export type MediaEmbed = z.infer<typeof mediaEmbedSchema>;
export type MediaImage = z.infer<typeof mediaImageSchema>;
export type MediaItem = z.infer<typeof mediaItemSchema>;
