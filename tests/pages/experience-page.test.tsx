import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Experience } from "@/lib/schemas";
import { formatMonth } from "@/lib/format";
import {
  SHOWN_DATES,
  expectedDateRange,
  experienceFixtures,
  makeExperience,
  makeProfile,
} from "../fixtures";

/** Every way an entry's dates could show up in markup: raw months, formatted months, the range. */
function dateStrings(entry: Experience): string[] {
  const { startDate, endDate } = entry;
  if (startDate === undefined || endDate === undefined) return [];
  const months = [startDate, endDate].filter((d): d is string => d !== null);
  return [...months, ...months.map(formatMonth), expectedDateRange(startDate, endDate)];
}

/** Duration wording that must never appear on the page. */
const FORBIDDEN_TEXT = [
  /\b\d+\s*(yrs?|years?|mos?|months?)\b/i,
  /\bprevious(ly)?\b/i,
  /\bsince\b/i,
];

const featured = experienceFixtures.filter((e) => e.featured);
const others = experienceFixtures.filter((e) => !e.featured);

/**
 * A profile whose skill map has TypeScript and Python, so those tags link to it, and two
 * achievements: one earned at Orbit Systems, one pointing at a role that is not published.
 */
const profile = makeProfile({
  achievements: [
    { value: "40+", label: "Pipelines shipped", experienceId: "orbit" },
    { value: "−80%", label: "Onboarding time", experienceId: "nowhere" },
  ],
  skillTree: [
    {
      id: "code",
      name: "Code",
      skills: [
        { id: "typescript", name: "TypeScript", rank: "mastered" },
        { id: "python", name: "Python", rank: "proficient" },
      ],
    },
  ],
});

/** The Experience page component, as loaded by {@link loadPage}. */
type ExperiencePageComponent = typeof import("@/app/experience/page").default;

/** Props for the Experience page, with the given search params. */
function pageProps(search: Record<string, string | string[]> = {}) {
  return {
    params: Promise.resolve({}),
    searchParams: Promise.resolve(search),
  } as Parameters<ExperiencePageComponent>[0];
}

/**
 * Renders the Experience page and waits for its Suspense-wrapped log (a promise child) to
 * resolve; the awaited `act` lets React retry the suspended boundary.
 *
 * @param ExperiencePage - The page component from {@link loadPage}.
 * @param search - The URL's search params, e.g. `{ tech: "React" }`.
 * @returns The Testing Library render result.
 */
async function renderPage(
  ExperiencePage: ExperiencePageComponent,
  search: Record<string, string | string[]> = {},
) {
  const result = await act(async () => render(ExperiencePage(pageProps(search))));
  expect(screen.queryByText("Loading quest log…")).not.toBeInTheDocument();
  return result;
}

/**
 * The page's server HTML once every Suspense boundary has resolved.
 *
 * @param ExperiencePage - The page component from {@link loadPage}.
 * @returns The complete HTML string.
 */
async function renderPageToHtml(ExperiencePage: ExperiencePageComponent): Promise<string> {
  const stream = await renderToReadableStream(ExperiencePage(pageProps()));
  await stream.allReady;
  return new Response(stream).text();
}

/** Loads the Experience page with the fixture repository. */
async function loadPage({ entries = experienceFixtures }: { entries?: Experience[] } = {}) {
  vi.resetModules();
  vi.doMock("@/lib/data", () => ({
    getRepository: () => ({
      getExperience: async () => entries,
      getProfile: async () => profile,
    }),
  }));
  const { default: ExperiencePage } = await import("@/app/experience/page");
  return ExperiencePage;
}

afterEach(() => {
  vi.doUnmock("@/lib/data");
});

