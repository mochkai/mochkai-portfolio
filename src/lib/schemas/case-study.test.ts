import { describe, expect, it } from "vitest";
import projectsData from "@/data/projects.json";
import { caseStudyFields, makeProject } from "../../../tests/fixtures";
import {
  CASE_STUDY_MAX_PARAGRAPHS,
  KEY_DECISIONS_MAX,
  projectListSchema,
  projectSchema,
} from "./project";

/** Parses a fixture project with the given fields on top. */
function parse(fields: Record<string, unknown>) {
  return projectSchema.safeParse({ ...makeProject(), ...fields });
}

/** The issue messages of a failed parse. */
function messages(fields: Record<string, unknown>): string[] {
  const result = parse(fields);
  expect(result.success).toBe(false);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("projectSchema case study (#98)", () => {
  it("keeps every case-study field optional", () => {
    const result = parse({});
    expect(result.success).toBe(true);
    expect(result.data).not.toHaveProperty("problem");
    expect(result.data).not.toHaveProperty("documentation");
  });

  it("accepts a full case study", () => {
    const result = parse(caseStudyFields);
    expect(result.success).toBe(true);
    expect(result.data?.keyDecisions).toHaveLength(2);
    expect(result.data?.demo).toEqual(caseStudyFields.demo);
  });

  it("accepts the bundled projects, including the platform's full case study (#87)", () => {
    const result = projectListSchema.safeParse(projectsData);
    expect(result.success).toBe(true);
    const platform = result.data?.find((p) => p.slug === "serverless-integration-platform");
    expect(platform?.problem).toBeDefined();
    expect(platform?.keyDecisions?.length).toBeGreaterThanOrEqual(2);
    expect(platform?.documentation).toBeDefined();
    // The configuration was never validated, so the page must not claim it was.
    expect(JSON.stringify(platform)).not.toMatch(/\bvalidated\b/i);
  });

  it("trims paragraphs and rejects blank or empty sections", () => {
    expect(parse({ problem: ["  Padded.  "] }).data?.problem).toEqual(["Padded."]);
    expect(parse({ problem: [] }).success).toBe(false);
    expect(parse({ problem: ["   "] }).success).toBe(false);
    expect(parse({ problem: "Not a list" }).success).toBe(false);
  });

  it("caps the top sections so they stay skimmable", () => {
    const tooMany = Array.from({ length: CASE_STUDY_MAX_PARAGRAPHS + 1 }, () => "Text.");
    expect(parse({ outcome: tooMany }).success).toBe(false);
    expect(parse({ problem: ["x".repeat(1201)] }).success).toBe(false);
    const decision = { title: "T", explanation: "E" };
    expect(parse({ keyDecisions: Array(KEY_DECISIONS_MAX + 1).fill(decision) }).success).toBe(
      false,
    );
    expect(parse({ keyDecisions: [{ title: "Only a title" }] }).success).toBe(false);
  });

  it.each([
    ["problem", ["Uses <b>bold</b>"]],
    ["team", "<script>alert(1)</script>"],
    ["keyDecisions", [{ title: "Fine", explanation: "<img src=x onerror=alert(1)>" }]],
    ["outcomeStats", [{ value: "<i>9</i>", label: "Stat" }]],
    ["documentation", [{ heading: "<h1>Head</h1>", paragraphs: ["Text."] }]],
  ])("rejects HTML in %s", (field, value) => {
    expect(messages({ [field]: value })).toContain("Plain text only, no HTML");
  });

  it("allows angle brackets that are not HTML elements, as in plain prose and code", () => {
    expect(parse({ problem: ["Latency went from > 2 s to < 1 s."] }).success).toBe(true);
    expect(parse({ approach: ["Handlers return Promise<void>."] }).success).toBe(true);
    expect(
      parse({ documentation: [{ heading: "Routes", paragraphs: ["/projects/<slug>"] }] }).success,
    ).toBe(true);
    expect(
      parse({ keyDecisions: [{ title: "Map<string, Item>", explanation: "Fast lookups." }] })
        .success,
    ).toBe(true);
  });

  it.each([
    "<script src=x",
    "<br/>",
    "</p>",
    "<IMG SRC=x>",
    "<!-- note -->",
    "<h2>Head</h2>",
    "<a href=x>",
  ])("rejects the HTML element %s in case-study text", (text) => {
    expect(messages({ problem: [`Text ${text} more`] })).toContain("Plain text only, no HTML");
  });

  it("keeps the strict rule for media descriptions", () => {
    const item = { ...caseStudyFields.media[2], description: ["Returns Promise<void>."] };
    expect(parse({ media: [item] }).success).toBe(false);
  });

  it("validates the demo slot", () => {
    expect(parse({ demo: { key: "a-demo", kind: "rebuild" } }).success).toBe(true);
    expect(parse({ demo: { key: "a-demo", kind: "production" } }).success).toBe(false);
    expect(parse({ demo: { key: "Not A Slug", kind: "rebuild" } }).success).toBe(false);
    expect(parse({ demo: { kind: "rebuild" } }).success).toBe(false);
  });

  it("requires a heading and paragraphs for each documentation section", () => {
    expect(parse({ documentation: [{ heading: "Only a heading" }] }).success).toBe(false);
    expect(parse({ documentation: [] }).success).toBe(false);
  });

  it("allows at most two approach diagrams", () => {
    const media = caseStudyFields.media;
    expect(parse({ media, approachMedia: ["flow", "screen"] }).success).toBe(true);
    expect(parse({ media, approachMedia: ["flow", "screen", "flow"] }).success).toBe(false);
  });
});

describe("projectSchema media references (#98)", () => {
  const { media } = caseStudyFields;

  it("rejects a reference to a media id that does not exist", () => {
    expect(messages({ media, approachMedia: ["missing"] })).toContain(
      'No media item has the id "missing"',
    );
    expect(
      messages({ documentation: [{ heading: "H", paragraphs: ["P"], media: ["flow"] }] }),
    ).toContain('No media item has the id "flow"');
  });

  it("rejects duplicate media ids", () => {
    expect(messages({ media: [media[0], { ...media[1], id: "flow" }] })).toContain(
      'Duplicate media id "flow"',
    );
  });

  it("rejects an item shown in two places, so its ids stay unique", () => {
    const result = parse({
      media,
      approachMedia: ["flow"],
      documentation: [{ heading: "H", paragraphs: ["P"], media: ["flow"] }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      message: 'Media "flow" is already shown elsewhere on the page',
      path: ["documentation", 0, "media", 0],
    });
  });

  it("rejects a media id that is not a slug", () => {
    expect(parse({ media: [{ ...media[0], id: "Not OK" }] }).success).toBe(false);
  });
});
