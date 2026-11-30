import { QUEST_ANCHOR_PREFIX } from "@/lib/experience";

/** The attribute that marks the quest log's root list; roles are only looked up inside it. */
export const QUEST_LOG_ATTRIBUTE = "data-quest-log";

/** Options for {@link revealQuest}. */
export interface RevealQuestOptions {
  /** Scroll the role to the top of the viewport (default `true`). */
  scroll?: boolean;
  /** Animate the scroll; pass `false` under reduced motion (default `false`). */
  smooth?: boolean;
  /** Move keyboard focus to the role's summary (default `false`). */
  focus?: boolean;
}

/**
 * Opens a role on the Experience page and brings it into view. The role is looked up inside the
 * quest log root (`[data-quest-log]`) only, so an element elsewhere that happens to share the id
 * is never opened or scrolled to. It opens the role's disclosure (if it has one), then
 * optionally scrolls it to the top (its scroll margin clears the sticky header) and focuses its
 * summary, or the role itself when it has no disclosure, without a second scroll.
 *
 * @param doc - The document to search.
 * @param anchorId - The role's anchor id (`questAnchorId`).
 * @param options - Scroll, smooth scroll and focus.
 * @returns `true` when the role was found in the quest log.
 */
export function revealQuest(
  doc: Document,
  anchorId: string,
  { scroll = true, smooth = false, focus = false }: RevealQuestOptions = {},
): boolean {
  const item = [...doc.querySelectorAll(`[${QUEST_LOG_ATTRIBUTE}] li[id]`)].find(
    (element) => element.id === anchorId,
  );
  if (!(item instanceof HTMLElement)) return false;
  const details = item.querySelector("details");
  if (details) details.open = true;
  if (scroll) item.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
  if (focus) {
    // A role without a disclosure (an earlier role with nothing to expand) takes focus itself.
    const target = details?.querySelector("summary") ?? item;
    target.focus({ preventScroll: true });
  }
  return true;
}

/**
 * The role anchor in a URL hash, if it names one.
 *
 * @param hash - `location.hash`, e.g. `#quest-role-bigpanda`.
 * @returns The anchor id without `#`, or `null` for any other hash.
 */
export function questAnchorFromHash(hash: string): string | null {
  let id: string;
  try {
    id = decodeURIComponent(hash.replace(/^#/, ""));
  } catch {
    return null; // A malformed escape is not one of ours.
  }
  return id.startsWith(QUEST_ANCHOR_PREFIX) && id.length > QUEST_ANCHOR_PREFIX.length ? id : null;
}