describe("ExperiencePage quest log", () => {
  it("renders the featured roles as open cards on the log, newest first", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    expect(screen.getByText("Quest log")).toHaveClass("font-mono");
    const log = screen.getByTestId("quest-log");
    // Two lists share the rail: one item per role, and nothing else, in each.
    const mainList = within(log).getByRole("list", { name: "Main roles" });
    expect(mainList.tagName).toBe("OL");
    expect([...mainList.children].map((li) => li.id)).toEqual(
      featured.map((e) => `quest-role-${e.id}`),
    );
    const chapters = within(log).getAllByTestId("quest-chapter") as HTMLDetailsElement[];
    expect(chapters).toHaveLength(experienceFixtures.length);
    featured.forEach((entry, index) => {
      const chapter = chapters[index];
      expect(chapter.open).toBe(true);
      const summary = chapter.querySelector("summary") as HTMLElement;
      expect(within(summary).getByRole("heading", { level: 2 })).toHaveTextContent(entry.role);
      expect(within(summary).getByTestId("quest-company")).toHaveTextContent(entry.company);
      expect(summary.textContent).not.toMatch(/chapter/i);
      expect(chapter.closest("li")).toHaveAttribute("id", `quest-role-${entry.id}`);
    });
  });

  it("lists every earlier role, always visible and collapsed, after an Earlier experience divider", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    const log = screen.getByTestId("quest-log");
    const divider = within(log).getByTestId("earlier-divider");
    expect(within(divider).getByRole("heading", { level: 2 })).toHaveTextContent(
      "Earlier experience",
    );
    // The heading sits between the lists (not inside one) and names the earlier list.
    expect(divider.tagName).not.toBe("LI");
    const earlierList = within(log).getByRole("list", { name: "Earlier experience" });
    expect(earlierList.tagName).toBe("OL");
    expect(
      divider.compareDocumentPosition(earlierList) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const earlier = [...earlierList.children] as HTMLElement[];
    expect(earlier.every((item) => item.dataset.variant === "earlier")).toBe(true);
    expect(earlier.map((item) => item.id)).toEqual(others.map((e) => `quest-role-${e.id}`));
    earlier.forEach((item, index) => {
      const details = within(item).getByTestId("quest-chapter") as HTMLDetailsElement;
      expect(details.open).toBe(false);
      // The title and company stay visible while collapsed.
      const summary = details.querySelector("summary") as HTMLElement;
      expect(within(summary).getByRole("heading", { level: 3 })).toHaveTextContent(
        others[index].role,
      );
      expect(within(summary).getByTestId("quest-company")).toHaveTextContent(
        others[index].company.trim(),
      );
    });
    expect(screen.queryByTestId("other-guilds-group")).toBeNull();
    expect(document.body.textContent).not.toMatch(/guild|chapter/i);
  });

  it("shows an earlier role with nothing to expand as a plain card with its summary", async () => {
    const plain = makeExperience({
      id: "plain",
      company: "Plain Co",
      role: "Builder",
      summary: "Built things.",
      highlights: [],
      tech: [],
      startDate: undefined,
      endDate: undefined,
      order: 1,
    });
    const ExperiencePage = await loadPage({ entries: [experienceFixtures[0], plain] });
    await renderPage(ExperiencePage);
    const item = document.getElementById("quest-role-plain") as HTMLElement;
    expect(within(item).queryByTestId("quest-chapter")).toBeNull();
    expect(within(item).queryByTestId("chapter-marker")).toBeNull();
    expect(within(item).getByTestId("quest-summary")).toHaveTextContent("Built things.");
    expect(item).toHaveAttribute("tabindex", "-1");
  });

  it("keeps every chapter's content in the DOM", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    for (const entry of experienceFixtures) {
      for (const highlight of entry.highlights) {
        expect(screen.getByText(highlight, { exact: true })).toBeInTheDocument();
      }
    }
  });

  // jsdom has no keyboard activation for <summary>; Enter/Space is covered in e2e.
  it("expands an earlier role with a click", async () => {
    const user = userEvent.setup();
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    const item = document.getElementById(`quest-role-${others[0].id}`) as HTMLElement;
    const older = within(item).getByTestId("quest-chapter") as HTMLDetailsElement;
    await user.click(older.querySelector("summary") as HTMLElement);
    expect(older.open).toBe(true);
    await user.click(older.querySelector("summary") as HTMLElement);
    expect(older.open).toBe(false);
  });

  it("marks only the ongoing role as Current", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    const chapters = screen.getAllByTestId("quest-chapter");
    expect(within(chapters[0]).getByText("Current")).toBeInTheDocument();
    for (const chapter of chapters.slice(1)) {
      expect(within(chapter).queryByText("Current")).not.toBeInTheDocument();
    }
  });

  it("links tags that match a skill to the About skill map; others stay plain", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    const [nova] = screen.getAllByRole("list", { name: "Technologies used at Nova Labs" });
    expect(within(nova).getByRole("link", { name: /^TypeScript/ })).toHaveAttribute(
      "href",
      "/about?skill=typescript#skills",
    );
    expect(within(nova).queryByRole("link", { name: /Next\.js/ })).not.toBeInTheDocument();
    expect(within(nova).getByText("Next.js").closest("a")).toBeNull();
    const orbit = screen.getByRole("list", { name: "Technologies used at Orbit Systems" });
    expect(within(orbit).getByRole("link", { name: /^Python/ })).toHaveAttribute(
      "href",
      "/about?skill=python#skills",
    );
  });

  it("lists every role title in the Class progression nav, linking to its anchor", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    const nav = screen.getByRole("navigation", { name: "Class progression", hidden: true });
    const links = within(nav).getAllByRole("link", { hidden: true });
    expect(links.map((link) => link.textContent)).toEqual(experienceFixtures.map((e) => e.role));
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      experienceFixtures.map((e) => `#quest-role-${e.id}`),
    );
    expect(nav.textContent).not.toMatch(/\b(19|20)\d{2}\b|\blv\b|\blevel \d/i);
  });

  it("turns the reveal animations and marker transitions off under reduced motion", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    for (const body of screen.getAllByTestId("chapter-body")) {
      // motion-safe: so the reveal only exists without a reduced-motion preference; a plain
      // motion-reduce:animate-none could not override the higher-specificity group-open rule.
      expect(body).toHaveClass("motion-safe:group-open:animate-chapter-reveal");
      expect(body.className).not.toMatch(/(^|\s)group-open:animate-/);
    }
    for (const marker of screen.getAllByTestId("chapter-marker")) {
      // The turn exists only under motion-safe: no unconditional transition.
      expect(marker).toHaveClass("motion-safe:transition-transform");
      expect(marker.getAttribute("class")).not.toMatch(/(^|\s)transition-/);
      expect(marker).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("shows Key achievements before the log, linking each to the role it was earned at", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    const section = screen.getByRole("region", { name: "Key achievements" });
    const items = within(section).getAllByTestId("key-achievement");
    expect(items.map((item) => item.textContent)).toEqual([
      "40+Pipelines shippedEarned at Orbit Systems",
      "−80%Onboarding time",
    ]);
    expect(within(items[0]).getByRole("link", { name: "Earned at Orbit Systems" })).toHaveAttribute(
      "href",
      "#quest-role-orbit",
    );
    // An unknown role gets no link.
    expect(within(items[1]).queryByRole("link")).toBeNull();
    expect(
      section.compareDocumentPosition(screen.getByTestId("quest-log")) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("keeps the empty state", async () => {
    const ExperiencePage = await loadPage({ entries: [] });
    await renderPage(ExperiencePage);
    expect(screen.getByText("No experience entries published yet.")).toBeInTheDocument();
    expect(screen.queryByTestId("quest-log")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation", { hidden: true })).not.toBeInTheDocument();
  });
});

describe("ExperiencePage dates", () => {
  const dated = experienceFixtures.filter((e) => SHOWN_DATES.includes(e.id));
  const hidden = experienceFixtures.filter((e) => !SHOWN_DATES.includes(e.id));

  it("shows the month range of every showDates role once, inside its card header", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    for (const entry of dated) {
      const item = document.getElementById(`quest-role-${entry.id}`) as HTMLElement;
      const copies = within(item).getAllByTestId("quest-dates");
      expect(copies).toHaveLength(1);
      expect(copies[0]).toHaveTextContent(
        expectedDateRange(entry.startDate!, entry.endDate ?? null),
      );
      expect(item.querySelector("summary")).toContainElement(copies[0]);
    }
    expect(screen.getAllByText(/Present$/).length).toBeGreaterThan(0);
  });

  it("puts no date of any other role in the HTML, and no durations anywhere", async () => {
    const ExperiencePage = await loadPage();
    const html = await renderPageToHtml(ExperiencePage);
    const { container } = await renderPage(ExperiencePage);
    expect(hidden.length).toBeGreaterThan(0);
    for (const entry of hidden) {
      for (const value of dateStrings(entry)) expect(html).not.toContain(value);
      const item = container.querySelector(`[id="quest-role-${entry.id}"]`) as HTMLElement;
      expect(within(item).queryByTestId("quest-dates")).not.toBeInTheDocument();
    }
    // Raw YYYY-MM values never reach the markup, even for the dated roles.
    expect(html).not.toMatch(/\b(19|20)\d{2}-(0[1-9]|1[0-2])\b/);
    for (const pattern of FORBIDDEN_TEXT) expect(container.textContent).not.toMatch(pattern);
  });
});

describe("ExperiencePage ?tech filter", () => {
  /** The role anchors in the quest log, in page order. */
  function roleIds(): string[] {
    return [...screen.getByTestId("quest-log").querySelectorAll('li[id^="quest-role-"]')].map(
      (li) => li.id,
    );
  }

  it("shows only the matching roles under a filter bar, without Key achievements", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage, { tech: " typescript " });
    const filter = screen.getByRole("region", { name: "Roles using TypeScript" });
    expect(within(filter).getByRole("link", { name: "Show all roles" })).toHaveAttribute(
      "href",
      "/experience",
    );
    expect(roleIds()).toEqual(["quest-role-nova-staff"]);
    expect(screen.queryByRole("region", { name: "Key achievements" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("earlier-divider")).not.toBeInTheDocument();
    // The Class progression lists only the matching roles.
    expect(
      within(screen.getByTestId("class-progression")).getAllByTestId("class-step"),
    ).toHaveLength(1);
  });

  it("keeps a matching earlier role under Earlier experience, with no empty main list", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage, { tech: "SQL" });
    expect(screen.getByRole("region", { name: "Roles using SQL" })).toBeInTheDocument();
    expect(roleIds()).toEqual(["quest-role-quanta"]);
    expect(screen.queryByRole("list", { name: "Main roles" })).not.toBeInTheDocument();
    expect(screen.getByTestId("earlier-divider")).not.toHaveClass("mt-10");
    expect(screen.getByRole("list", { name: "Earlier experience" })).toBeInTheDocument();
  });

  it("matches roles in both groups, keeping their order", async () => {
    const entries = experienceFixtures.map((entry) =>
      entry.id === "relay" ? { ...entry, tech: [...entry.tech, "TypeScript"] } : entry,
    );
    const ExperiencePage = await loadPage({ entries });
    await renderPage(ExperiencePage, { tech: "TypeScript" });
    expect(roleIds()).toEqual(["quest-role-nova-staff", "quest-role-relay"]);
    expect(screen.getByTestId("earlier-divider")).toHaveClass("mt-10");
  });

  it.each([["Haskell"], [""], ["   "]])(
    "shows the empty state for %j without echoing the value",
    async (tech) => {
      const ExperiencePage = await loadPage();
      await renderPage(ExperiencePage, { tech });
      expect(screen.getByRole("heading", { level: 2, name: "No matching roles" })).toBeVisible();
      expect(screen.getByText("No roles use that technology yet.")).toBeVisible();
      expect(screen.getByRole("link", { name: "Show all roles" })).toHaveAttribute(
        "href",
        "/experience",
      );
      expect(screen.queryByTestId("quest-log")).not.toBeInTheDocument();
      expect(screen.queryByTestId("class-progression")).not.toBeInTheDocument();
      if (tech.trim()) expect(document.body.textContent).not.toContain(tech);
    },
  );

  it("uses the first value of a repeated param", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage, { tech: ["Go", "SQL"] });
    expect(roleIds()).toEqual(["quest-role-nova-senior"]);
  });

  it("shows no filter bar without the param", async () => {
    const ExperiencePage = await loadPage();
    await renderPage(ExperiencePage);
    expect(screen.queryByTestId("experience-filter")).not.toBeInTheDocument();
    expect(roleIds()).toHaveLength(experienceFixtures.length);
  });
});
