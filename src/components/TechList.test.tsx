import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TechList } from "./TechList";

describe("TechList", () => {
  it("renders each technology as a list item under an accessible label", () => {
    render(<TechList items={["TypeScript", "React"]} label="Stack" />);
    const list = screen.getByRole("list", { name: "Stack" });
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["TypeScript", "React"]);
  });

  it("renders nothing for an empty list", () => {
    const { container } = render(<TechList items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("TechList tags", () => {
  it("renders each technology as a Tag chip", () => {
    render(<TechList items={["Go"]} />);
    const list = screen.getByRole("list", { name: "Technologies" });
    const tag = within(list).getByText("Go");
    expect(tag.tagName).toBe("SPAN");
    expect(tag).toHaveClass("font-mono", "text-glow");
  });
});

describe("TechList skill links (#41)", () => {
  const links = new Map([["react", "/about?skill=react#skills"]]);

  it("links a tag whose name matches a skill, case-insensitively, and leaves others plain", () => {
    render(<TechList items={[" React ", "Go"]} label="Stack" links={links} />);
    const list = screen.getByRole("list", { name: "Stack" });
    const link = within(list).getByRole("link", { name: "React, open on the skill map" });
    expect(link).toHaveAttribute("href", "/about?skill=react#skills");
    expect(link).toHaveClass("min-h-11");
    expect(within(list).getAllByRole("link")).toHaveLength(1);
    expect(within(list).getByText("Go").closest("a")).toBeNull();
    // Every item shares the 44 px row, so linked and plain tags line up.
    for (const item of within(list).getAllByRole("listitem")) expect(item).toHaveClass("min-h-11");
  });

  it("keeps the compact list when nothing matches", () => {
    render(<TechList items={["Go"]} links={links} />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("listitem")).not.toHaveClass("min-h-11");
  });
});
