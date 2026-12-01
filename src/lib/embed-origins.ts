/**
 * The only third-party origin the site may frame: Lucid's embedded document viewer. It is the
 * single source for both the `frame-src` directive in `next.config.ts` and the media schema's
 * embed allow-list (`src/lib/schemas/media.ts`), so the two can never drift apart.
 */
export const LUCID_ORIGIN = "https://lucid.app";

/** Every origin allowed in `frame-src`. Add a provider here and in the media schema together. */
export const FRAME_SRC_ORIGINS: readonly string[] = [LUCID_ORIGIN];
