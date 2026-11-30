import { expect, test, type Page } from "@playwright/test";

/**
 * The Home title screen's "world map" (#38): every portal reaches its section, the Skills
 * portal lands on the About skill map, the page never scrolls sideways, and the skill map
 * preview twinkles only when motion is allowed.
 */

/** Horizontal overflow of the page, in CSS px (0 or less: no sideways scrolling). */
function overflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** Animations running on the preview's nodes. */
function previewAnimations(page: Page) {
  return page.getByTestId("skill-preview").evaluate((svg) =>
    svg
      .getAnimations({ subtree: true })
      .filter((animation) => animation.playState === "running")
      .map((animation) => (animation as CSSAnimation).animationName),
  );
}

test.describe("home world map", () => {
  const portals = [
    { region: "Skills", link: /^Explore the skill map/, url: /\/about#skills$/ },
    { region: "Experience", link: /^Open the quest log/, url: /\/experience$/ },
    { region: "Featured projects", link: /^All \d+ quests$/, url: /\/projects$/ },
    { region: "Join the party", link: /^Send a message$/, url: /\/contact$/ },
  ];

  for (const portal of portals) {
    test(`the ${portal.region} portal reaches its section`, async ({ page }) => {
      await page.goto("/");
      const link = page.getByRole("region", { name: portal.region }).getByRole("link", {
        name: portal.link,
      });
      await link.scrollIntoViewIfNeeded();
      await link.click();
      await expect(page).toHaveURL(portal.url);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  }

  test("a click anywhere on the Skills portal lands on the About skill map", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const portal = page.getByTestId("skills-portal");
    await portal.scrollIntoViewIfNeeded();
    // The decorative preview (it takes no pointer events), not the link text: the stretched
    // link covers the whole panel.
    const preview = (await page.getByTestId("skill-preview").boundingBox())!;
    await page.mouse.click(preview.x + preview.width / 2, preview.y + preview.height / 2);
    await expect(page).toHaveURL(/\/about#skills$/);
    const skills = page.locator("#skills");
    await expect(skills).toHaveCount(1);
    await expect(skills.getByRole("heading", { level: 2, name: "Skills" })).toBeInViewport();
    await expect(skills.getByTestId("skill-map")).toBeInViewport();
    // The heading clears the sticky header.
    const header = await page.locator("header").first().boundingBox();
    const heading = await skills.getByRole("heading", { name: "Skills" }).boundingBox();
    expect(heading!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  });

  test("a direct visit to /about#skills scrolls to the skill map", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/about#skills");
    await expect(page.locator("#skills").getByTestId("skill-map")).toBeInViewport();
  });

  test("portals are keyboard reachable with a visible focus ring", async ({ page }) => {
    await page.goto("/");
    const link = page.getByRole("link", { name: /^Explore the skill map/ });
    await link.focus();
    await expect(link).toBeFocused();
    const outline = await link.evaluate((el) => getComputedStyle(el, "::after").outlineStyle);
    expect(outline).toBe("solid");
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
  });

  for (const width of [375, 1024, 1280]) {
    test(`home has no horizontal overflow at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      for (const testId of ["skills-portal", "experience-portal", "projects-portal"]) {
        const box = (await page.getByTestId(testId).boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
    });
  }

  test("the skill map preview twinkles when motion is allowed", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/");
    await expect(page.getByTestId("skill-preview-node").first()).toHaveCSS(
      "animation-name",
      "star-twinkle",
    );
    expect((await previewAnimations(page)).length).toBeGreaterThan(0);
  });

  test("reduced motion stills the skill map preview", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const nodes = page.getByTestId("skill-preview-node");
    const names = await nodes.evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).animationName),
    );
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names)).toEqual(new Set(["none"]));
    expect(await previewAnimations(page)).toEqual([]);
    await page.getByTestId("skills-portal").hover();
    expect(await previewAnimations(page)).toEqual([]);
  });

  test("the command palette offers Skills, which opens the About skill map", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.keyboard.type("Skills");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/about#skills$/);
    await expect(page.locator("#skills").getByTestId("skill-map")).toBeInViewport();
  });
});
