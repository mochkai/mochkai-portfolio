"use client";

import { useEffect } from "react";
import { QuestLink } from "@/components/QuestLink";
import { Label } from "@/components/ui/Label";
import { cx } from "@/lib/cx";
import { questAnchorFromHash, revealQuest } from "@/lib/quest-reveal";

/** One level-up on the track: a role title and where it lives on the page. */
export interface ClassProgressionStep {
  /** The entry id (the role's anchor is `questAnchorId(id)`). */
  id: string;
  /** The role title, the only text shown (no company, dates or level numbers). */
  role: string;
  /** Whether the role is ongoing (a filled node). */
  current: boolean;
}

/** Props for {@link ClassProgression}. */
export interface ClassProgressionProps {
  /** Every role, newest first (the quest log's order). */
  steps: readonly ClassProgressionStep[];
  className?: string;
}

/**
 * The Experience page's "Class progression": the career as a track of level-ups, newest at the
 * top, read upward like a character's class tree (up chevrons on the line between steps). Only
 * role titles: no dates, companies, counts or level numbers (docs/DESIGN.md "Content and privacy"). A
 * `nav` landmark labelled "Class progression".
 *
 * Each step is a {@link QuestLink}: a plain jump without JavaScript; with it, a click opens the
 * role, scrolls to it and focuses it. This
 * component also opens the role named in a `#quest-role-<id>` hash, on load and on a later hash
 * change, without moving focus. The page shows the track from `lg` only (sticky beside the log);
 * it is hidden on smaller screens, where the log itself is the whole story.
 */
export function ClassProgression({ steps, className }: ClassProgressionProps) {
  // A role named in the hash (on load, or a later hash change) opens without stealing focus.
  useEffect(() => {
    const openFromHash = () => {
      const anchor = questAnchorFromHash(window.location.hash);
      if (anchor !== null) revealQuest(document, anchor, { scroll: true });
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  if (steps.length === 0) return null;

  return (
    <nav aria-label="Class progression" data-testid="class-progression" className={className}>
      <Label as="p" rune aria-hidden="true">
        Class progression
      </Label>
      <ol className="relative mt-4 before:pointer-events-none before:absolute before:top-5 before:bottom-5 before:left-[9px] before:w-px before:bg-linear-to-b before:from-neon before:via-brand/60 before:to-line before:content-['']">
        {steps.map((step, index) => (
          <li key={step.id} className="relative">
            {index > 0 && (
              /* A level-up chevron on the line, pointing up to the newer role. */
              <svg
                aria-hidden="true"
                data-testid="level-up-chevron"
                viewBox="0 0 16 16"
                className="absolute -top-2 left-0.5 size-4 bg-background text-neon"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 10l4-4 4 4" />
              </svg>
            )}
            <QuestLink
              roleId={step.id}
              data-testid="class-step"
              className="group/step flex min-h-11 items-center gap-3 rounded-md py-1.5 pr-2 text-sm leading-snug text-muted hover:text-foreground motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out"
            >
              <span
                aria-hidden="true"
                className={cx(
                  "relative mx-[5px] size-2.5 shrink-0 rotate-45 border border-neon",
                  step.current
                    ? "bg-neon shadow-glow-sm"
                    : "bg-background group-hover/step:shadow-glow-sm",
                )}
              />
              <span className={cx("min-w-0", step.current && "text-foreground")}>{step.role}</span>
            </QuestLink>
          </li>
        ))}
      </ol>
    </nav>
  );
}
