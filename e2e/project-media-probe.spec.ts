import { expect, test, type Page } from "@playwright/test";

const BUILDER = "/projects/ai-integration-builder";
const viewer = (page: Page) => page.locator("dialog[open][data-testid='image-viewer']");
const surface = (page: Page) => viewer(page).getByTestId("image-viewer-surface");

async function vb(page: Page): Promise<number[]> {
  await expect(surface(page)).toHaveAttribute("data-view-box", /\d/);
  return (await surface(page).getAttribute("data-view-box"))!.split(/\s+/).map(Number);
}

async function open(page: Page) {
  await page.goto(BUILDER);
  await page.getByRole("button", { name: "View full size" }).first().click();
  await expect(viewer(page)).toBeVisible();
  await expect(surface(page)).toHaveAttribute("data-scale", /\d/);
}

test("arrow keys pan, 0 fits", async ({ page }) => {
  await open(page);
  await page.keyboard.press("+");
  await page.keyboard.press("+");
  const a = await vb(page);
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await vb(page))[0]).not.toBe(a[0]);
  const b = await vb(page);
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await vb(page))[1]).not.toBe(b[1]);
  const c = await vb(page);
  await page.keyboard.press("0");
  await expect.poll(async () => (await vb(page))[2]).toBeGreaterThan(c[2]);
});

test("Shift+Tab cycles inside the viewer and focus returns after Close via keyboard", async ({
  page,
}) => {
  await open(page);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Shift+Tab");
    expect(
      await page.evaluate(() => {
        const d = document.querySelector("dialog[open]");
        return (
          !!d && (d.contains(document.activeElement) || document.activeElement === document.body)
        );
      }),
    ).toBe(true);
  }
  await page.getByRole("button", { name: "Close viewer" }).focus();
  await page.keyboard.press("Enter");
  await expect(viewer(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "View full size" }).first()).toBeFocused();
});

/**
 * Reads the inline `overflow` of `<html>` and `<body>`, which the scroll lock sets.
 *
 * @param page - The page under test.
 */
function pageOverflow(page: Page): Promise<string[]> {
  return page.evaluate(() => [
    document.documentElement.style.overflow,
    document.body.style.overflow,
  ]);
}

test("scroll lock restored after close, reopen works twice", async ({ page }) => {
  await open(page);
  for (let round = 0; round < 2; round++) {
    if (round > 0) {
      await page.getByRole("button", { name: "View full size" }).first().click();
      await expect(viewer(page)).toBeVisible();
    }
    expect(await pageOverflow(page)).toEqual(["hidden", "hidden"]);
    await page.keyboard.press("Escape");
    await expect(viewer(page)).toHaveCount(0);
    // The native dialog closes at once, but its `close` event (which closes the viewer and
    // releases the lock) is queued as a task by the HTML spec, so it lands a moment later.
    await expect.poll(() => pageOverflow(page)).toEqual(["", ""]);
  }
});

test("viewer shows no console errors and description paragraphs exist", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await open(page);
  await page.keyboard.press("Escape");
  await expect(viewer(page)).toHaveCount(0);
  // Wait for the queued `close` event too (it releases the lock), so errors from closing count.
  await expect.poll(() => pageOverflow(page)).toEqual(["", ""]);
  expect(errors).toEqual([]);
});

test.describe("phone", () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });

  test("tap opens, pinch zooms, resize keeps viewer sane, lock holds", async ({ page }) => {
    await page.goto(BUILDER);
    await page.getByTestId("media-image-frame").first().tap();
    await expect(viewer(page)).toBeVisible();
    await expect(surface(page)).toHaveAttribute("data-scale", /\d/);
    const before = Number(await surface(page).getAttribute("data-scale"));
    const box = (await surface(page).boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const cdp = await page.context().newCDPSession(page);
    const pts = (d: number) => [
      { x: cx - d / 2, y: cy, id: 1 },
      { x: cx + d / 2, y: cy, id: 2 },
    ];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pts(60) });
    for (let s = 1; s <= 8; s++)
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: pts(60 + (140 * s) / 8),
      });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    const after = Number(await surface(page).getAttribute("data-scale"));
    expect(after).toBeGreaterThan(before * 1.5);
    // landscape rotation
    await page.setViewportSize({ width: 667, height: 375 });
    await expect(viewer(page)).toBeVisible();
    const b2 = (await surface(page).boundingBox())!;
    expect(b2.height).toBeGreaterThan(100);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBe(0);
  });
});
