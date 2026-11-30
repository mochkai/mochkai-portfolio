import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import { makeExperience, makeProfile, makeProject } from "../fixtures";

/** A profile without the optional fields (no achievements, class or learning list). */
const {
  characterClass: _c,
  currentlyLearning: _l,
  achievements: _a,
  ...bareProfile
} = makeProfile({ achievements: [] });
void _c;
void _l;
void _a;

const projects = [
  makeProject({ slug: "a", title: "A", tech: ["React", " react", "Go"], featured: true }),
  makeProject({ slug: "b", title: "B", tech: ["GO", "Rust"] }),
];

const experience = [
  makeExperience({ id: "newest", company: "Newest Co", role: "Lead Engineer" }),
  makeExperience({ id: "older", company: "Older Co", role: "Engineer", endDate: "2023-01" }),
];

vi.mock("@/lib/data", () => ({
  getRepository: () => ({
    getProfile: async () => bareProfile,
    getProjects: async (options?: { featured?: boolean }) =>
      options?.featured ? projects.filter((p) => p.featured) : projects,
    getExperience: async () => experience,
  }),
}));

describe("HomePage with a bare profile", () => {
  it("hides Achievements unlocked when the profile has none", async () => {
    render(await HomePage());
    expect(screen.queryByRole("region", { name: "Achievements unlocked" })).toBeNull();
    expect(screen.queryAllByTestId("achievement")).toHaveLength(0);
  });

  it("still links every section, from the fixture data", async () => {
    render(await HomePage());
    const skills = screen.getByRole("region", { name: "Skills" });
    // The fixture tree: one branch with one skill.
    expect(within(skills).getByText(/^1 skill on 1 branch,/)).toBeInTheDocument();
    expect(within(skills).getByRole("link", { name: /Explore the skill map/ })).toHaveAttribute(
      "href",
      "/about#skills",
    );
    const roles = within(screen.getByRole("region", { name: "Experience" })).getByRole("list", {
      name: "Latest roles",
    });
    expect(
      within(roles)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(["Lead EngineerNewest Co", "EngineerOlder Co"]);
    expect(screen.getByRole("link", { name: "All 2 quests" })).toHaveAttribute("href", "/projects");
  });
});
