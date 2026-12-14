import { formatMonth } from "@/lib/format";
import type { Experience, Profile, Project } from "@/lib/schemas";

/**
 * Builds a valid {@link Project}, with any field overridden.
 * @param overrides Fields to replace on the default project.
 * @returns A project that passes `projectSchema` unless the overrides make it invalid.
 */
export function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    slug: "fixture-project",
    title: "Fixture Project",
    summary: "A fixture project summary.",
    description: "A fixture project description.",
    tech: ["TypeScript", "React"],
    links: { repo: "https://github.com/example/fixture", live: "https://fixture.example.com" },
    featured: false,
    image: "/images/projects/fixture.svg",
    startDate: "2024-01",
    endDate: "2024-06",
    ...overrides,
  };
}

/**
 * Builds a valid {@link Experience} entry, with any field overridden.
 * @param overrides Fields to replace on the default entry.
 * @returns An entry that passes `experienceSchema` unless the overrides make it invalid.
 */
export function makeExperience(overrides: Partial<Experience> = {}): Experience {
  return {
    id: "fixture-co",
    company: "Fixture Co",
    role: "Engineer",
    startDate: "2022-01",
    endDate: null,
    highlights: ["Shipped a fixture."],
    tech: ["Go"],
    ...overrides,
  };
}

/**
 * Builds a valid {@link Profile}, with any field overridden.
 * @param overrides Fields to replace on the default profile.
 * @returns A profile that passes `profileSchema` unless the overrides make it invalid.
 */
export function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    name: "Ada Fixture",
    title: "Software Engineer",
    bio: "Builds fixtures for tests.",
    avatar: "/images/avatar.svg",
    socials: [
      { label: "GitHub", url: "https://github.com/ada" },
      { label: "LinkedIn", url: "https://www.linkedin.com/in/ada" },
    ],
    skillTree: [
      {
        id: "frontend",
        name: "Front end",
        skills: [{ id: "typescript", name: "TypeScript", rank: "mastered" }],
      },
    ],
    characterClass: "Full-stack · Backend main",
    currentlyLearning: ["LangGraph"],
    ...overrides,
  };
}

/**
 * Three projects with distinct start dates, deliberately out of order:
 * `beta` (2023-05, featured), `alpha` (2025-02, featured), `gamma` (2024-08, not featured).
 * Sorted newest first they read alpha, gamma, beta.
 */
export const projectFixtures: Project[] = [
  makeProject({ slug: "beta", title: "Beta", featured: true, startDate: "2023-05" }),
  makeProject({
    slug: "alpha",
    title: "Alpha",
    featured: true,
    startDate: "2025-02",
    endDate: "2025-09",
  }),
  makeProject({
    slug: "gamma",
    title: "Gamma",
    featured: false,
    startDate: "2024-08",
    endDate: null,
  }),
];

/**
 * Eight roles at six companies, newest first (the repository's order), for the experience
 * redaction tests. Every entry has real dates (every month is unique, so a test can look for
 * each one), but only the four featured roles publish them (`showDates: true`):
 *
 * 1. `nova-staff` Nova Labs, ongoing (`endDate: null`), featured, dates shown
 * 2. `nova-senior` Nova Labs, featured, dates shown
 * 3. `orbit` Orbit Systems, featured, dates shown
 * 4. `pixel` Pixel Forge, featured, dates shown
 * 5. `quanta` Quanta Data
 * 6. `nova-intern` `" Nova Labs "` (padded company, an older role at a dated company)
 * 7. `relay` Relay Works
 * 8. `summit` Summit Apps
 */
