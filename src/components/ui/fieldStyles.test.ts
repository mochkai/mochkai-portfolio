import { describe, expect, it } from "vitest";
import { fieldControlClasses } from "./fieldStyles";

describe("fieldControlClasses", () => {
  it("has a 44 px target, a visible border and motion-safe transitions only", () => {
    const classes = fieldControlClasses(false).split(" ");
    expect(classes).toContain("min-h-11");
    expect(classes).toContain("border-muted/70");
    expect(classes).not.toContain("border-danger");
    expect(classes.filter((c) => c.startsWith("transition"))).toEqual([]);
    expect(classes.some((c) => c.startsWith("motion-reduce:"))).toBe(false);
  });

  it("swaps the border colour for the danger token when invalid, with no conflicting border", () => {
    const classes = fieldControlClasses(true, "resize-y").split(" ");
    expect(classes).toContain("border-danger");
    expect(classes).not.toContain("border-muted/70");
    expect(classes).toContain("resize-y");
  });
});
