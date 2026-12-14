import { CaseStudyMedia } from "@/components/CaseStudyMedia";
import { CaseStudyParagraphs } from "@/components/CaseStudyParagraphs";
import { CaseStudySection } from "@/components/CaseStudySection";
import { KeyDecisions } from "@/components/KeyDecisions";
import { StatGrid } from "@/components/ui/StatGrid";
import { StatTile } from "@/components/ui/StatTile";
import { caseStudyId, findMedia, hasCaseStudy } from "@/lib/case-study";
import { cx } from "@/lib/cx";
import type { PublicProject } from "@/lib/projects";

/** Props for {@link ProjectCaseStudy}. */
export interface ProjectCaseStudyProps {
  /** The redacted project. */
  project: PublicProject;
  /** Classes for the wrapper, e.g. its grid placement. */
  className?: string;
}

/**
 * The skimmable top of a project case study, in the page's main column under the description:
 * Problem, My role, Approach (with up to two referenced diagrams), Key decisions, Outcome (its
 * numbers as stat tiles, then the text) and What I'd do differently. Each section renders only
 * when its field is set, and nothing (not even the wrapper) renders without any, so a project
 * without them looks as it did before (#98). The team size is
 * shown in the page's details panel, not here.
 */
export function ProjectCaseStudy({ project, className }: ProjectCaseStudyProps) {
  if (!hasCaseStudy(project)) return null;
  const { slug, problem, role, approach, approachMedia, keyDecisions, outcome, outcomeStats } =
    project;
  const id = (section: string) => caseStudyId(slug, section);
  const approachFigures = findMedia(project.media, approachMedia);

  return (
    <div data-testid="project-case-study" className={cx("flex min-w-0 flex-col gap-12", className)}>
      {problem && (
        <CaseStudySection headingId={id("problem")} title="Problem" testId="case-study-problem">
          <CaseStudyParagraphs paragraphs={problem} />
        </CaseStudySection>
      )}
      {role && (
        <CaseStudySection headingId={id("role")} title="My role" testId="case-study-role">
          <CaseStudyParagraphs paragraphs={role} />
        </CaseStudySection>
      )}
      {(approach || approachFigures.length > 0) && (
        <CaseStudySection headingId={id("approach")} title="Approach" testId="case-study-approach">
          {approach && <CaseStudyParagraphs paragraphs={approach} />}
          <CaseStudyMedia slug={slug} items={approachFigures} />
        </CaseStudySection>
      )}
      {keyDecisions && (
        <CaseStudySection
          headingId={id("decisions")}
          title="Key decisions"
          testId="case-study-decisions"
        >
          <KeyDecisions decisions={keyDecisions} />
        </CaseStudySection>
      )}
      {(outcome || outcomeStats) && (
        <CaseStudySection headingId={id("outcome")} title="Outcome" testId="case-study-outcome">
          {outcomeStats && (
            <StatGrid label={`${project.title} outcome in numbers`} className="mb-5 max-w-prose">
              {outcomeStats.map((stat, index) => (
                <StatTile key={index} label={stat.label} value={stat.value} />
              ))}
            </StatGrid>
          )}
          {outcome && <CaseStudyParagraphs paragraphs={outcome} />}
        </CaseStudySection>
      )}
      {project.doDifferently && (
        <CaseStudySection
          headingId={id("differently")}
          title="What I'd do differently"
          testId="case-study-differently"
        >
          <CaseStudyParagraphs paragraphs={project.doDifferently} />
        </CaseStudySection>
      )}
    </div>
  );
}
