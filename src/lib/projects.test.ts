import { describe, expect, it } from "vitest";
import { caseStudyFields, makeProject, projectFixtures } from "../../tests/fixtures";
import { toPublicProject, toPublicProjects } from "./projects";

describe("toPublicProject", () => {
  it("omits startDate and endDate entirely and keeps every other field", () => {
    const project = makeProject({ startDate: "2024-01", endDate: "2024-06" });
    const result = toPublicProject(project);
    expect(Object.keys(result)).not.toContain("startDate");
    expect(Object.keys(result)).not.toContain("endDate");
    expect(result).toEqual({
      slug: project.slug,
      title: project.title,
      summary: project.summary,
      description: project.description,
      tech: project.tech,
      links: project.links,
      featured: project.featured,
      image: project.image,
      status: "complete",
    });
  });

  it("passes media through unchanged and leaves the key out when there are none", () => {
    const media = [
      {
        type: "image" as const,
        src: "/images/projects/fixture/screen.png",
        alt: "A screenshot",
        width: 800,
        height: 600,
        caption: "A caption",
      },
    ];
    expect(toPublicProject(makeProject({ media })).media).toEqual(media);
    expect(toPublicProject(makeProject())).not.toHaveProperty("media");
  });

  it("passes the case-study fields through and leaves out the ones that are not set (#98)", () => {
    const result = toPublicProject(makeProject(caseStudyFields));
    for (const [key, value] of Object.entries(caseStudyFields)) {
      expect(result).toHaveProperty(key, value);
    }
    const partial = toPublicProject(makeProject({ problem: ["Only a problem."] }));
    expect(partial.problem).toEqual(["Only a problem."]);
    for (const key of ["role", "team", "keyDecisions", "demo", "documentation"]) {
      expect(partial).not.toHaveProperty(key);
    }
  });

  it("marks an open-ended project as active and a finished one as complete", () => {
    expect(toPublicProject(makeProject({ endDate: null })).status).toBe("active");
    expect(toPublicProject(makeProject({ endDate: "2024-06" })).status).toBe("complete");
  });

  it("uses an explicit status and never outputs order; undated defaults to complete", () => {
    const undated = { ...makeProject(), startDate: undefined, endDate: undefined, order: 3 };
    expect(toPublicProject(undated).status).toBe("complete");
    expect(toPublicProject({ ...undated, status: "active" }).status).toBe("active");
    expect(toPublicProject({ ...makeProject({ endDate: null }), status: "complete" }).status).toBe(
      "complete",
    );
    expect(toPublicProject(undated)).not.toHaveProperty("order");
  });

  it("leaves no date string anywhere in the serialized result", () => {
    const json = JSON.stringify(
      toPublicProject(makeProject({ startDate: "2021-03", endDate: "2022-11" })),
    );
    expect(json).not.toContain("2021-03");
    expect(json).not.toContain("2022-11");
    expect(json).not.toMatch(/\b(19|20)\d{2}\b/);
  });

  it("does not mutate a frozen input", () => {
    const project = Object.freeze(makeProject());
    expect(() => toPublicProject(project)).not.toThrow();
    expect(project.startDate).toBe("2024-01");
  });
});

describe("toPublicProjects", () => {
  it("redacts every project and keeps the input order", () => {
    const result = toPublicProjects(projectFixtures);
    expect(result.map((p) => p.slug)).toEqual(projectFixtures.map((p) => p.slug));
    for (const project of result) {
      expect(project).not.toHaveProperty("startDate");
      expect(project).not.toHaveProperty("endDate");
    }
  });

  it("returns an empty list for no projects", () => {
    expect(toPublicProjects([])).toEqual([]);
  });
});
