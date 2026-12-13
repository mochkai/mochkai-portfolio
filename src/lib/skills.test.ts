import { describe, expect, it } from "vitest";
import { makeExperience, makeProject } from "../../tests/fixtures";
import {
  RANK_PIPS,
  companyUsageLabel,
  countCompaniesUsingSkill,
  countProjectsUsingSkill,
  experienceTechFilterHref,
  experienceUsesTech,
  filterExperienceByTech,
  filterProjectsByTech,
  parseTechParam,
  projectUsageLabel,
  projectUsesTech,
  rankLabel,
  techFilterHref,
} from "./skills";

const projects = [
  makeProject({ slug: "a", tech: ["React", "TypeScript"] }),
  makeProject({ slug: "b", tech: [" react ", "Go"] }),
  makeProject({ slug: "c", tech: ["Next.js"] }),
];

describe("rank helpers", () => {
  it("lights 3, 2 and 1 pips and capitalises the label", () => {
    expect(RANK_PIPS).toEqual({ mastered: 3, proficient: 2, learning: 1 });
    expect(rankLabel("mastered")).toBe("Mastered");
    expect(rankLabel("proficient")).toBe("Proficient");
    expect(rankLabel("learning")).toBe("Learning");
  });
});

describe("projectUsesTech", () => {
  it("matches case-insensitively after trimming", () => {
    expect(projectUsesTech(projects[1], "React")).toBe(true);
    expect(projectUsesTech(projects[0], "  REACT")).toBe(true);
    expect(projectUsesTech(projects[2], "next.JS ")).toBe(true);
  });

  it("does not match partial names or a blank name", () => {
    expect(projectUsesTech(projects[2], "Next")).toBe(false);
    expect(projectUsesTech(projects[0], "")).toBe(false);
    expect(projectUsesTech(projects[0], "   ")).toBe(false);
  });
});

describe("countProjectsUsingSkill", () => {
  it("counts 0, 1 and several projects", () => {
    expect(countProjectsUsingSkill("Rust", projects)).toBe(0);
    expect(countProjectsUsingSkill("Go", projects)).toBe(1);
    expect(countProjectsUsingSkill("react", projects)).toBe(2);
    expect(countProjectsUsingSkill("React", [])).toBe(0);
  });
});

describe("filterProjectsByTech", () => {
  it("keeps the matching projects in order", () => {
    expect(filterProjectsByTech(projects, "React").map((p) => p.slug)).toEqual(["a", "b"]);
    expect(filterProjectsByTech(projects, "Unknown")).toEqual([]);
    expect(filterProjectsByTech(projects, "")).toEqual([]);
  });
});

describe("projectUsageLabel", () => {
  it("says no projects for 0 and uses the singular for 1", () => {
    expect(projectUsageLabel(0)).toBe("No projects yet");
    expect(projectUsageLabel(1)).toBe("Used in 1 project");
    expect(projectUsageLabel(4)).toBe("Used in 4 projects");
  });
});

describe("companyUsageLabel", () => {
  it("says no companies for 0 and uses the singular for 1", () => {
    expect(companyUsageLabel(0)).toBe("No companies yet");
    expect(companyUsageLabel(1)).toBe("Used in 1 company");
    expect(companyUsageLabel(3)).toBe("Used in 3 companies");
  });
});

describe("experience tech matching", () => {
  const entries = [
    makeExperience({ id: "a", tech: ["React", "TypeScript"] }),
    makeExperience({ id: "b", tech: [" react ", "Go"] }),
    makeExperience({ id: "c", tech: ["Next.js"] }),
  ];

  it("matches like projectUsesTech: case-insensitive, trimmed, whole names only", () => {
    expect(experienceUsesTech(entries[1], "REACT")).toBe(true);
    expect(experienceUsesTech(entries[2], "next.js ")).toBe(true);
    expect(experienceUsesTech(entries[2], "Next")).toBe(false);
    expect(experienceUsesTech(entries[0], "  ")).toBe(false);
  });

  it("filters in order and counts companies", () => {
    expect(filterExperienceByTech(entries, "react").map((e) => e.id)).toEqual(["a", "b"]);
    expect(filterExperienceByTech(entries, "")).toEqual([]);
    expect(countCompaniesUsingSkill("React", entries)).toBe(2);
    expect(countCompaniesUsingSkill("Go", entries)).toBe(1);
    expect(countCompaniesUsingSkill("Rust", entries)).toBe(0);
    expect(countCompaniesUsingSkill("React", [])).toBe(0);
  });
});

describe("techFilterHref", () => {
  it("URL-encodes the skill name", () => {
    expect(techFilterHref("React")).toBe("/projects?tech=React");
    expect(techFilterHref("Tailwind CSS")).toBe("/projects?tech=Tailwind%20CSS");
    expect(techFilterHref("C#/.NET")).toBe("/projects?tech=C%23%2F.NET");
  });
});

describe("experienceTechFilterHref", () => {
  it("URL-encodes the skill name", () => {
    expect(experienceTechFilterHref("React")).toBe("/experience?tech=React");
    expect(experienceTechFilterHref("Identity & CIAM")).toBe(
      "/experience?tech=Identity%20%26%20CIAM",
    );
  });
});

describe("parseTechParam", () => {
  it("is null without the param and takes the first of repeated values", () => {
    expect(parseTechParam(undefined)).toBeNull();
    expect(parseTechParam("React")).toBe("React");
    expect(parseTechParam("")).toBe("");
    expect(parseTechParam(["Go", "React"])).toBe("Go");
    expect(parseTechParam([])).toBeNull();
  });
});
