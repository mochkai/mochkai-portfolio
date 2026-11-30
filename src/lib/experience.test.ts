import { describe, expect, it } from "vitest";
import { SHOWN_DATES, experienceFixtures, makeExperience } from "../../tests/fixtures";
import { deepFreeze } from "./data/repository";
import { groupQuestLog, isDatedExperience, questAnchorId, toPublicExperience } from "./experience";

/** Ids of the entries that kept their dates. */
function datedIds(entries: ReturnType<typeof toPublicExperience>): string[] {
  return entries.filter(isDatedExperience).map((entry) => entry.id);
}

/** Asserts that `entry` has neither date key at all (not even `undefined` or `null`). */
function expectNoDateKeys(entry: object) {
  expect(Object.keys(entry)).not.toContain("startDate");
  expect(Object.keys(entry)).not.toContain("endDate");
}

describe("toPublicExperience", () => {
  it("keeps the dates of showDates roles only", () => {
    const result = toPublicExperience(experienceFixtures);
    expect(datedIds(result)).toEqual(SHOWN_DATES);
    for (const entry of result.filter((e) => !SHOWN_DATES.includes(e.id))) {
      expectNoDateKeys(entry);
    }
  });

  it("returns shown dates unchanged", () => {
    for (const entry of toPublicExperience(experienceFixtures).filter(isDatedExperience)) {
      const source = experienceFixtures.find((e) => e.id === entry.id);
      expect(entry).toMatchObject({ startDate: source?.startDate, endDate: source?.endDate });
    }
  });

  it("leaves no hidden role's months anywhere in the serialized result", () => {
    const json = JSON.stringify(toPublicExperience(experienceFixtures));
    for (const entry of experienceFixtures.filter((e) => !SHOWN_DATES.includes(e.id))) {
      expect(json).not.toContain(entry.startDate);
      if (entry.endDate) expect(json).not.toContain(entry.endDate);
    }
    expect(json).not.toMatch(/showDates|"order"/);
  });

  it("keeps an entry undated when showDates is false or missing", () => {
    const [off] = toPublicExperience([makeExperience({ showDates: false })]);
    const [missing] = toPublicExperience([makeExperience()]);
    expectNoDateKeys(off);
    expectNoDateKeys(missing);
  });

  it("keeps an undated entry undated even with showDates (defensive), and drops order", () => {
    const undated = { ...makeExperience({ id: "old" }), startDate: undefined, endDate: undefined };
    const [result] = toPublicExperience([{ ...undated, order: 1, showDates: true }]);
    expect(isDatedExperience(result)).toBe(false);
    expectNoDateKeys(result);
    expect(result).not.toHaveProperty("order");
    expect(result).not.toHaveProperty("showDates");
    expect(result.current).toBe(false);
  });

  it("marks an ongoing role as current, with or without dates", () => {
    const [ongoing, finished] = toPublicExperience(experienceFixtures);
    expect(ongoing).toMatchObject({ current: true, endDate: null });
    expect(finished.current).toBe(false);
    const [hidden] = toPublicExperience([makeExperience({ endDate: null })]);
    expect(hidden.current).toBe(true);
    expectNoDateKeys(hidden);
  });

  it("publishes the allowlisted fields with defaults, omitting unset optional text", () => {
    const entry = makeExperience();
    expect(toPublicExperience([entry])).toEqual([
      {
        id: entry.id,
        company: entry.company,
        role: entry.role,
        highlights: entry.highlights,
        tech: entry.tech,
        featured: false,
        current: true,
      },
    ]);
  });

  it("publishes the company description, summary and featured flag when set", () => {
    const [result] = toPublicExperience([
      makeExperience({
        companyDescription: "A startup",
        summary: "Did things.",
        featured: true,
      }),
    ]);
    expect(result).toMatchObject({
      companyDescription: "A startup",
      summary: "Did things.",
      featured: true,
    });
  });

  it("preserves the input order and never mutates it, even deep-frozen", () => {
    const snapshot = structuredClone(experienceFixtures);
    const frozen = deepFreeze(structuredClone(experienceFixtures));
    expect(() => toPublicExperience(frozen)).not.toThrow();
    expect(toPublicExperience(experienceFixtures).map((e) => e.id)).toEqual(
      experienceFixtures.map((e) => e.id),
    );
    expect(experienceFixtures).toEqual(snapshot);
  });

  it("returns an empty list for no entries", () => {
    expect(toPublicExperience([])).toEqual([]);
  });
});

describe("groupQuestLog", () => {
  it("splits featured roles from the others, keeping the order in each", () => {
    const { main, others } = groupQuestLog(toPublicExperience(experienceFixtures));
    expect(main.map((e) => e.id)).toEqual(["nova-staff", "nova-senior", "orbit", "pixel"]);
    expect(others.map((e) => e.id)).toEqual(["quanta", "nova-intern", "relay", "summit"]);
  });
});

describe("questAnchorId", () => {
  it("prefixes the entry id", () => {
    expect(questAnchorId("bigpanda")).toBe("quest-role-bigpanda");
  });
});
