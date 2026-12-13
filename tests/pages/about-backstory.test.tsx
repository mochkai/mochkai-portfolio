import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AboutPage from "@/app/about/page";
import type { Profile } from "@/lib/schemas";
import { makeExperience, makeProfile, makeProject } from "../fixtures";

/** The profile the mocked repository serves; each test sets it. */
let currentProfile: Profile = makeProfile();

vi.mock("@/lib/data", () => ({
  getRepository: () => ({
    getProfile: async () => currentProfile,
    getProjects: async () => [makeProject()],
    getExperience: async () => [makeExperience()],
  }),
}));

/** The text of each paragraph in the About page's Backstory section. */
function backstoryParagraphs(): (string | null)[] {
  const backstory = screen.getByRole("region", { name: "Backstory" });
  return Array.from(backstory.querySelectorAll("p"), (p) => p.textContent);
}

describe("AboutPage Backstory (#84)", () => {
  beforeEach(() => {
    currentProfile = makeProfile();
  });

  it("shows each about paragraph as its own paragraph, without the bio", async () => {
    currentProfile = makeProfile({
      bio: "Short intro for Home.",
      about: ["First paragraph.", "Second paragraph.", "Third paragraph."],
    });
    render(await AboutPage());
    expect(backstoryParagraphs()).toEqual([
      "First paragraph.",
      "Second paragraph.",
      "Third paragraph.",
    ]);
    const backstory = screen.getByRole("region", { name: "Backstory" });
    expect(within(backstory).queryByText("Short intro for Home.")).toBeNull();
  });

  it("falls back to the bio when the profile has no about text", async () => {
    const { about: _about, ...withoutAbout } = makeProfile({ bio: "Only a bio." });
    void _about;
    currentProfile = withoutAbout;
    render(await AboutPage());
    expect(backstoryParagraphs()).toEqual(["Only a bio."]);
  });

  it("falls back to the bio when the about list is empty", async () => {
    currentProfile = makeProfile({ bio: "Only a bio.", about: [] });
    render(await AboutPage());
    expect(backstoryParagraphs()).toEqual(["Only a bio."]);
  });
});
