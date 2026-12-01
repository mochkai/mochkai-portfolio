import { z } from "zod";
import { LUCID_ORIGIN } from "../embed-origins";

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

/** Text shown under every media item. */
const captionSchema = z.string().trim().min(1);

/**
 * An interactive document from a third-party viewer, loaded behind a click-to-load facade.
 * `provider` names the viewer (only `lucid` today); `src` is its embed URL, `openUrl` its full
 * viewer and `title` the iframe's accessible name.
 */
export const mediaEmbedSchema = z.object({
  type: z.literal("embed"),
  provider: z.literal("lucid"),
  src: lucidEmbedUrlSchema,
  openUrl: lucidLinkSchema,
  title: z.string().trim().min(1),
  caption: captionSchema,
});

/**
 * A screenshot or diagram image served from `public/images/`. `alt` is required (describe what
 * it shows); `width` and `height` are its intrinsic size, so the page reserves the right space.
 */
export const mediaImageSchema = z.object({
  type: z.literal("image"),
  src: mediaImageSrcSchema,
  alt: z.string().trim().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  caption: captionSchema,
});

/** One documentation item on a project page: an `embed` or an `image`. */
export const mediaItemSchema = z.discriminatedUnion("type", [mediaEmbedSchema, mediaImageSchema]);

export type MediaEmbed = z.infer<typeof mediaEmbedSchema>;
export type MediaImage = z.infer<typeof mediaImageSchema>;
export type MediaItem = z.infer<typeof mediaItemSchema>;
