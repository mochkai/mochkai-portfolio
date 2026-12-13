import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SKILL_ICONS } from "@/lib/skill-icons";
import { SkillIcon } from "./SkillIcon";

describe("SkillIcon", () => {
  it.each(["react", "databases", null] as const)("draws %s in the 24-unit box", (name) => {
    const { container } = render(<SkillIcon name={name} />);
    expect(container.querySelector("svg")).toHaveAttribute("viewBox", "0 0 24 24");
  });

  it("crops a logo that sets its own view box", () => {
    const { container } = render(<SkillIcon name="mysql" />);
    expect(SKILL_ICONS.mysql.viewBox).not.toBe("0 0 24 24");
    expect(container.querySelector("svg")).toHaveAttribute("viewBox", SKILL_ICONS.mysql.viewBox);
  });
});
