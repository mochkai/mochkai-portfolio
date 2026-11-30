import { describe, expect, it } from "vitest";
import { makeProfile } from "../../tests/fixtures";
import { SKILL_PARAM, buildSkillLinks, readSkillParam, skillMapHref } from "./skill-links";

describe("skillMapHref", () => {
  it("points at the About skills section with the skill param", () => {
    expect(skillMapHref("react")).toBe("/about?skill=react#skills");
    expect(skillMapHref("a b")).toBe("/about?skill=a%20b#skills");
    expect(SKILL_PARAM).toBe("skill");
  });
});

describe("buildSkillLinks", () => {
  it("maps each skill's name key to its href", () => {
    const profile = makeProfile({
      skillTree: [
        {
          id: "be",
          name: "Back end",
          skills: [{ id: "rest-apis", name: "REST & OAuth", rank: "mastered" }],
        },
      ],
    });
    const links = buildSkillLinks(profile.skillTree);
    expect(links.get("rest & oauth")).toBe("/about?skill=rest-apis#skills");
    expect(links.size).toBe(1);
  });
});

describe("readSkillParam", () => {
  const known = new Set(["react", "python"]);

  it("returns a known skill id", () => {
    expect(readSkillParam("?skill=react", known)).toBe("react");
    expect(readSkillParam("skill=%20python%20", known)).toBe("python");
  });

  it("returns null for a missing, blank or unknown id", () => {
    expect(readSkillParam("", known)).toBeNull();
    expect(readSkillParam("?skill=", known)).toBeNull();
    expect(readSkillParam("?skill=cobol", known)).toBeNull();
    expect(readSkillParam("?tech=react", known)).toBeNull();
  });
});
