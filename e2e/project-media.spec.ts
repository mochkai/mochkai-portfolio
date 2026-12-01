import { expect, test, type Page } from "@playwright/test";

/**
 * Project media (#43): the neutral media section with a click-to-load Lucid embed. Lucid is never
 * contacted for real: every request to lucid.app is answered by a local stub, so the tests do not
 * depend on Lucid being reachable (or the document being public).
 */

const EMBED_SRC = "https://lucid.app/documents/embedded/b5ca0cb0-a879-4c4e-862a-c267f6217b30";
const OPEN_URL = "https://lucid.app/lucidchart/b5ca0cb0-a879-4c4e-862a-c267f6217b30/view";
const MEDIA_PAGES = [
  "/projects/ai-integration-builder",
  "/projects/serverless-integration-platform",
];

/** Answers every lucid.app request with a stub page and records the URLs that were requested. */
async function stubLucid(page: Page): Promise<string[]> {
  const requested: string[] = [];
  await page.route("https://lucid.app/**", async (route) => {
    requested.push(route.request().url());
    await route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Lucid stub</title><p>Lucid stub</p>",
    });
  });
  return requested;
}

test.describe("project media", () => {
  for (const path of MEDIA_PAGES) {
    test(`${path} shows a captioned Lucid facade and loads nothing from Lucid`, async ({
      page,
    }) => {
      const requested = await stubLucid(page);
      await page.goto(path);
      await page.waitForLoadState("networkidle");

      const section = page.getByRole("region", { name: "Media" });
      const figure = section.getByRole("figure", {
        name: "Reference architecture — my redesign of the concept (Lucid)",
      });
      await expect(figure).toBeVisible();
      await expect(figure.getByText("Interactive viewer provided by Lucid.")).toBeVisible();
      await expect(figure.getByRole("button", { name: "Load interactive diagram" })).toBeVisible();
      const open = figure.getByRole("link", { name: /^Open in Lucid.*opens in a new tab/ });
      await expect(open).toHaveAttribute("href", OPEN_URL);
      await expect(open).toHaveAttribute("target", "_blank");
      await expect(open).toHaveAttribute("rel", "noopener noreferrer");

      await expect(page.locator("iframe")).toHaveCount(0);
      expect(requested).toEqual([]);
    });
  }

  test("the facade loads the titled Lucid iframe from the keyboard", async ({ page }) => {
    const requested = await stubLucid(page);
    await page.goto(MEDIA_PAGES[0]);
    const button = page.getByRole("button", { name: "Load interactive diagram" });
    await button.focus();
    await page.keyboard.press("Enter");

    const frame = page.locator("iframe");
    await expect(frame).toHaveCount(1);
    await expect(frame).toHaveAttribute("src", EMBED_SRC);
    await expect(frame).toHaveAttribute(
      "title",
      "No-Code Integration Platform reference architecture diagram",
    );
    await expect(frame).toBeFocused();
    await expect(button).toHaveCount(0);
    // The page's CSP lets the (stubbed) Lucid viewer render inside the frame.
    await expect(page.frameLocator("iframe").getByText("Lucid stub")).toBeVisible();
    expect(requested).toContain(EMBED_SRC);
  });

  test("a click loads the iframe too", async ({ page }) => {
    await stubLucid(page);
    await page.goto(MEDIA_PAGES[1]);
    await page.getByRole("button", { name: "Load interactive diagram" }).click();
    await expect(page.locator(`iframe[src="${EMBED_SRC}"]`)).toBeVisible();
  });

  for (const width of [375, 768, 1280, 1920]) {
    test(`fits ${width} px without horizontal scrolling, with a 44 px load button`, async ({
      page,
    }) => {
      await stubLucid(page);
      await page.setViewportSize({ width, height: 900 });
      await page.goto(MEDIA_PAGES[0]);
      const embed = page.getByTestId("media-embed");
      await embed.scrollIntoViewIfNeeded();

      const box = await embed.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(width);
      // Taller than wide on phones, a wide 16:10 from 640 px.
      if (width < 640) expect(box!.height).toBeGreaterThan(box!.width);
      else expect(box!.width / box!.height).toBeCloseTo(1.6, 1);

      const button = await page
        .getByRole("button", { name: "Load interactive diagram" })
        .boundingBox();
      expect(button!.height).toBeGreaterThanOrEqual(44);

      for (const state of ["facade", "loaded"]) {
        if (state === "loaded") {
          await page.getByRole("button", { name: "Load interactive diagram" }).click();
          await expect(page.locator("iframe")).toBeVisible();
        }
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${state} at ${width}px`).toBeLessThanOrEqual(0);
      }
    });
  }

  test("projects without media have no media section", async ({ page }) => {
    await page.goto("/projects/mochkai-portfolio");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Media" })).toHaveCount(0);
  });

  test("the media pages send the frame-src CSP and keep frame-ancestors 'none'", async ({
    request,
  }) => {
    const res = await request.get(MEDIA_PAGES[0]);
    const csp = res.headers()["content-security-policy"];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/(^|;\s*)frame-src https:\/\/lucid\.app(;|$)/);
  });

  test.describe("under reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("the facade and its button have no transition or animation", async ({ page }) => {
      await stubLucid(page);
      await page.goto(MEDIA_PAGES[0]);
      const button = page.getByRole("button", { name: "Load interactive diagram" });
      await button.hover();
      const styles = await button.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { animation: cs.animationName, transition: cs.transitionDuration };
      });
      expect(styles.animation).toBe("none");
      // 0s, or the global reduced-motion baseline (0.01 ms).
      for (const duration of styles.transition.split(",")) {
        expect(parseFloat(duration)).toBeLessThanOrEqual(0.00001);
      }
    });
  });
});
