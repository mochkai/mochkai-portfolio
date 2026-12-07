"use client";

import Link from "next/link";
import { useId } from "react";
import type { ChatSource } from "@/lib/chat/sources";
import { cx } from "@/lib/cx";

/** Props for {@link ChatRelated}. */
export interface ChatRelatedProps {
  /** The reply's related pages, already checked to be site-relative (see `parseChatStream`). */
  sources: readonly ChatSource[];
  /** Layout classes from the caller. */
  className?: string;
}

/**
 * The compact "Related" strip under one of mochk.ai's replies (#51, #58): one 44 px link row
 * per related page, with a small mono kind label (`project`, `experience` or `source`), the
 * page title (wrapping, never cut off) and an arrow. Rows are `next/link`s, so they navigate
 * client-side and the conversation stays. The list is named by its visible "Related" caption;
 * each link is named "<kind>: <title>".
 */
export function ChatRelated({ sources, className }: ChatRelatedProps) {
  const captionId = useId();
  if (sources.length === 0) return null;

  return (
    <div data-testid="chat-related" className={cx("max-w-xl min-w-0", className)}>
      <p id={captionId} className="mb-1.5 text-xs font-medium text-muted">
        Related
      </p>
      <ul
        aria-labelledby={captionId}
        className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface/75"
      >
        {sources.map((source) => (
          <li key={source.href}>
            <Link
              href={source.href}
              data-kind={source.kind}
              // One name in every browser: "project: Code Factory" (the visible words, in order).
              aria-label={`${source.kind}: ${source.title}`}
              className={cx(
                "group flex min-h-11 items-center gap-3 px-3 py-2 text-foreground",
                "hover:bg-neon/10 focus-visible:-outline-offset-2",
                "motion-safe:transition-colors motion-safe:duration-150 motion-safe:ease-out",
              )}
            >
              <span className="w-[12ch] shrink-0 rounded-sm border border-neon/30 px-1.5 text-center font-mono text-[0.6875rem] leading-5 text-glow">
                {source.kind}
              </span>
              <span className="min-w-0 flex-1 text-sm font-medium break-words">{source.title}</span>
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                className="size-3.5 shrink-0 text-neon group-hover:text-glow"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M5 11 11 5M6 5h5v5" />
              </svg>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
