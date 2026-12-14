import { render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@/lib/schemas";
import { caseStudyFields, makeProject } from "../fixtures";

/** The case-study section headings, in page order. */
const CASE_STUDY_HEADINGS = [
  "Problem",
  "My role",
  "Approach",
  "Key decisions",
  "Outcome",
  "What I'd do differently",
];

/**
 * Loads the project detail page with a one-project repository and, optionally, a demo registry
 * standing in for `src/components/demos/registry.ts`.
 */
async function renderProject(project: Project, demos?: Map<string, () => React.ReactNode>) {
  vi.resetModules();
  vi.doMock("@/lib/data", () => ({
    getRepository: () => ({
      getProjectBySlug: async (slug: string) => (slug === project.slug ? project : null),
    }),
  }));
  if (demos) vi.doMock("@/components/demos/registry", () => ({ DEMO_REGISTRY: demos }));
  const { default: ProjectPage } = await import("@/app/projects/[slug]/page");
  const props = {
    params: Promise.resolve({ slug: project.slug }),
    searchParams: Promise.resolve({}),
  } as Parameters<typeof ProjectPage>[0];
  return render(await ProjectPage(props));
}

afterEach(() => {
  vi.doUnmock("@/lib/data");
  vi.doUnmock("@/components/demos/registry");
});

describe("ProjectPage without case-study fields", () => {
  it("renders the page as before: no case-study, demo or documentation sections", async () => {
    await renderProject(makeProject());
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Built with", "Links"]);
    for (const name of [...CASE_STUDY_HEADINGS, "Demo", "Documentation", "Team"]) {
      expect(screen.queryByRole("heading", { name })).toBeNull();
    }
    expect(screen.getByText("A fixture project description.")).toBeInTheDocument();
    expect(document.querySelector("details")).toBeNull();
    expect(screen.queryByTestId("project-case-study")).toBeNull();
    expect(screen.getByRole("complementary", { name: "Project details" })).not.toHaveClass(
      "lg:row-span-2",
    );
  });
});

describe("ProjectPage with a case study (#98)", () => {
  it("renders the skimmable sections in order, after the description", async () => {
    await renderProject(makeProject(caseStudyFields));
    const sections = CASE_STUDY_HEADINGS.map((name) => screen.getByRole("region", { name }));
    const description = screen.getByText("A fixture project description.");
    let previous: Element = description;
    for (const section of sections) {
      expect(previous.compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
      previous = section;
    }
    expect(
      within(screen.getByRole("region", { name: "Problem" })).getByText(
        "Support agents retyped the same form every day.",
      ),
    ).toBeInTheDocument();
  });

  it("puts the details panel after the description and before the case study (phone order)", async () => {
    await renderProject(makeProject(caseStudyFields));
    const description = screen.getByText("A fixture project description.");
    const details = screen.getByRole("complementary", { name: "Project details" });
    const problem = screen.getByRole("region", { name: "Problem" });
    const follows = (a: Element, b: Element) =>
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(follows(description, details)).toBe(true);
    expect(follows(details, problem)).toBe(true);
    expect(details).toHaveClass("lg:row-span-2");
  });

  it("shows the team in the details panel", async () => {
    await renderProject(makeProject(caseStudyFields));
    const details = screen.getByRole("complementary", { name: "Project details" });
    expect(within(details).getByRole("heading", { name: "Team" })).toBeInTheDocument();
    expect(within(details).getByText("Team of four")).toBeInTheDocument();
  });

  it("lists key decisions with their titles as headings", async () => {
    await renderProject(makeProject(caseStudyFields));
    const section = screen.getByRole("region", { name: "Key decisions" });
    const titles = within(section).getAllByRole("heading", { level: 3 });
    expect(titles.map((t) => t.textContent)).toEqual([
      "A queue over direct calls",
      "One schema for both sides",
    ]);
    expect(within(section).getByText("Retries without losing requests.")).toBeInTheDocument();
  });

  it("shows outcome numbers as stats", async () => {
    await renderProject(makeProject(caseStudyFields));
    const stats = screen.getByLabelText("Fixture Project outcome in numbers");
    expect(within(stats).getByText("Faster handling")).toBeInTheDocument();
    expect(within(stats).getByText("3x")).toBeInTheDocument();
  });

  it("puts the documentation in a closed disclosure whose summary names the sections", async () => {
    await renderProject(makeProject(caseStudyFields));
    const region = screen.getByRole("region", { name: "Documentation" });
    const details = region.querySelector("details");
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute("open");
    expect(within(region).getByText("2 sections: Architecture, Testing")).toBeInTheDocument();
    // Collapsed, but still in the document (searchable, readable without JavaScript once open).
    expect(
      within(region).getByRole("heading", { level: 3, name: "Testing", hidden: true }),
    ).toBeInTheDocument();
    expect(within(region).getByText("Load tests run nightly.")).toBeInTheDocument();
  });

  it("shows referenced media inline and leaves only the rest in the Media section", async () => {
    await renderProject(makeProject(caseStudyFields));
    const approach = screen.getByRole("region", { name: "Approach" });
    expect(within(approach).getByRole("figure", { name: "Request flow" })).toBeInTheDocument();
    const docs = screen.getByRole("region", { name: "Documentation" });
    expect(within(docs).getByText("Settings screen")).toBeInTheDocument();
    const media = screen.getByRole("region", { name: "Media" });
    expect(
      within(media)
        .getAllByRole("figure")
        .map((f) => f.getAttribute("aria-labelledby")),
    ).toEqual(["project-media-fixture-project-2-caption"]);
    expect(within(media).queryByText("Request flow")).toBeNull();
  });

  it("gives every element a unique id", async () => {
    const { container } = await renderProject(makeProject(caseStudyFields));
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("leaves the Media section out when every item is shown inline", async () => {
    await renderProject(
      makeProject({ ...caseStudyFields, media: caseStudyFields.media.slice(0, 2) }),
    );
    expect(screen.queryByRole("region", { name: "Media" })).toBeNull();
  });

  it("renders no demo while its key is not registered", async () => {
    await renderProject(makeProject(caseStudyFields));
    expect(screen.queryByRole("region", { name: "Demo" })).toBeNull();
    expect(screen.queryByText(/made-up data/)).toBeNull();
  });

  it("renders a registered demo in its labelled made-up-data frame", async () => {
    const demos = new Map([["fixture-demo", () => <p>Simulated queue</p>]]);
    await renderProject(makeProject(caseStudyFields), demos);
    const region = screen.getByRole("region", { name: "Demo" });
    const frame = within(region).getByRole("group", { name: "Simulation with made-up data" });
    expect(within(frame).getByText("Simulated queue")).toBeInTheDocument();
  });

  it("renders only the sections that are set", async () => {
    await renderProject(makeProject({ outcome: ["It shipped."] }));
    expect(screen.getByRole("region", { name: "Outcome" })).toBeInTheDocument();
    for (const name of CASE_STUDY_HEADINGS.filter((n) => n !== "Outcome")) {
      expect(screen.queryByRole("region", { name })).toBeNull();
    }
    expect(screen.queryByLabelText(/outcome in numbers/)).toBeNull();
  });
});
