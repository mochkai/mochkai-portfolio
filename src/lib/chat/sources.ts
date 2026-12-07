/**
 * Related-page sources for chat replies (#58): the pages a reply points the visitor to, shown by
 * the chat UI as a compact "Related" strip under the reply.
 *
 * Sources arrive from the chatbot agent, which the site does not control, so every entry is
 * checked here before it is relayed to the browser (in the agent adapter) and again when the
 * browser reads the stream (in `parseChatStream`). Only site-relative links survive. Pure and
 * free of secrets, so the browser can reuse it.
 */

/** What a related page is: a project case study, a role on the Experience page, or any other page. */
export const CHAT_SOURCE_KINDS = ["project", "experience", "source"] as const;

/** The kind of a related page. */
export type ChatSourceKind = (typeof CHAT_SOURCE_KINDS)[number];

/** One related page: what it is, its title and its site-relative path. */
export interface ChatSource {
  kind: ChatSourceKind;
  /** Short title shown as the link text (whitespace collapsed, at most {@link CHAT_MAX_SOURCE_TITLE_CHARS}). */
  title: string;
  /** Site-relative path starting with a single `/`, e.g. `/projects/code-factory`. */
  href: string;
}

/** Most sources kept for one reply; extra valid entries are ignored. */
export const CHAT_MAX_SOURCES = 5;

/** Longest source title accepted, in characters (after collapsing whitespace). Longer ones are dropped. */
export const CHAT_MAX_SOURCE_TITLE_CHARS = 120;

/** Longest source path accepted, in characters. Longer ones are dropped. */
export const CHAT_MAX_SOURCE_HREF_CHARS = 200;

/** Placeholder origin used only to check that a path cannot leave the site. */
const CHECK_ORIGIN = "https://site.invalid";

/**
 * Tells whether a link is a safe site-relative path: it starts with exactly one `/`, has no
 * scheme, no backslash (browsers read `/\host` as `//host`), no whitespace or control
 * characters, fits {@link CHAT_MAX_SOURCE_HREF_CHARS}, and resolves to the site's own origin.
 *
 * @param href - The candidate link.
 * @returns `true` when the link can only point at a page on this site.
 */
export function isSiteRelativeHref(href: string): boolean {
  if (href.length < 1 || href.length > CHAT_MAX_SOURCE_HREF_CHARS) return false;
  if (!href.startsWith("/") || href.startsWith("//")) return false;
  // Backslashes, whitespace and control characters can all be normalised into another origin.
  if (/[\\\s\p{Cc}]/u.test(href)) return false;
  try {
    return new URL(href, CHECK_ORIGIN).origin === CHECK_ORIGIN;
  } catch {
    return false;
  }
}

/**
 * Validates one source entry.
 *
 * @param value - Anything from the agent's or the route's `sources` list.
 * @returns The clean source, or `undefined` when the entry is malformed.
 */
export function toChatSource(value: unknown): ChatSource | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const { kind, title, href } = value as Record<string, unknown>;
  if (typeof kind !== "string" || !(CHAT_SOURCE_KINDS as readonly string[]).includes(kind)) {
    return undefined;
  }
  if (typeof title !== "string" || typeof href !== "string") return undefined;
  const cleanTitle = title.replace(/\s+/g, " ").trim();
  if (cleanTitle === "" || cleanTitle.length > CHAT_MAX_SOURCE_TITLE_CHARS) return undefined;
  if (!isSiteRelativeHref(href)) return undefined;
  // Only the three known keys are kept; anything else the agent sent is dropped.
  return { kind: kind as ChatSourceKind, title: cleanTitle, href };
}

/**
 * Cleans a list of sources: drops malformed entries and non-site links silently, removes
 * duplicate paths (the first wins) and keeps at most {@link CHAT_MAX_SOURCES}.
 *
 * @param value - The raw `sources` value (anything; a non-array gives an empty list).
 * @returns The valid sources, in their original order.
 */
export function sanitizeChatSources(value: unknown): ChatSource[] {
  if (!Array.isArray(value)) return [];
  const sources: ChatSource[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (sources.length >= CHAT_MAX_SOURCES) break;
    const source = toChatSource(entry);
    if (!source || seen.has(source.href)) continue;
    seen.add(source.href);
    sources.push(source);
  }
  return sources;
}
