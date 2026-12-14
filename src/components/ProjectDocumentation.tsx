import { CaseStudyMedia } from "@/components/CaseStudyMedia";
import { CaseStudyParagraphs } from "@/components/CaseStudyParagraphs";
import { CaseStudySection } from "@/components/CaseStudySection";
import { CARD_INTERACTIVE, CARD_SURFACE } from "@/components/ui/Card";
import { caseStudyId, findMedia } from "@/lib/case-study";
import { cx } from "@/lib/cx";
import type { DocSection, MediaItem } from "@/lib/schemas";

/** Props for {@link ProjectDocumentation}. */
export interface ProjectDocumentationProps {
  /** The project's slug, for the ids. */
  slug: string;
  /** The documentation sections, in order. Nothing renders for an empty list. */
  sections: readonly DocSection[];
  /** The project's media list, which sections reference by id. */
  media?: readonly MediaItem[];
}

/** The disclosure's chevron: points right when closed, down when open (turns only under motion-safe). */
function DisclosureMarker() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="mt-1 size-5 shrink-0 text-neon group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out"
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  );
}

/**
 * A project's "Documentation": the deeper write-up, on the same page but out of the way of a quick
 * skim. A {@link CaseStudySection} (a `<section>` named by its `<h2>`) holds one native `<details>` disclosure (works without
 * JavaScript, toggles with Enter or Space, closed by default; the browser's find-in-page still
 * reaches the text). The summary lists the section headings, so a reader sees what is inside
 * before opening it. Each section is a `<section>` with an `<h3>`, its paragraphs and any media
 * it references, inline.
 */
export function ProjectDocumentation({ slug, sections, media }: ProjectDocumentationProps) {
  if (sections.length === 0) return null;
  const headingId = caseStudyId(slug, "documentation");
  const count = sections.length === 1 ? "1 section" : `${sections.length} sections`;

  return (
    <CaseStudySection
      headingId={headingId}
      title="Documentation"
      testId="project-documentation"
      className="mt-16"
    >
      <details
        data-testid="documentation-disclosure"
        className={cx(CARD_SURFACE, CARD_INTERACTIVE, "group")}
      >
        <summary className="relative flex cursor-pointer list-none items-start gap-4 rounded-xl p-5 sm:p-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 break-words">
            <span className="block font-display text-lg font-semibold text-foreground">
              Read the full write-up
            </span>
            <span className="mt-1 block text-sm leading-relaxed text-muted">
              {count}: {sections.map((section) => section.heading).join(", ")}
            </span>
          </span>
          <DisclosureMarker />
        </summary>
        <div
          data-testid="documentation-body"
          className="relative mx-5 flex flex-col gap-12 border-t border-dashed border-line pt-6 pb-8 motion-safe:group-open:animate-chapter-reveal sm:mx-6"
        >
          {sections.map((section, index) => {
            const sectionId = caseStudyId(slug, `doc-${index}`);
            return (
              <section key={index} aria-labelledby={sectionId} className="min-w-0">
                <h3
                  id={sectionId}
                  className="mb-3 font-display text-xl font-semibold tracking-tight break-words text-foreground"
                >
                  {section.heading}
                </h3>
                <CaseStudyParagraphs paragraphs={section.paragraphs} />
                <CaseStudyMedia slug={slug} items={findMedia(media, section.media)} />
              </section>
            );
          })}
        </div>
      </details>
    </CaseStudySection>
  );
}
