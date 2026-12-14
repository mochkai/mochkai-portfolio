import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AboutPage from "@/app/about/page";
import ExperiencePage from "@/app/experience/page";
import HomePage from "@/app/page";
import ProjectPage, { generateMetadata, generateStaticParams } from "@/app/projects/[slug]/page";
import ProjectsPage from "@/app/projects/page";
import { CHAT_AVATAR_SRC } from "@/components/ChatAvatar";
import experienceData from "@/data/experience.json";
import profileData from "@/data/profile.json";
import projectsData from "@/data/projects.json";
import { formatMonth } from "@/lib/format";
import { projectStatus } from "@/lib/projects";
import { projectListSchema } from "@/lib/schemas";
import { RANK_PIPS, rankLabel } from "@/lib/skills";
import { expectedDateRange } from "../fixtures";

/**
 * Every way a project date from the content data could show up in markup: the raw `YYYY-MM`
 * values and the formatted months and ranges.
 */
const PROJECTS = projectListSchema.parse(projectsData);
const PROJECT_DATE_STRINGS = PROJECTS.flatMap((p) => {
  if (p.startDate === undefined || p.endDate === undefined) return [];
  const months = [p.startDate, p.endDate].filter((d): d is string => d !== null);
  return [...months, ...months.map(formatMonth), expectedDateRange(p.startDate, p.endDate)];
});

/**
 * Asserts that `container` shows no project dates. Raw and formatted dates are checked on the
 * HTML (attributes included); bare years and "Present" only on the visible text, because image
 * URLs can legitimately contain numbers such as `w=1920`. A string (serialized metadata) gets
 * every check.
 */
function expectNoProjectDates(target: HTMLElement | string) {
  const html = typeof target === "string" ? target : target.innerHTML;
  const text = typeof target === "string" ? target : (target.textContent ?? "");
  for (const value of PROJECT_DATE_STRINGS) expect(html).not.toContain(value);
  expect(html).not.toMatch(/\b(19|20)\d{2}-(0[1-9]|1[0-2])\b/);
  expect(html).not.toMatch(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d/i);
  for (const p of PROJECTS) if (p.startDate) expect(text).not.toContain(p.startDate.slice(0, 4));
  expect(text).not.toMatch(/\b(19|20)\d{2}\b/);
  expect(text).not.toMatch(/\bpresent\b/i);
}

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => "/",
}));

/** Props for the projects page, with the given search params. */
function projectsProps(search: Record<string, string | string[]> = {}) {
  return { params: Promise.resolve({}), searchParams: Promise.resolve(search) } as Parameters<
    typeof ProjectsPage
  >[0];
}

/**
 * Renders the projects page and waits for its Suspense-wrapped list (a promise child) to
 * resolve; the awaited `act` lets React retry the suspended boundary.
 */
async function renderProjects(search: Record<string, string | string[]> = {}) {
  const result = await act(async () => render(ProjectsPage(projectsProps(search))));
  expect(screen.queryByText("Loading quests…")).not.toBeInTheDocument();
  return result;
}

/**
 * Renders the Experience page and waits for its Suspense-wrapped log to resolve.
 *
 * @param search - The URL's search params, e.g. `{ tech: "React" }`.
 * @returns The Testing Library render result.
 */
async function renderExperience(search: Record<string, string | string[]> = {}) {
  const props = {
    params: Promise.resolve({}),
    searchParams: Promise.resolve(search),
  } as Parameters<typeof ExperiencePage>[0];
  const result = await act(async () => render(ExperiencePage(props)));
  expect(screen.queryByText("Loading quest log…")).not.toBeInTheDocument();
  return result;
}

/** Projects whose `tech` contains `name`, compared case-insensitively after trimming. */
function projectsUsing(name: string) {
  const key = name.trim().toLowerCase();
  return projectsData.filter((p) => p.tech.some((t) => t.trim().toLowerCase() === key));
}

/** Experience entries whose `tech` contains `name`, compared case-insensitively after trimming. */
function companiesUsing(name: string) {
  const key = name.trim().toLowerCase();
  return experienceData.filter((e) => e.tech.some((t) => t.trim().toLowerCase() === key));
}

/**
 * Checks one usage line of an open skill card: a link to `href` named "<label> (<skill>)" when
 * `count > 0`, otherwise the muted `empty` text and no such link.
 */