export const experienceFixtures: Experience[] = [
  makeExperience({
    id: "nova-staff",
    showDates: true,
    featured: true,
    company: "Nova Labs",
    role: "Staff Engineer",
    startDate: "2024-03",
    endDate: null,
    highlights: ["Led the platform rewrite."],
    tech: ["TypeScript", "Next.js"],
  }),
  makeExperience({
    id: "nova-senior",
    showDates: true,
    featured: true,
    company: "Nova Labs",
    role: "Senior Engineer",
    startDate: "2022-05",
    endDate: "2024-02",
    highlights: ["Shipped the billing service."],
    tech: ["Go"],
  }),
  makeExperience({
    id: "orbit",
    showDates: true,
    featured: true,
    company: "Orbit Systems",
    role: "Software Engineer",
    startDate: "2020-01",
    endDate: "2022-04",
    highlights: ["Built the telemetry pipeline."],
    tech: ["Python", "Kafka"],
  }),
  makeExperience({
    id: "pixel",
    showDates: true,
    featured: true,
    company: "Pixel Forge",
    role: "Frontend Engineer",
    startDate: "2018-06",
    endDate: "2019-11",
    highlights: ["Designed the component library."],
    tech: ["React"],
  }),
  makeExperience({
    id: "quanta",
    company: "Quanta Data",
    role: "Data Engineer",
    startDate: "2016-02",
    endDate: "2018-04",
    highlights: ["Moved reporting to a warehouse."],
    tech: ["SQL"],
  }),
  makeExperience({
    id: "nova-intern",
    company: " Nova Labs ",
    role: "Engineering Intern",
    startDate: "2015-07",
    endDate: "2015-10",
    highlights: ["Wrote internal tooling."],
    tech: ["Bash"],
  }),
  makeExperience({
    id: "relay",
    company: "Relay Works",
    role: "Junior Developer",
    startDate: "2013-01",
    endDate: "2015-05",
    highlights: ["Maintained the order system."],
    tech: ["PHP"],
  }),
  makeExperience({
    id: "summit",
    company: "Summit Apps",
    role: "Web Developer",
    startDate: "2011-03",
    endDate: "2012-09",
    highlights: ["Built client websites."],
    tech: ["JavaScript"],
  }),
];

/** Ids of the {@link experienceFixtures} entries with `showDates: true` (also the featured ones). */
export const SHOWN_DATES = ["nova-staff", "nova-senior", "orbit", "pixel"];

/**
 * The test oracle for a rendered month range, e.g. `Nov 2022 – Jun 2026` (`Present` for an open
 * end): what the Experience page's dates must read, and what a page without dates must not.
 *
 * @param startDate - `YYYY-MM`.
 * @param endDate - `YYYY-MM`, or `null` for an open role.
 * @returns The range text.
 */
export function expectedDateRange(startDate: string, endDate: string | null): string {
  return `${formatMonth(startDate)} – ${endDate ? formatMonth(endDate) : "Present"}`;
}

/**
 * The case-study fields (#98) of a project, filled with made-up text, plus two media items with
 * ids (`flow`, referenced by the approach, and `screen`, referenced by the first documentation
 * section) and one without an id, which stays in the closing Media section.
 */
export const caseStudyFields = {
  media: [
    {
      type: "image",
      id: "flow",
      src: "/images/projects/fixture/flow.png",
      alt: "A request flows from the form to the queue",
      width: 800,
      height: 600,
      caption: "Request flow",
    },
    {
      type: "image",
      id: "screen",
      src: "/images/projects/fixture/screen.png",
      alt: "The settings screen",
      width: 800,
      height: 600,
      caption: "Settings screen",
    },
    {
      type: "image",
      src: "/images/projects/fixture/extra.png",
      alt: "An extra screenshot",
      width: 800,
      height: 600,
      caption: "Extra screenshot",
    },
  ],
  problem: ["Support agents retyped the same form every day."],
  role: ["I owned the back end and the rollout."],
  team: "Team of four",
  approach: ["A queue sits between the form and the workers."],
  approachMedia: ["flow"],
  keyDecisions: [
    { title: "A queue over direct calls", explanation: "Retries without losing requests." },
    { title: "One schema for both sides", explanation: "The form and the API never drift." },
  ],
  outcome: ["Agents stopped retyping forms."],
  outcomeStats: [{ value: "3x", label: "Faster handling" }],
  doDifferently: ["Add tracing from day one."],
  demo: { key: "fixture-demo", kind: "simulation", caption: "It replays a sample day." },
  documentation: [
    {
      heading: "Architecture",
      paragraphs: ["The workers scale on queue depth."],
      media: ["screen"],
    },
    {
      heading: "Testing",
      paragraphs: ["Contract tests guard the schema.", "Load tests run nightly."],
    },
  ],
} satisfies Partial<Project>;
