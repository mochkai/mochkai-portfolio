import type { ReactNode } from "react";
import { cx } from "@/lib/cx";

/** Props for {@link CaseStudySection}. */
export interface CaseStudySectionProps {
  /** Id of the heading, unique site-wide (see `caseStudyId`). */
  headingId: string;
  /** The visible section heading, e.g. "Problem". */
  title: string;
  /** Test id for the section. */
  testId?: string;
  className?: string;
  children: ReactNode;
}

/**
 * One section of a project case study: a `<section>` named by its `<h2>` (display face, the same
 * size as the page's "Media" heading), floating on the page with no panel.
 */
export function CaseStudySection({
  headingId,
  title,
  testId,
  className,
  children,
}: CaseStudySectionProps) {
  return (
    <section aria-labelledby={headingId} data-testid={testId} className={cx("min-w-0", className)}>
      <h2 id={headingId} className="mb-4 font-display text-2xl font-semibold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}