function expectUsageLine(
  details: HTMLElement,
  skill: string,
  count: number,
  noun: [singular: string, plural: string],
  href: string,
) {
  const label = `Used in ${count} ${count === 1 ? noun[0] : noun[1]}`;
  if (count > 0) {
    expect(within(details).getByRole("link", { name: `${label} (${skill})` })).toHaveAttribute(
      "href",
      href,
    );
  } else {
    expect(
      within(details).queryByRole("link", {
        name: new RegExp(`^Used in \\d+ (${noun[0]}|${noun[1]}) `),
      }),
    ).toBeNull();
    expect(within(details).getByText(`No ${noun[1]} yet`, { selector: "span" })).toBeVisible();
  }
}

/** Escapes RegExp metacharacters so `text` matches literally inside a pattern. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** `params` prop for the project detail page. */
function slugProps(slug: string) {
  return { params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) } as Parameters<
    typeof ProjectPage
  >[0];
}

describe("HomePage", () => {
  it("shows the profile and only featured projects", async () => {
    render(await HomePage());
    expect(screen.getByRole("heading", { level: 1, name: profileData.name })).toBeInTheDocument();
    const featured = screen.getByRole("region", { name: "Featured projects" });
    const titles = within(featured)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(titles.sort()).toEqual(
      projectsData
        .filter((p) => p.featured)
        .map((p) => p.title)
        .sort(),
    );
  });

  it("ends with the Join the party contact band", async () => {
    render(await HomePage());
    const band = screen.getByRole("region", { name: "Join the party" });
    expect(band).toHaveAttribute("id", "contact-band");
    expect(document.getElementById("contact-direct")).toBeNull();
    expect(within(band).getByRole("link", { name: "Send a message" })).toHaveAttribute(
      "href",
      "/contact",
    );
    expect(band.querySelector('a[href^="mailto:"]')).toBeNull();
    for (const social of profileData.socials) {
      expect(
        within(band).getByRole("link", {
          name: new RegExp(`^${social.label}\\b.*opens in a new tab`),
        }),
      ).toHaveAttribute("href", social.url);
    }
    // After the featured projects.
    const featured = screen.getByRole("region", { name: "Featured projects" });
    expect(featured.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("is a title screen: logo, Player 1 label, one h1, bio and CTAs", async () => {
    render(await HomePage());
    const hero = screen.getByRole("region", { name: profileData.name });
    expect(within(hero).getByTestId("hero-logo")).toHaveAttribute("alt", "");
    expect(within(hero).getByTestId("hero-logo")).toHaveAttribute("fetchpriority", "high");
    expect(within(hero).getByText("Player 1")).toHaveClass("font-mono");
    // The title appears once, under the name (#67).
    expect(within(hero).getAllByText(profileData.title, { exact: false })).toHaveLength(1);
    expect(within(hero).getByText(profileData.title).tagName).toBe("P");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(within(hero).getByText(profileData.bio)).toBeInTheDocument();
    // Home shows only the short intro, never the long About text (#84).
    for (const paragraph of profileData.about) expect(hero).not.toHaveTextContent(paragraph);
    expect(within(hero).getByRole("link", { name: "Press Start: view projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(within(hero).getByRole("link", { name: "Read experience" })).toHaveAttribute(
      "href",
      "/experience",
    );
    expect(within(hero).getByRole("link", { name: "About me" })).toHaveAttribute("href", "/about");
  });

  it("shows the resume's key achievements instead of a scoreboard", async () => {
    render(await HomePage());
    expect(screen.queryByLabelText("Player stats")).toBeNull();
    const block = screen.getByRole("region", { name: "Achievements unlocked" });
    const items = within(block).getAllByTestId("achievement");
    expect(items.map((item) => item.textContent)).toEqual(
      profileData.achievements.map((a) => `${a.value}${a.label}`),
    );
    // After the chat, outside the intro (#67), and not boxed: no tile borders or fills.
    const hero = screen.getByRole("region", { name: profileData.name });
    expect(hero).not.toContainElement(block);
    const chat = screen.getByRole("region", { name: "Ask mochk.ai" });
    expect(chat.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const item of items) {
      expect(item.className).not.toMatch(/(^|\s)(rounded-|bg-)/);
    }
  });

  it("orders Home as intro, chat, achievements, world map; the intro is not a panel", async () => {
    render(await HomePage());
    const intro = screen.getByRole("region", { name: profileData.name });
    const chat = screen.getByRole("region", { name: "Ask mochk.ai" });
    const achievements = screen.getByRole("region", { name: "Achievements unlocked" });
    const skills = screen.getByRole("region", { name: "Skills" });
    const order = [intro, chat, achievements, skills];
    for (let index = 1; index < order.length; index++) {
      expect(
        order[index - 1].compareDocumentPosition(order[index]) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
    // The intro floats on the page; the chat is the first panel and glows more than the rest.
    expect(intro.className).not.toMatch(/(^|\s)(border|rounded-|bg-surface)/);
    expect(chat).toHaveClass("shadow-glow-lg", "ring-neon/40");
    expect(screen.getByRole("region", { name: "Join the party" }).className).not.toMatch(
      /(^|\s)(border|rounded-|bg-surface)/,
    );
  });

  it("links every section from the world map, in order", async () => {
    render(await HomePage());
    const order = [
      ["Skills", "Explore the skill map", "/about#skills"],
      ["Experience", "Open the quest log", "/experience"],
      ["Featured projects", `All ${projectsData.length} quests`, "/projects"],
      ["Join the party", "Send a message", "/contact"],
    ] as const;
    const regions = order.map(([name, link, href]) => {
      const region = screen.getByRole("region", { name });
      expect(within(region).getByRole("link", { name: new RegExp(`^${link}`) })).toHaveAttribute(
        "href",
        href,
      );
      return region;
    });
    for (let index = 1; index < regions.length; index++) {
      expect(
        regions[index - 1].compareDocumentPosition(regions[index]) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("previews the real skill map as a decorative constellation", async () => {
    render(await HomePage());
    const portal = screen.getByRole("region", { name: "Skills" });
    const preview = within(portal).getByTestId("skill-preview");
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(preview).toHaveClass("pointer-events-none");
    const skills = profileData.skillTree.flatMap((branch) => branch.skills);
    expect(within(portal).getAllByTestId("skill-preview-node")).toHaveLength(skills.length);
    expect(within(portal).getAllByTestId("skill-preview-hub")).toHaveLength(
      profileData.skillTree.length,
    );
    expect(within(portal).getAllByTestId("skill-preview-start")).toHaveLength(1);
    // The centre mirrors the map: the chat avatar's file, with no rim of its own.
    const centre = within(portal).getByTestId("skill-preview-start");
    expect(centre.querySelector("image")).toHaveAttribute("href", CHAT_AVATAR_SRC);
    expect(centre.querySelector("[stroke-width], .stroke-glow")).toBeNull();
    // Only one link per portal, and no ids inside the picture (Home stays mounted after
    // navigation, so ids there could clash).
    expect(within(portal).getAllByRole("link")).toHaveLength(1);
    expect(preview.querySelectorAll("[id]")).toHaveLength(0);
    expect(
      within(portal).getByText(
        new RegExp(`^${skills.length} skills on ${profileData.skillTree.length} branches`),
      ),
    ).toBeInTheDocument();
    for (const branch of profileData.skillTree) {
      expect(
        within(within(portal).getByRole("list", { name: "Skill branches" })).getByText(branch.name),
      ).toBeInTheDocument();
    }
  });

  it("twinkles the preview's stars only under motion-safe", async () => {
    render(await HomePage());
    for (const node of screen.getAllByTestId("skill-preview-node")) {
      expect(node).toHaveClass("motion-safe:animate-star-twinkle");
      expect(node.getAttribute("class")).not.toMatch(/(^|\s)animate-/);
    }
  });

  it("teases the quest log with the newest roles and employers, without dates", async () => {
    render(await HomePage());
    const portal = screen.getByRole("region", { name: "Experience" });
    const items = within(within(portal).getByRole("list", { name: "Latest roles" })).getAllByRole(
      "listitem",
    );
    expect(items.map((item) => item.textContent)).toEqual(
      experienceData.slice(0, 4).map((entry) => `${entry.role}${entry.company}`),
    );
    const others = within(portal).getByTestId("earlier-experience");
    expect(
      within(others)
        .getAllByRole("listitem")
        .map((item) => item.textContent?.replace(/·$/, "")),
    ).toEqual(experienceData.slice(4).map((entry) => entry.company));
    expect(within(others).getByRole("heading", { name: "Earlier experience" })).toBeVisible();
    expect(portal.textContent).not.toMatch(/\b(19|20)\d{2}\b|\byears?\b/);
  });

  it("uses no element id that another page also uses", async () => {
    const home = render(await HomePage());
    const ids = Array.from(home.container.querySelectorAll("[id]"), (element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    home.unmount();
    const about = render(await AboutPage());
    for (const id of ids) expect(about.container.querySelector(`[id="${id}"]`)).toBeNull();
  });

  // docs/DESIGN.md: no age signals and no dates anywhere, including the featured projects.
  it("shows no age signals and no dates anywhere on the page", async () => {
    const { container } = render(await HomePage());
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\byears?\b|\bsince\b|\bpresent\b/i);
    expect(text).not.toMatch(/\b(19|20)\d{2}\b/);
    expect(text).not.toMatch(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d/i);
    expectNoProjectDates(container);
  });

  it("shows the featured projects as quest cards", async () => {
    render(await HomePage());
    const featured = screen.getByRole("region", { name: "Featured projects" });
    expect(within(featured).getAllByTestId("project-card")).toHaveLength(
      projectsData.filter((p) => p.featured).length,
    );
  });

  it("runs the boot-up and pulse animations only under motion-safe", async () => {
    render(await HomePage());
    const logo = screen.getByTestId("hero-logo");
    const cta = screen.getByTestId("press-start");
    expect(logo).toHaveClass("motion-safe:animate-boot");
    expect(cta).toHaveClass("motion-safe:animate-cta-pulse", "motion-safe:hover:animate-none");
    // No unconditional animation that a motion-reduce: variant would have to override.
    for (const element of [logo, cta]) {
      expect(element.className).not.toMatch(/(^|\s)(hover:)?animate-/);
    }
  });

  it("puts a decorative parallax rune circuit behind the hero", async () => {
    render(await HomePage());
    const layer = screen.getByTestId("parallax-layer");
    expect(layer).toHaveAttribute("aria-hidden", "true");
    expect(layer).toHaveClass("pointer-events-none", "absolute");
    expect(layer.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("ProjectsPage", () => {
  it("is a quest board of project cards, each linking to its detail page", async () => {
    await renderProjects();
    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(screen.getByText("Quest board")).toHaveClass("font-mono");
    expect(screen.getAllByTestId("project-card")).toHaveLength(projectsData.length);
    for (const project of projectsData) {
      expect(screen.getByRole("link", { name: project.title })).toHaveAttribute(
        "href",
        `/projects/${project.slug}`,
      );
      expect(
        screen.getByRole("list", { name: `Technologies used in ${project.title}` }),
      ).toBeInTheDocument();
    }
  });

  it("renders no project dates", async () => {
    const { container } = await renderProjects();
    expectNoProjectDates(container);
  });

  it("without ?tech shows every project and no filter bar", async () => {
    await renderProjects();
    expect(screen.queryByTestId("quest-filter")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Show all quests" })).not.toBeInTheDocument();
    expect(screen.getAllByTestId("project-card")).toHaveLength(projectsData.length);
  });

  it("?tech=<name> lists exactly the matching projects, case-insensitively", async () => {
    const tech = projectsData[0].tech[0];
    const expected = projectsUsing(tech);
    await renderProjects({ tech: `  ${tech.toUpperCase()} ` });
    const filter = screen.getByRole("region", { name: `Quests using ${tech}` });
    const titles = within(filter)
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(titles).toEqual(expected.map((p) => p.title));
    expect(within(filter).getByRole("link", { name: "Show all quests" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it.each([["Cobol <b>now</b>"], [""]])(
    "shows the empty state for ?tech=%j without echoing it",
    async (tech) => {
      const { container } = await renderProjects({ tech });
      expect(screen.getByRole("heading", { level: 2, name: "No matching quests" })).toBeVisible();
      expect(screen.getByText("No quests use that technology yet.")).toBeInTheDocument();
      expect(screen.queryAllByTestId("project-card")).toHaveLength(0);
      expect(screen.getByRole("link", { name: "Show all quests" })).toHaveAttribute(
        "href",
        "/projects",
      );
      if (tech) expect(container.textContent).not.toContain("Cobol");
    },
  );

  it("uses the first value of a repeated ?tech param", async () => {
    const tech = projectsData[0].tech[0];
    await renderProjects({ tech: [tech, "Unknown"] });
    expect(screen.getByRole("heading", { level: 2, name: `Quests using ${tech}` })).toBeVisible();
  });

  it("renders no project dates when filtered", async () => {
    const { container } = await renderProjects({ tech: projectsData[0].tech[0] });
    expectNoProjectDates(container);
  });
});

describe("ProjectPage", () => {
  // A work case study: no links. The portfolio project (with a repo link) is checked below.
  const project = PROJECTS.find((p) => Object.keys(p.links).length === 0)!;

  it("shows the status, title, summary, description and technologies, and no links section for a case study", async () => {
    render(await ProjectPage(slugProps(project.slug)));
    expect(screen.getByRole("heading", { level: 1, name: project.title })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: project.title })).toBeInTheDocument();
    expect(
      screen.getByText(projectStatus(project) === "active" ? "Active quest" : "Quest complete"),
    ).toBeInTheDocument();
    expect(screen.getByText(project.summary)).toBeInTheDocument();
    expect(screen.getByText(project.description)).toBeInTheDocument();
    const tech = screen.getByRole("list", { name: `Technologies used in ${project.title}` });
    expect(
      within(tech)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(project.tech);
    // Work case studies have no code or live links (#37), so the Links panel is left out.
    expect(project.links).toEqual({});
    expect(screen.queryByRole("heading", { name: "Links" })).toBeNull();
    expect(screen.queryByRole("link", { name: /^View source code\b/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^Visit live site\b/ })).toBeNull();
    expect(screen.getByRole("link", { name: "All projects" })).toHaveAttribute("href", "/projects");
  });

  it("links personal projects to their public repository in a new tab", async () => {
    const personal = PROJECTS.filter((p) => p.links.repo);
    expect(personal.map((p) => p.slug).sort()).toEqual(["code-factory", "mochkai-portfolio"]);
    for (const p of personal) {
      const { unmount } = render(await ProjectPage(slugProps(p.slug)));
      const link = screen.getByRole("link", { name: /^View source code\b.*opens in a new tab/ });
      expect(link).toHaveAttribute("href", p.links.repo);
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      unmount();
    }
  });

  it("loads the decorative hero image eagerly with high priority", async () => {
    render(await ProjectPage(slugProps(project.slug)));
    const image = screen.getByTestId("project-hero-image");
    expect(image).toHaveAttribute("alt", "");
    expect(image).toHaveAttribute("loading", "eager");
    expect(image).toHaveAttribute("fetchpriority", "high");
  });

  it.each(projectsData.map((p) => [p.slug]))("renders no project dates for %s", async (slug) => {
    const { container } = render(await ProjectPage(slugProps(slug)));
    expectNoProjectDates(container);
  });

  it("calls notFound() for an unknown slug", async () => {
    await expect(ProjectPage(slugProps("nope"))).rejects.toMatchObject({
      digest: expect.stringContaining("404"),
    });
  });

  it("prerenders one page per project", async () => {
    expect(await generateStaticParams()).toHaveLength(projectsData.length);
  });

  it("builds metadata from the project and returns {} for an unknown slug", async () => {
    expect(await generateMetadata(slugProps(project.slug))).toMatchObject({
      title: project.title,
      description: project.summary,
    });
    expect(await generateMetadata(slugProps("nope"))).toEqual({});
  });

  it.each(projectsData.map((p) => [p.slug]))(
    "puts no dates in the metadata for %s",
    async (slug) => {
      expectNoProjectDates(JSON.stringify(await generateMetadata(slugProps(slug))));
    },
  );
});

describe("ExperiencePage", () => {
  it("renders one heading per role: featured roles as h2, the others as h3", async () => {
    await renderExperience();
    expect(screen.getByRole("heading", { level: 1, name: "Experience" })).toBeInTheDocument();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const h3 = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    for (const entry of experienceData) {
      expect(entry.featured ? h2 : h3).toContain(entry.role);
    }
    expect(h2).toContain("Earlier experience");
  });

  // Only roles with showDates publish dates (docs/DESIGN.md "Content and privacy", #41).
  it("renders dates for showDates roles only, with the real content data", async () => {
    const { container } = await renderExperience();
    const html = container.innerHTML;
    for (const entry of experienceData) {
      const months = [entry.startDate, entry.endDate].filter(
        (d): d is string => typeof d === "string",
      );
      for (const value of months) expect(html).not.toContain(value);
      for (const value of months.map(formatMonth)) {
        if (entry.showDates) expect(html).toContain(value);
        else expect(html).not.toContain(value);
      }
    }
    expect(container.textContent).not.toMatch(/\bpresent\b|\b\d+\s*(yrs?|years?)\b/i);
  });
});

describe("AboutPage", () => {
  it("gives the skills section the stable #skills anchor", async () => {
    render(await AboutPage());
    const skills = screen.getByRole("region", { name: "Skills" });
    expect(skills).toHaveAttribute("id", "skills");
    expect(skills).toHaveClass("sm:scroll-mt-24");
  });

  it("renders the skills and no longer has a contact section", async () => {
    render(await AboutPage());
    expect(screen.getByRole("heading", { level: 1, name: "About" })).toBeInTheDocument();
    for (const branch of profileData.skillTree) {
      expect(
        screen.getByRole("button", { name: new RegExp(`^${escapeRegExp(branch.name)} branch,`) }),
      ).toBeInTheDocument();
    }
    // Contact moved to /contact (#32).
    expect(screen.queryByRole("region", { name: "Join the party" })).toBeNull();
    expect(document.getElementById("contact")).toBeNull();
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  it("is a character sheet: one h1, then identity, backstory and skills", async () => {
    render(await AboutPage());
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("Character sheet")).toHaveClass("font-mono");
    expect(
      screen
        .getAllByRole("heading", { level: 2 })
        .map((h) => h.textContent)
        .sort(),
    ).toEqual(["Backstory", "Skills", profileData.name].sort());
    const identity = screen.getByRole("region", { name: profileData.name });
    expect(within(identity).getByRole("img")).toHaveAttribute(
      "alt",
      `Portrait of ${profileData.name}`,
    );
    // The class appears once: the large tile, no small label line (#67).
    expect(within(identity).queryByText(/^Class ·/)).toBeNull();
    expect(within(identity).getAllByText(profileData.characterClass)).toHaveLength(1);
    // No location or other personal contact details (#37).
    expect(within(identity).queryByText(/^Region ·/)).toBeNull();
    const backstory = screen.getByRole("region", { name: "Backstory" });
    // The long About text, one paragraph each, rather than the Home intro (#84).
    expect(Array.from(backstory.querySelectorAll("p"), (p) => p.textContent)).toEqual(
      profileData.about,
    );
    expect(within(backstory).queryByText(profileData.bio)).toBeNull();
  });

  it("shows the character stats computed from the content data", async () => {
    render(await AboutPage());
    const grid = screen.getByLabelText("Character stats");
    const terms = within(grid)
      .getAllByRole("term")
      .map((t) => t.textContent);
    const values = within(grid)
      .getAllByRole("definition")
      .map((d) => d.textContent);
    const technologies = new Set(
      projectsData.flatMap((p) => p.tech.map((t) => t.trim().toLowerCase())),
    );
    const companies = new Set(experienceData.map((e) => e.company.trim().toLowerCase()));
    expect(terms).toEqual([
      "Quests completed",
      "Skills unlocked",
      "Guilds joined",
      "Class",
      "Currently learning",
    ]);
    expect(values).toEqual([
      String(projectsData.length),
      String(technologies.size),
      String(companies.size),
      profileData.characterClass,
      profileData.currentlyLearning.join(" · "),
    ]);
  });

  it("shows every skill map branch and node with its rank ring and accessible name", async () => {
    render(await AboutPage());
    const skills = screen.getByRole("region", { name: "Skills" });
    expect(within(skills).getByRole("button", { name: /^Start, / })).toBeInTheDocument();
    const branches = within(skills).getAllByTestId("skill-branch");
    expect(branches).toHaveLength(profileData.skillTree.length);
    profileData.skillTree.forEach((branch, branchIndex) => {
      const group = branches[branchIndex];
      expect(group).toHaveAccessibleName(`${branch.name} branch`);
      expect(
        within(group).getByRole("button", {
          name: `${branch.name} branch, ${branch.skills.length} skills`,
        }),
      ).toBeInTheDocument();
      const nodes = within(group).getAllByTestId("skill-node");
      expect(nodes).toHaveLength(branch.skills.length);
      const names = new Map(branch.skills.map((skill) => [skill.id, skill.name]));
      branch.skills.forEach((skill, index) => {
        const item = nodes[index];
        const rank = skill.rank as keyof typeof RANK_PIPS;
        const requires = ("requires" in skill ? (skill.requires ?? []) : []).map((id) =>
          names.get(id)!,
        );
        expect(item).toHaveAttribute("role", "button");
        expect(item).toHaveAccessibleName(
          new RegExp(
            `^${escapeRegExp(`${skill.name}, ${rankLabel(rank)}`)}${requires.length > 0 ? ", requires " : "$"}`,
          ),
        );
        const ring = within(item).getByTestId("rank-ring");
        expect(ring).toHaveAttribute("aria-hidden", "true");
        expect(ring.querySelectorAll('[data-lit="true"]')).toHaveLength(RANK_PIPS[rank]);
        expect(ring.querySelectorAll("[data-lit]")).toHaveLength(3);
      });
    });
    // Every skill name is drawn on the map.
    expect(
      within(skills)
        .getAllByTestId("skill-name")
        .map((name) => name.textContent),
    ).toEqual(profileData.skillTree.flatMap((branch) => branch.skills.map((skill) => skill.name)));
    // One spoke per hub, one link per skill on a hub and one per requires.
    const skillList = profileData.skillTree.flatMap((branch) => branch.skills);
    const expectedEdges =
      profileData.skillTree.length +
      skillList.reduce(
        (total, skill) =>
          total + Math.max(1, "requires" in skill ? (skill.requires?.length ?? 0) : 0),
        0,
      );
    expect(within(skills).getAllByTestId("skill-edge")).toHaveLength(expectedEdges);
  });

  it("marks the currently learning skill as Learning in the tree", async () => {
    render(await AboutPage());
    for (const name of profileData.currentlyLearning) {
      expect(screen.getByRole("button", { name: new RegExp(`^${name}, Learning`) })).toBeVisible();
    }
  });

  it("shows a skill's project and company usage in its card, linked when used", async () => {
    render(await AboutPage());
    // A representative sample keeps this fast (each card open re-renders the whole map): skills
    // used and unused by projects and by companies, and the start node. A branch hub has no
    // card: it collapses its branch.
    const skills = profileData.skillTree.flatMap((branch) => branch.skills);
    const sample = [
      skills.find((skill) => projectsUsing(skill.name).length > 0),
      skills.find((skill) => projectsUsing(skill.name).length === 0),
      skills.find((skill) => companiesUsing(skill.name).length > 0),
      skills.find((skill) => companiesUsing(skill.name).length === 0),
    ];
    expect(sample[0]).toBeDefined();
    for (const skill of new Set(sample)) {
      if (!skill) continue;
      fireEvent.click(
        screen.getByRole("button", { name: new RegExp(`^${escapeRegExp(skill.name)},`) }),
      );
      const details = screen.getByRole("dialog", { name: skill.name });
      const encoded = encodeURIComponent(skill.name);
      expectUsageLine(
        details,
        skill.name,
        projectsUsing(skill.name).length,
        ["project", "projects"],
        `/projects?tech=${encoded}`,
      );
      expectUsageLine(
        details,
        skill.name,
        companiesUsing(skill.name).length,
        ["company", "companies"],
        `/experience?tech=${encoded}`,
      );
    }
    const branch = profileData.skillTree[0];
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${branch.name} branch,`) }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: new RegExp(`^${branch.name} branch,`) }),
    ).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: /^Start, / }));
    expect(screen.getByRole("dialog", { name: profileData.name })).toBeInTheDocument();
  });

  it("has no percentage or progress bars", async () => {
    const { container } = render(await AboutPage());
    expect(screen.queryAllByRole("progressbar")).toHaveLength(0);
    expect(screen.queryAllByRole("meter")).toHaveLength(0);
    expect(container.querySelector("progress, meter")).toBeNull();
    expect(container.textContent).not.toMatch(/\d\s*%/);
  });

  // docs/DESIGN.md: no age signals and no dates anywhere.
  it("shows no age signals and no dates", async () => {
    const { container } = render(await AboutPage());
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\byears?\b|\bsince\b|\bpresent\b|\bage\b/i);
    expect(text).not.toMatch(/\b(19|20)\d{2}\b/);
    expect(text).not.toMatch(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\w* \d/i);
  });

  it("runs the rank ring unlock animation only under motion-safe", async () => {
    render(await AboutPage());
    const pips = screen.getAllByTestId("rank-segment");
    for (const pip of pips) {
      const classes = (pip.getAttribute("class") ?? "").split(/\s+/);
      expect(classes).not.toContain("animate-pip-unlock");
      if (pip.dataset.lit === "true") expect(classes).toContain("motion-safe:animate-pip-unlock");
      else expect(classes.some((c) => c.includes("animate"))).toBe(false);
    }
  });
});
