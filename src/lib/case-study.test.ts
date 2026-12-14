import { describe, expect, it } from "vitest";
import { caseStudyFields, makeProject } from "../../tests/fixtures";
import { toPublicProject } from "./projects";
import { caseStudyId, findMedia, hasCaseStudy, referencedMediaIndexes } from "./case-study";

describe("findMedia", () => {
  const { media } = caseStudyFields;

  it("returns the items with their positions, in the order of the ids", () => {
    expect(findMedia(media, ["screen", "flow"])).toEqual([
      { item: media[1], index: 1 },
      { item: media[0], index: 0 },
    ]);
  });

  it("skips unknown ids and handles missing lists", () => {
    expect(findMedia(media, ["nope"])).toEqual([]);
    expect(findMedia(undefined, ["flow"])).toEqual([]);
    expect(findMedia(media, undefined)).toEqual([]);
  });
});

describe("referencedMediaIndexes", () => {
  it("collects the approach and documentation references", () => {
    expect(referencedMediaIndexes(caseStudyFields)).toEqual(new Set([0, 1]));
  });

  it("is empty for a project without references", () => {
    expect(referencedMediaIndexes({ media: caseStudyFields.media })).toEqual(new Set());
    expect(referencedMediaIndexes({})).toEqual(new Set());
  });
});

describe("caseStudyId", () => {
  it("derives the id from the slug and section", () => {
    expect(caseStudyId("my-app", "problem")).toBe("project-my-app-problem");
  });
});

describe("hasCaseStudy", () => {
  it("is true when any skimmable section is set", () => {
    expect(hasCaseStudy(toPublicProject(makeProject(caseStudyFields)))).toBe(true);
    expect(
      hasCaseStudy(toPublicProject(makeProject({ outcomeStats: [{ value: "1", label: "L" }] }))),
    ).toBe(true);
  });

  it("is false without them, or with only the team, demo or documentation", () => {
    expect(hasCaseStudy(toPublicProject(makeProject()))).toBe(false);
    const { team, demo, documentation } = caseStudyFields;
    expect(hasCaseStudy(toPublicProject(makeProject({ team, demo, documentation })))).toBe(false);
  });
});
