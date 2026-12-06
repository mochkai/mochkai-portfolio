import type { MediaEmbed } from "@/lib/schemas";

/**
 * The neutral frame around every media item: a thin grey edge and a light "paper" mat, with no
 * neon, glow or rune line, so diagrams and screenshots read as real documentation (docs/DESIGN.md
 * "Project media").
 */
export const MEDIA_FRAME =
  "relative overflow-hidden rounded-md border border-media-edge bg-media-paper text-media-ink";

/**
 * Size of an embed's frame: taller than wide on phones, so an interactive diagram has room to pan
 * and zoom, and a wide 16:10 from 640 px.
 */
export const EMBED_ASPECT = "aspect-[4/5] sm:aspect-[16/10]";

/** Display names of the embed providers, used in "provided by" notes and link labels. */
export const PROVIDER_NAMES: Record<MediaEmbed["provider"], string> = {
  lucid: "Lucid",
};
