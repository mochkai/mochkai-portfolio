import { expect, test, type Page } from "@playwright/test";

/** The wider layout (#67), checked on every page, an unknown route included. */
const ROUTES = ["/", "/about", "/experience", "/projects", "/contact", "/no-such-page"];

/** Opens `path` and waits until it is idle. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

test.describe("page width (#67)", () => {
  test("header, main and footer share one 80 rem column on every page at 1920 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    for (const path of ROUTES) {
      await open(page, path);
      for (const selector of ["header nav", "main", "footer > div:last-child"]) {
        const box = (await page.locator(selector).first().boundingBox())!;
        expect(box.width, `${path} ${selector}`).toBe(1280);
        expect(box.x, `${path} ${selector}`).toBe(320);
      }
    }
  });

  for (const width of [375, 768, 1024, 1280, 1440, 1920]) {
    test(`no horizontal overflow on any page at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ROUTES) {
        await open(page, path);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, path).toBeLessThanOrEqual(0);
      }
    });
  }

  // Both sides of the 88 rem (1408 px) rule that keeps the footer clear of the chat bubble.
  for (const width of [375, 1024, 1280, 1407, 1408]) {
    test(`at the end of a page no link or button stays under the chat bubble at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const path of ROUTES.slice(1)) {
        await open(page, path);
        const bubble = page.locator("[data-chat-dock]:not([hidden]) button").first();
        await expect(bubble, path).toBeVisible();
        await page.evaluate(() => window.scrollTo({ top: 1e6, behavior: "instant" }));
        const covered = () =>
          bubble.evaluate((button) => {
            const b = button.getBoundingClientRect();
            return [...document.querySelectorAll("main a, main button, footer a")]
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.right > b.left && r.left < b.right && r.bottom > b.top && r.top < b.bottom;
              })
              .map((el) => el.getAttribute("aria-label") ?? el.textContent);
          });
        await expect.poll(covered, path).toEqual([]);
      }
    });
  }
});
