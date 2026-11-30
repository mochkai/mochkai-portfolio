"use client";

import type { MouseEvent, ReactNode } from "react";
import { questAnchorId } from "@/lib/experience";
import { usePrefersReducedMotion } from "@/lib/hooks/use-prefers-reduced-motion";
import { revealQuest } from "@/lib/quest-reveal";

/** Props for {@link QuestLink}. */
export interface QuestLinkProps {
  /** The entry id of the role to open (its anchor is `questAnchorId(roleId)`). */
  roleId: string;
  children: ReactNode;
  className?: string;
  "data-testid"?: string;
  "aria-label"?: string;
}

/**
 * An in-page link to a role on the Experience page. Without JavaScript it is a plain jump to the
 * role's anchor. With it, a click opens the role with {@link revealQuest}, scrolls it to the top (smoothly unless reduced motion is on),
 * moves focus to its summary and records the hash. Modified clicks (new tab or window) are left
 * to the browser.
 */
export function QuestLink({ roleId, children, className, ...rest }: QuestLinkProps) {
  const reducedMotion = usePrefersReducedMotion();
  const anchor = questAnchorId(roleId);

  /** Opens and scrolls to the role instead of the plain jump, then records the hash. */
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    if (!revealQuest(document, anchor, { smooth: !reducedMotion, focus: true })) return;
    event.preventDefault();
    window.history.replaceState(window.history.state, "", `#${anchor}`);
  };

  return (
    <a href={`#${anchor}`} onClick={onClick} className={className} {...rest}>
      {children}
    </a>
  );
}
