import { expect, test, type Page } from "@playwright/test";

/** The four main roles, which publish their dates and start open (#41). */
const MAIN_IDS = ["bigpanda", "sap-gigya", "eve-sleep", "born-group"];

interface ApiEntry {
  id: string;
  tech: string[];
  role: string;
  company: string;
  featured: boolean;
  startDate?: string;
  endDate?: string | null;
}

/** An earlier role with tags to expand (Wide Digital and Digital Infinity have none). */
const EXPANDABLE_EARLIER = "contractor";

/** The published entries, newest first. */
async function entries(page: Page): Promise<ApiEntry[]> {
  return (await page.request.get("/api/experience")).json();
}

/** A role's list item by entry id. */
function role(page: Page, id: string) {
  return page.locator(`[id="quest-role-${id}"]`);
}

/** Opens every closed disclosure, so the widest layout is measured. */
async function openEverything(page: Page) {
  await page.evaluate(() => {
    for (const details of document.querySelectorAll("details")) details.open = true;
  });
}

test.describe("experience page (#41)", () => {
  test("main roles are open h2 cards; every earlier role is visible, collapsed, after a divider", async ({
    page,
  }) => {
    const all = await entries(page);
    await page.goto("/experience");
    for (const entry of all) {
      const item = role(page, entry.id);
      const details = item.getByTestId("quest-chapter");
      if (entry.featured) {
        await expect(details).toHaveAttribute("open", "");
        await expect(item.getByRole("heading", { level: 2, name: entry.role })).toBeVisible();
        await expect(item.getByTestId("quest-company")).toHaveText(entry.company);
      } else {
        // Always visible: title and company, even while collapsed.
        await expect(item.getByRole("heading", { level: 3, name: entry.role })).toBeVisible();
        await expect(item.getByTestId("quest-company")).toBeVisible();
        if ((await details.count()) > 0) await expect(details).not.toHaveAttribute("open");
      }
    }
    expect(all.filter((e) => e.featured).map((e) => e.id)).toEqual(MAIN_IDS);
    await expect(
      page
        .getByTestId("earlier-divider")
        .getByRole("heading", { level: 2, name: "Earlier experience" }),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/guild|chapter/i);
    await expect(role(page, "bigpanda").getByTestId("company-description")).toHaveText(
      "AI observability startup · ~300 people",
    );
    // The role summary ("my main role there") opens the body, and is not repeated as a bullet.
    const summary = role(page, "bigpanda").getByTestId("quest-summary");
    await expect(summary).toHaveText(/^Served as BigPanda's forward deployed engineer/);
    await expect(role(page, "bigpanda").locator("li", { hasText: /^Served as/ })).toHaveCount(0);
    await expect(page.getByTestId("loot")).toHaveCount(0);
  });

  test("dates show for the main roles only, top right in the card on desktop", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const html = await (await page.request.get("/experience")).text();
    expect(html).not.toMatch(/\b(19|20)\d{2}-\d{2}\b/);
    expect(html).not.toMatch(/\b\d+\s*(yrs?|years?)\b/i);
    await page.goto("/experience");
    for (const id of MAIN_IDS) {
      await expect(role(page, id).getByTestId("quest-dates")).toHaveCount(1);
    }
    const first = role(page, "bigpanda");
    const dates = first.getByTestId("quest-dates");
    await expect(dates).toBeVisible();
    await expect(dates).toHaveText("Nov 2022 – Jun 2026");
    // Inside the card, level with the title, at its right; muted, never the accent colour.
    const [dateBox, cardBox, titleBox, companyBox] = await Promise.all([
      dates.boundingBox(),
      first.getByTestId("quest-chapter").boundingBox(),
      first.getByRole("heading", { level: 2 }).boundingBox(),
      first.getByTestId("quest-company").boundingBox(),
    ]);
    expect(dateBox!.x).toBeGreaterThan(cardBox!.x + cardBox!.width / 2);
    expect(dateBox!.x + dateBox!.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width);
    expect(
      Math.abs(dateBox!.y + dateBox!.height / 2 - (titleBox!.y + titleBox!.height / 2)),
    ).toBeLessThan(6);
    expect(dateBox!.y).toBeLessThan(companyBox!.y);
    const colour = (el: Element) => getComputedStyle(el).color;
    expect(await dates.evaluate(colour)).toBe(
      await first.getByTestId("company-description").evaluate(colour),
    );
    await expect(dates).toHaveCSS("text-shadow", "none");
    // The card starts right of the rail: no date gutter any more.
    const nodeBox = (await first.getByTestId("chapter-node").boundingBox())!;
    expect(cardBox!.x - (nodeBox.x + nodeBox.width)).toBeLessThan(48);
    await openEverything(page);
    const earlier = page.locator('[data-variant="earlier"]');
    for (const text of await earlier.allInnerTexts()) {
      expect(text).not.toMatch(/\b(19|20)\d{2}\b|\bpresent\b/i);
    }
    await expect(earlier.getByTestId("quest-dates")).toHaveCount(0);
  });

  test("dates sit under the company on phones", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/experience");
    const first = role(page, "bigpanda");
    const dates = first.getByTestId("quest-dates");
    await expect(dates).toHaveCount(1);
    await expect(dates).toBeVisible();
    await expect(dates).toHaveText("Nov 2022 – Jun 2026");
    const [company, box, description] = await Promise.all([
      first.getByTestId("quest-company").boundingBox(),
      dates.boundingBox(),
      first.getByTestId("company-description").boundingBox(),
    ]);
    // Directly under the company line, above the company description, left-aligned with it.
    expect(box!.y).toBeGreaterThanOrEqual(company!.y + company!.height - 1);
    expect(box!.y - (company!.y + company!.height)).toBeLessThan(8);
    expect(box!.y + box!.height).toBeLessThanOrEqual(description!.y + 1);
    expect(Math.abs(box!.x - company!.x)).toBeLessThan(1);
  });

  test("Key achievements sit before the log and open the role they were earned at", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/experience");
    const section = page.getByRole("region", { name: "Key achievements" });
    await expect(section.getByTestId("key-achievement")).toHaveCount(4);
    // Close BigPanda first, so the jump visibly opens it again.
    const bigpanda = role(page, "bigpanda");
    await bigpanda.locator("summary").click();
    await expect(bigpanda.getByTestId("quest-chapter")).not.toHaveAttribute("open");
    const link = section.getByRole("link", { name: "Earned at BigPanda" }).last();
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(bigpanda.getByTestId("quest-chapter")).toHaveAttribute("open", "");
    await expect(bigpanda.locator("summary")).toBeFocused();
    await expect(bigpanda.locator("summary")).toBeInViewport();
    expect(new URL(page.url()).hash).toBe("#quest-role-bigpanda");
  });

  test("an earlier role expands with mouse and keyboard", async ({ page }) => {
    await page.goto("/experience");
    const older = role(page, EXPANDABLE_EARLIER).getByTestId("quest-chapter");
    await expect(older).not.toHaveAttribute("open");
    await expect(older.getByTestId("quest-summary")).toBeVisible();
    await older.locator("summary").click();
    await expect(older).toHaveAttribute("open", "");
    await expect(older.getByRole("list", { name: /^Technologies used at/ })).toBeVisible();
    await older.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(older).not.toHaveAttribute("open");
    await page.keyboard.press("Space");
    await expect(older).toHaveAttribute("open", "");
  });

  test("a main role collapses and re-opens with a touch tap", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/experience");
    const second = page.getByTestId("quest-chapter").nth(1);
    await second.locator("summary").tap();
    await expect(second).not.toHaveAttribute("open");
    await second.locator("summary").tap();
    await expect(second).toHaveAttribute("open", "");
    await context.close();
  });

  test("the Class progression jumps to and opens an older role", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const all = await entries(page);
    await page.goto("/experience");
    const nav = page.getByRole("navigation", { name: "Class progression" });
    await expect(nav).toBeVisible();
    await expect(nav.getByRole("link")).toHaveText(all.map((e) => e.role));
    const oldest = all[all.length - 1];
    await nav.getByRole("link", { name: oldest.role }).click();
    const item = role(page, oldest.id);
    await expect(item.getByTestId("quest-chapter")).toHaveAttribute("open", "");
    await expect(item.locator("summary")).toBeFocused();
    await expect(item.getByRole("heading", { level: 3, name: oldest.role })).toBeInViewport();
    expect(new URL(page.url()).hash).toBe(`#quest-role-${oldest.id}`);
    // The sidebar stays on screen (sticky) after the jump.
    await expect(nav).toBeInViewport();
  });

  test("a #quest-role- hash opens that role on load", async ({ page }) => {
    await page.goto(`/experience#quest-role-${EXPANDABLE_EARLIER}`);
    await expect(role(page, EXPANDABLE_EARLIER).getByTestId("quest-chapter")).toHaveAttribute(
      "open",
      "",
    );
  });

  for (const [width, outside] of [
    // The page is 80 rem wide (#67): the margin fits the track from 1760 px (3xl).
    [1280, false],
    [1440, false],
    [1536, false],
    [1760, true],
    [1920, true],
  ] as const) {
    test(`Class progression at ${width} px sits ${outside ? "in the page margin" : "inside the content"}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/experience");
      const nav = page.getByRole("navigation", { name: "Class progression" });
      await expect(nav).toBeVisible();
      const [navBox, logBox, achievementsBox] = await Promise.all([
        nav.boundingBox(),
        page.getByTestId("quest-log").boundingBox(),
        page.getByTestId("key-achievements").boundingBox(),
      ]);
      const contentRight = achievementsBox!.x + achievementsBox!.width;
      expect(navBox!.x).toBeGreaterThan(logBox!.x + logBox!.width);
      expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(width);
      if (outside) {
        // Out in the margin; the log keeps the whole content width.
        expect(navBox!.x).toBeGreaterThan(contentRight);
        expect(Math.abs(logBox!.x + logBox!.width - contentRight)).toBeLessThan(1);
      } else {
        expect(navBox!.x + navBox!.width).toBeLessThanOrEqual(contentRight + 0.5);
      }
      // Sticky: still on screen after scrolling down the log.
      await page.mouse.wheel(0, 1500);
      await expect(nav).toBeInViewport();
    });
  }

  test("the Class progression is hidden on phones", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/experience");
    await expect(page.getByTestId("class-progression")).toBeHidden();
  });

  test("a skill tag opens that skill's card on the About map; plain tags are not links", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/experience");
    const stack = role(page, "bigpanda").getByRole("list", { name: /^Technologies used at/ });
    // "Schema-driven generation" is a skill; every BigPanda tag is, so check an SAP one.
    const sap = role(page, "sap-gigya").getByRole("list", { name: /^Technologies used at/ });
    await expect(sap.getByText("SAP Customer Data Cloud").locator("xpath=ancestor::a")).toHaveCount(
      0,
    );
    const react = stack.getByRole("link", { name: /^React, open on the skill map/ });
    await expect(react).toHaveAttribute("href", "/about?skill=react#skills");
    const box = (await react.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    await react.click();
    await expect(page).toHaveURL(/\/about\?skill=react#skills$/);
    const skills = page.locator("#skills");
    const card = skills.getByRole("dialog", { name: "React" });
    await expect(card).toBeVisible();
    await expect(card).toBeInViewport();
    // Centred: the open node (the card's emblem) sits in the middle of the map frame.
    const frame = (await page.getByTestId("skill-map-frame").boundingBox())!;
    await expect
      .poll(async () => {
        const cardBox = (await card.boundingBox())!;
        return Math.abs(cardBox.x + cardBox.width / 2 - (frame.x + frame.width / 2));
      })
      .toBeLessThan(4);
    // Focus moved into the card.
    await expect.poll(() => card.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  });

  test("a full page load of a skill link opens the card too", async ({ page }) => {
    await page.goto("/about?skill=python#skills");
    await expect(page.locator("#skills").getByRole("dialog", { name: "Python" })).toBeVisible();
  });

  for (const width of [375, 768, 1024, 1280, 1440, 1536, 1760, 1920]) {
    test(`no horizontal overflow at ${width} px with everything open`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/experience");
      await openEverything(page);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
      // Nothing in main pokes out of the viewport sideways.
      const outside = await page.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        return [...document.querySelectorAll("main *")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.width > 0 && (r.right > vw + 0.5 || r.left < -0.5);
          })
          .map((el) => el.outerHTML.slice(0, 80));
      });
      expect(outside).toEqual([]);
    });
  }

  test("under reduced motion the jump is instant and nothing animates", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 900 });
    const all = await entries(page);
    await page.goto("/experience");
    const older = all.find((e) => e.id === EXPANDABLE_EARLIER)!;
    await page
      .getByRole("navigation", { name: "Class progression" })
      .getByRole("link", { name: older.role })
      .click();
    const item = role(page, older.id);
    // Instant: in view straight away, with no smooth scroll in progress.
    await expect(item.locator("summary")).toBeInViewport();
    await expect(item.getByTestId("chapter-body")).toHaveCSS("animation-name", "none");
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => {
          // The reduced-motion baseline leaves 0.01 ms transitions; anything longer is motion.
          const duration = Number(a.effect?.getComputedTiming().duration ?? 0);
          return a.playState === "running" && duration > 0.02;
        })
        .map((a) => String((a as CSSAnimation).animationName ?? "transition")),
    );
    expect(running).toEqual([]);
  });

  test.describe("?tech filter (#82)", () => {
    test("shows only the matching roles; Show all roles clears the filter", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      const all = await entries(page);
      // The tag used by the most roles, so the filter keeps several but not all of them.
      const counts = new Map<string, number>();
      for (const entry of all) {
        for (const tech of entry.tech) counts.set(tech, (counts.get(tech) ?? 0) + 1);
      }
      const [tech] = [...counts].sort((a, b) => b[1] - a[1])[0];
      const key = tech.trim().toLowerCase();
      const matching = all.filter((e) => e.tech.some((t) => t.trim().toLowerCase() === key));

      await page.goto(`/experience?tech=${encodeURIComponent(tech.toUpperCase())}`);
      const filter = page.getByRole("region", { name: `Roles using ${tech}` });
      await expect(filter).toBeVisible();
      const roles = page.getByTestId("quest-log").locator('li[id^="quest-role-"]');
      expect(await roles.evaluateAll((items) => items.map((li) => li.id))).toEqual(
        matching.map((e) => `quest-role-${e.id}`),
      );
      // Key achievements describe the whole career, so they are hidden while filtering; the
      // Class progression lists only the matching roles.
      await expect(page.getByTestId("key-achievements")).toHaveCount(0);
      await expect(page.getByTestId("class-step")).toHaveCount(matching.length);

      await filter.getByRole("link", { name: "Show all roles" }).click();
      await expect(page).toHaveURL(/\/experience$/);
      await expect(roles).toHaveCount(all.length);
      await expect(page.getByTestId("key-achievements")).toBeVisible();
    });

    test("an unknown ?tech value shows the empty state without echoing it", async ({ page }) => {
      const response = await page.goto("/experience?tech=does-not-exist");
      expect(response?.status()).toBe(200);
      await expect(
        page.getByRole("heading", { level: 2, name: "No matching roles" }),
      ).toBeVisible();
      await expect(page.getByText("No roles use that technology yet.")).toBeVisible();
      await expect(page.getByTestId("quest-log")).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText("does-not-exist");
    });
  });
});
