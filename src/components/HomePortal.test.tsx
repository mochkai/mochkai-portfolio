import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AchievementList } from "./AchievementList";
import { HomePortal } from "./HomePortal";
import { QuestLogTeaser, earlierEmployers } from "./QuestLogTeaser";

describe("HomePortal", () => {
  it("is a section named by its heading, with one stretched link", () => {
    render(
      <HomePortal
        headingId="p-heading"
        label="Quest log"
        title="Experience"
        href="/experience"
        cta="Open the quest log"
        media={<svg data-testid="media" aria-hidden="true" />}
      >
        <p>Teaser</p>
      </HomePortal>,
    );
    const portal = screen.getByRole("region", { name: "Experience" });
    expect(portal).toHaveAttribute("data-interactive", "true");
    expect(portal).toHaveClass("group/portal");
    expect(within(portal).getByText("Quest log")).toHaveClass("font-mono");
    expect(within(portal).getByTestId("media")).toBeInTheDocument();
    const link = within(portal).getByRole("link", { name: "Open the quest log" });
    expect(link).toHaveAttribute("href", "/experience");
    expect(link).toHaveClass("min-h-11", "after:absolute", "after:inset-0");
    expect(link.className).not.toMatch(/(^|\s)(relative|absolute)(\s|$)/);
    expect(link.className).not.toMatch(/(^|\s)transition/);
    expect(link.className).not.toContain("motion-reduce:");
  });
});

describe("QuestLogTeaser", () => {
  const entries = Array.from({ length: 6 }, (_, i) => ({
    id: `e${i}`,
    role: `Role ${i}`,
    company: `Company ${i}`,
  }));

  it("lists the newest roles with their employer, up to the limit", () => {
    render(<QuestLogTeaser entries={entries} />);
    const items = within(screen.getByRole("list", { name: "Latest roles" })).getAllByRole(
      "listitem",
    );
    expect(items.map((item) => item.textContent)).toEqual([
      "Role 0Company 0",
      "Role 1Company 1",
      "Role 2Company 2",
      "Role 3Company 3",
    ]);
  });

  it("lists the remaining employers once each as Earlier experience, with no count or dates", () => {
    const withRepeats = [
      ...entries,
      { id: "r1", role: "Again", company: " company 1 " },
      { id: "r2", role: "Again", company: "Company 5" },
    ];
    expect(earlierEmployers(withRepeats)).toEqual(["Company 4", "Company 5"]);
    render(<QuestLogTeaser entries={withRepeats} />);
    const others = screen.getByTestId("earlier-experience");
    expect(
      within(others).getByRole("heading", { level: 3, name: "Earlier experience" }),
    ).toBeVisible();
    expect(
      within(others)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Company 4·", "Company 5"]);
    expect(others).toHaveClass("mt-auto");
  });

  it("shows no Earlier experience when every entry fits on the rail", () => {
    render(<QuestLogTeaser entries={entries.slice(0, 3)} />);
    expect(screen.queryByTestId("earlier-experience")).toBeNull();
  });

  it("renders nothing without entries", () => {
    const { container } = render(<QuestLogTeaser entries={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("AchievementList", () => {
  it("shows each value with what it measured under a HUD heading", () => {
    render(
      <AchievementList
        headingId="a-heading"
        achievements={[
          { value: "40+", label: "Integrations" },
          { value: "−80%", label: "Onboarding time" },
        ]}
      />,
    );
    const block = screen.getByRole("region", { name: "Achievements unlocked" });
    expect(within(block).getByRole("heading", { level: 2 })).toHaveAttribute("id", "a-heading");
    expect(
      within(block)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["40+Integrations", "−80%Onboarding time"]);
  });

  it("renders nothing without achievements", () => {
    const { container } = render(<AchievementList headingId="x" achievements={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
