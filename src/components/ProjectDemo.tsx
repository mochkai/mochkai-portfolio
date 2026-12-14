import { createElement, type ComponentType } from "react";
import { CaseStudySection } from "@/components/CaseStudySection";
import { DEMO_REGISTRY } from "@/components/demos/registry";
import { CARD_SURFACE } from "@/components/ui/Card";
import { caseStudyId } from "@/lib/case-study";
import { cx } from "@/lib/cx";
import type { ProjectDemoSlot } from "@/lib/schemas";

/** The label and note for each kind of demo. Both always say the data is made up. */
const DEMO_COPY: Record<ProjectDemoSlot["kind"], { label: string; note: string }> = {
  rebuild: {
    label: "Rebuild with made-up data",
    note: "Rebuilt for this page to show how it works. Every name and number in it is made up; it is not the production system.",
  },
  simulation: {
    label: "Simulation with made-up data",
    note: "A simulation made for this page to show how it works. Every name and number in it is made up; it is not the production system.",
  },
};

/** Props for {@link ProjectDemo}. */
export interface ProjectDemoProps {
  /** The project's slug, for the section's ids. */
  slug: string;
  /** The project's demo slot. */
  demo: ProjectDemoSlot;
  /** Where to look the key up. Defaults to {@link DEMO_REGISTRY}; tests pass their own. */
  registry?: ReadonlyMap<string, ComponentType>;
}

/**
 * The demo slot of a project page: the component registered under `demo.key`, inside a panel
 * that says up front it is a rebuild or simulation with made-up data (the panel is a group named
 * by that label and described by the note). Renders nothing when no component is registered.
 */
export function ProjectDemo({ slug, demo, registry = DEMO_REGISTRY }: ProjectDemoProps) {
  const Demo = registry.get(demo.key);
  if (!Demo) return null;

  const copy = DEMO_COPY[demo.kind];
  const headingId = caseStudyId(slug, "demo");
  const labelId = `${headingId}-label`;
  const noteId = `${headingId}-note`;

  return (
    <CaseStudySection headingId={headingId} title="Demo" testId="project-demo" className="mt-16">
      <div
        role="group"
        aria-labelledby={labelId}
        aria-describedby={noteId}
        className={cx(CARD_SURFACE, "p-4 sm:p-6")}
      >
        <div className="relative mb-5 flex items-start gap-3 border-b border-dashed border-line pb-4">
          {/* A beaker: a lab build, not the real thing. Decorative. */}
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mt-0.5 size-5 shrink-0 text-neon"
          >
            <path d="M9 3h6M10 3v6.5L4.5 19a1.5 1.5 0 0 0 1.3 2.2h12.4a1.5 1.5 0 0 0 1.3-2.2L14 9.5V3" />
            <path d="M7.5 15h9" />
          </svg>
          <div className="min-w-0">
            <p id={labelId} data-testid="demo-label" className="font-semibold text-foreground">
              {copy.label}
            </p>
            <p id={noteId} className="mt-1 max-w-prose text-sm leading-relaxed text-muted">
              {copy.note}
              {demo.caption && ` ${demo.caption}`}
            </p>
          </div>
        </div>
        <div className="relative min-w-0">
          {/* createElement, not <Demo />: the component comes from a static, module-level registry,
              so its identity is stable across renders (the lint rule cannot see that). */}
          {createElement(Demo)}
        </div>
      </div>
    </CaseStudySection>
  );
}
