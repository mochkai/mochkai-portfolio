import Link from "next/link";
import type { ReactNode } from "react";
import { Card } from "@/components/ui/Card";
import { Label } from "@/components/ui/Label";
import { cx } from "@/lib/cx";

/** Props for {@link HomePortal}. */
export interface HomePortalProps {
  /** Id of the portal's `<h2>`, which names the section. Must be unique site-wide. */
  headingId: string;
  /** HUD label above the heading, naming the destination's framing ("Skill map"). */
  label: string;
  /** The section heading ("Skills"). */
  title: string;
  /** Where the portal leads. */
  href: string;
  /** Visible link text, which is also the link's accessible name ("Explore the skill map"). */
  cta: string;
  /** Decorative picture above the text, such as the skill map preview. */
  media?: ReactNode;
  /** The portal's teaser content, between the heading and the link. */
  children?: ReactNode;
  className?: string;
  "data-testid"?: string;
}

/**
 * One destination on the Home "world map": an interactive slate panel (`Card`, glowing on hover
 * and focus-within) labelled by its `<h2>`, with an optional decorative picture, a HUD label,
 * teaser content and one link to the section.
 *
 * The link is stretched over the whole panel (an `::after` overlay, as on the project cards), so
 * the portal is a single 44 px+ target with no nested links, and keyboard focus draws the focus
 * ring around the whole panel. The panel is a `group/portal`, so pictures inside can react to its
 * hover and focus. Hover changes run under `motion-safe:` only.
 */
export function HomePortal({
  headingId,
  label,
  title,
  href,
  cta,
  media,
  children,
  className,
  "data-testid": testId,
}: HomePortalProps) {
  return (
    <Card
      as="section"
      interactive
      aria-labelledby={headingId}
      data-testid={testId}
      className={cx("group/portal flex min-w-0 flex-col px-5 py-5 sm:px-6 sm:py-6", className)}
    >
      {media}
      <Label as="p" rune>
        {label}
      </Label>
      <h2 id={headingId} className="mt-2 font-display text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      <div className="mt-3 flex flex-1 flex-col gap-4">{children}</div>
      <Link
        href={href}
        data-testid="portal-link"
        className={cx(
          "mt-5 inline-flex min-h-11 items-center gap-2 self-start font-display font-medium text-neon",
          "group-hover/portal:text-glow group-hover/portal:text-shadow-glow-sm",
          "motion-safe:transition-[color,text-shadow] motion-safe:duration-150 motion-safe:ease-out",
          // The link is not positioned, so its overlay covers the whole panel: one hit area,
          // and a focus ring around the panel.
          "after:absolute after:inset-0 after:z-10 after:rounded-xl after:content-['']",
          "focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-3",
          "focus-visible:after:outline-neon focus-visible:after:outline-solid",
        )}
      >
        {cta}
        <span aria-hidden="true" className="text-sm">
          ▶
        </span>
      </Link>
    </Card>
  );
}
