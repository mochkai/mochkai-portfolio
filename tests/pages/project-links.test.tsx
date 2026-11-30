import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Project } from "@/lib/schemas";
import { makeProject } from "../fixtures";

/**
 * Loads the project detail page with a one-project repository. The bundled content has no
 * links (work case studies, #37), so the Links panel is covered with fixture data here.
 */
async function renderProject(project: Project) {
  vi.resetModules();
  vi.doMock("@/lib/data", () => ({
    getRepository: () => ({
      getProjectBySlug: async (slug: string) => (slug === project.slug ? project : null),
    }),
  }));
  const { default: ProjectPage } = await import("@/app/projects/[slug]/page");
  const props = {
    params: Promise.resolve({ slug: project.slug }),
    searchParams: Promise.resolve({}),
  } as Parameters<typeof ProjectPage>[0];
  render(await ProjectPage(props));
}

afterEach(() => {
  vi.doUnmock("@/lib/data");
});

describe("ProjectPage links", () => {
  it("opens the live site and source code in new tabs when a project has them", async () => {
    const project = makeProject({
      links: { repo: "https://github.com/ada/fixture", live: "https://fixture.example.com" },
    });
    await renderProject(project);
    expect(screen.getByRole("heading", { name: "Links" })).toBeInTheDocument();
    for (const [name, href] of [
      [/^View source code\b.*opens in a new tab/, project.links.repo],
      [/^Visit live site\b.*opens in a new tab/, project.links.live],
    ] as const) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
  });

  it("leaves the Links panel out when a project has no links", async () => {
    await renderProject(makeProject({ links: {} }));
    expect(screen.queryByRole("heading", { name: "Links" })).toBeNull();
    expect(screen.queryByRole("link", { name: /opens in a new tab/ })).toBeNull();
  });
});
