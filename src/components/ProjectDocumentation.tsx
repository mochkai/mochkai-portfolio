import { CaseStudyMedia } from "@/components/CaseStudyMedia";
import { CaseStudyParagraphs } from "@/components/CaseStudyParagraphs";
import { CaseStudySection } from "@/components/CaseStudySection";
import { CARD_SURFACE } from "@/components/ui/Card";
import { caseStudyId, findMedia } from "@/lib/case-study";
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

/**
 * A project's "Documentation": the full write-up, open on the page. A project page is where a
 * reader comes for the whole story, so nothing is folded away (#87). A {@link CaseStudySection}
 * (a `<section>` named by its `<h2>`) holds a card listing the section headings, then each section
 * as a `<section>` with an `<h3>`, its paragraphs and any media it references, inline.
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
      <div className={CARD_SURFACE}>
        <p
          data-testid="documentation-contents"
          className="p-5 text-sm leading-relaxed text-muted sm:p-6"
        >
          {count}: {sections.map((section) => section.heading).join(", ")}
        </p>
        <div
          data-testid="documentation-body"
          className="relative mx-5 flex flex-col gap-12 border-t border-dashed border-line pt-6 pb-8 sm:mx-6"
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
      </div>
    </CaseStudySection>
  );
}
