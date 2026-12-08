import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The floating chat widget (#53): a bottom-right bubble on every page but Home that opens the
 * same chat panel. Runs against the e2e server's static chatbot and mock agent (see
 * `e2e/chat.spec.ts`): ordinary questions get a static answer with Related links,
 * `[mock:slow]` streams slowly and `[mock:fail]` fails.
 */

/** Must match `PROGRESS_STORAGE_KEY` in `src/lib/collectible-progress.ts`. */
const SHARDS_KEY = "mochkai:collectibles:v1";

/** The Easter egg's secret input, as Playwright key names. */
const CHEAT_CODE = [
  "ArrowUp",
  "ArrowUp",
  "ArrowDown",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ArrowLeft",
  "ArrowRight",
  "b",
  "a",
];

/** Every page with the bubble. */
const PAGES = [
  "/projects",
  "/projects/ai-integration-builder",
  "/experience",
  "/about",
  "/contact",
];

/** The bubble, open or closed. */
function bubble(page: Page) {
  return page.getByTestId("chat-widget-bubble");
}

/** The widget's chat panel. */
function panel(page: Page) {
  return page.getByRole("dialog", { name: "Ask mochk.ai" });
}

/** The newest message in the widget's conversation. */
function lastLine(page: Page) {
  return panel(page).getByTestId("chat-line").last();
}

/** Opens `path` and waits until it is idle (hydrated), so clicks and keys reach React. */
async function goto(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState("networkidle");
}

/** Opens the panel with the bubble. */
async function openPanel(page: Page) {
  await bubble(page).click();
  await expect(panel(page)).toBeVisible();
}

/** Types `text` into the widget's field and presses Enter. */
async function ask(page: Page, text: string) {
  const field = panel(page).getByRole("textbox", { name: "Your question" });
  await field.fill(text);
  await field.press("Enter");
}

/** Waits until the newest message is a complete reply from mochk.ai. */
async function waitForReply(page: Page) {
  const reply = lastLine(page);
  await expect(reply).toHaveAttribute("data-role", "assistant");
  await expect(reply).toHaveAttribute("data-status", "complete");
  await expect(reply.locator("p").first()).toHaveText(/\S/);
}

/** A box, or a failure naming what was not rendered. */
async function box(locator: Locator, name: string) {
  const found = await locator.boundingBox();
  expect(found, `${name} is rendered`).not.toBeNull();
  return found!;
}

/** Whether two boxes overlap (touching edges do not count). */
function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Asserts that `locator` lies entirely inside the viewport. */
async function expectInViewport(page: Page, locator: Locator, name: string) {
  const found = await box(locator, name);
  const viewport = page.viewportSize()!;
  expect(found.y, `${name} top`).toBeGreaterThanOrEqual(0);
  expect(found.y + found.height, `${name} bottom`).toBeLessThanOrEqual(viewport.height);
  expect(found.x, `${name} left`).toBeGreaterThanOrEqual(0);
  expect(found.x + found.width, `${name} right`).toBeLessThanOrEqual(viewport.width);
}

/** Asserts that `inner` lies inside `outer`. */
async function expectInside(inner: Locator, outer: Locator, name: string) {
  const a = await box(inner, name);
  const b = await box(outer, "its container");
  expect(a.y, `${name} top`).toBeGreaterThanOrEqual(b.y - 0.5);
  expect(a.y + a.height, `${name} bottom`).toBeLessThanOrEqual(b.y + b.height + 0.5);
}

/** Horizontal overflow of the page, in CSS px (0 or less: no sideways scrolling). */
function overflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** The widget's boxes (bubble, and the panel when open) that must not cover other fixed UI. */
async function widgetBoxes(page: Page) {
  const boxes = [await box(bubble(page), "bubble")];
  if (await panel(page).isVisible()) boxes.push(await box(panel(page), "panel"));
  return boxes;
}

/** Asserts that no part of the widget overlaps `other`. */
async function expectClearOf(page: Page, other: Locator, name: string) {
  const target = await box(other, name);
  for (const part of await widgetBoxes(page)) {
    expect(overlaps(part, target), `widget overlaps ${name}`).toBe(false);
  }
}

test.describe("floating chat widget", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    // One made-up address per test (and retry), so each test has its own rate-limit budget.
    const n = [...testInfo.testId].reduce(
      (sum, char) => (sum * 31 + char.charCodeAt(0)) % 64_516,
      11,
    );
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `10.${100 + testInfo.retry}.${Math.floor(n / 254) + 1}.${(n % 254) + 1}`,
    });
  });

  test("the bubble shows on every page but Home", async ({ page }) => {
    await goto(page, "/");
    await expect(bubble(page)).toBeHidden();
    await expect(page.getByRole("region", { name: "Ask mochk.ai" })).toBeVisible();
    for (const path of PAGES) {
      await goto(page, path);
      const button = page.getByRole("button", { name: "Ask mochk.ai" });
      await expect(button, path).toBeVisible();
      await expect(button).toHaveAttribute("aria-expanded", "false");
      const size = await box(button, "bubble");
      expect(size.width).toBeGreaterThanOrEqual(44);
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("the bubble opens the panel with focus in the field, without scrolling the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await goto(page, "/about");
    await page.evaluate(() => window.scrollTo(0, 400));
    await openPanel(page);
    await expect(panel(page).getByRole("textbox", { name: "Your question" })).toBeFocused();
    await expect(panel(page).getByText("AI assistant", { exact: true })).toBeVisible();
    await expect(
      panel(page).getByText(/^\S+'s AI assistant\. It only knows what is on this site/),
    ).toBeVisible();
    const toggle = page.getByRole("button", { name: "Close chat" });
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(await page.evaluate(() => window.scrollY)).toBe(400);

    await toggle.click();
    await expect(panel(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(400);
  });

  test("Escape closes the panel and returns focus to the bubble; a tooltip takes it first", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await goto(page, "/projects");
    await page.evaluate(() => window.scrollTo(0, 300));
    await bubble(page).focus();
    await page.keyboard.press("Enter");
    const field = panel(page).getByRole("textbox", { name: "Your question" });
    await expect(field).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(300);

    // With keyboard focus on Send its tooltip shows: the first Escape hides only the tooltip.
    await page.keyboard.press("Enter");
    await expect(field).toBeFocused();
    await page.keyboard.press("Tab");
    const send = panel(page).getByRole("button", { name: "Send" });
    await expect(send).toBeFocused();
    await expect(send.getByTestId("chat-tooltip")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(send.getByTestId("chat-tooltip")).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(bubble(page)).toBeFocused();
  });

  test("Escape in the chat leaves toasts open; the command palette keeps its own Escape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [SHARDS_KEY, JSON.stringify(["title-screen", "quest-board", "quest-loot", "quest-log-end"])],
    );
    await goto(page, "/about");
    await page.getByRole("button", { name: "Collect rune shard 5 of 5" }).click();
    const toast = page.getByTestId("achievement-toast");
    await expect(toast).toBeVisible();

    await openPanel(page);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
    await expect(toast).toBeVisible();

    // From the bubble (not a text field), Ctrl+K opens the palette over the open panel.
    await page.keyboard.press("Enter");
    await expect(panel(page)).toBeVisible();
    await bubble(page).focus();
    await page.keyboard.press("Control+k");
    const palette = page.getByTestId("command-palette");
    await expect(palette).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();
    await expect(panel(page)).toBeVisible();
    await expect(toast).toBeVisible();
  });

  test("the conversation carries over between pages, to and from Home", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await goto(page, "/projects");
    await openPanel(page);
    await ask(page, "Remember me?");
    await waitForReply(page);

    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: "About" }).click();
    await expect(page).toHaveURL(/\/about$/);
    // From `sm` up the panel stays open across navigation.
    await expect(panel(page).getByText("Remember me?")).toBeVisible();

    await page.getByRole("banner").getByRole("link").first().click();
    await expect(page).toHaveURL(/\/$/);
    const home = page.getByRole("region", { name: "Ask mochk.ai" });
    await expect(home.getByText("Remember me?")).toBeVisible();
    await expect(bubble(page)).toBeHidden();
    await home.getByRole("textbox", { name: "Your question" }).fill("And from Home?");
    await home.getByRole("textbox", { name: "Your question" }).press("Enter");
    await expect(home.getByTestId("chat-line").last()).toHaveAttribute("data-status", "complete");

    await nav.getByRole("link", { name: "Contact" }).click();
    await expect(page).toHaveURL(/\/contact$/);
    await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await openPanel(page);
    await expect(panel(page).getByText("Remember me?")).toBeVisible();
    await expect(panel(page).getByText("And from Home?")).toBeVisible();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await openPanel(page);
    await expect(panel(page).getByTestId("chat-line")).toHaveCount(1);
  });

  test("on phones, following a related link closes the panel", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await goto(page, "/contact");
    await openPanel(page);
    await ask(page, "What have you built?");
    await waitForReply(page);
    const link = lastLine(page).getByTestId("chat-related").getByRole("link").first();
    const href = await link.getAttribute("href");
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href!.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`));
    await expect(panel(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toBeVisible();
  });

  test("Stop and Try again work in the widget", async ({ page }) => {
    await goto(page, "/experience");
    await openPanel(page);
    await ask(page, "Tell me everything [mock:slow]");
    await expect(lastLine(page)).toContainText("This is a test stand-in");
    await panel(page).getByRole("button", { name: "Stop" }).click();
    await expect(lastLine(page)).toContainText("You stopped this reply.");

    await ask(page, "Break please [mock:fail]");
    await expect(lastLine(page)).toHaveAttribute("data-status", "error");
    await lastLine(page).getByRole("button", { name: "Try again" }).click();
    await expect(panel(page).getByRole("textbox", { name: "Your question" })).toBeFocused();
    await expect(lastLine(page)).toHaveAttribute("data-status", "error");
    await expect(panel(page).getByText("Break please [mock:fail]")).toHaveCount(1);
  });

  for (const { width, height } of [
    { width: 1280, height: 800 },
    { width: 768, height: 1024 },
    { width: 375, height: 667 },
    { width: 667, height: 375 },
  ]) {
    test(`at ${width}x${height} the composer stays in view, also with an over-long draft`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await goto(page, "/projects");
      await openPanel(page);
      for (const question of ["What have you built?", "Where has he worked?", "Skills?"]) {
        await ask(page, question);
        await waitForReply(page);
      }
      const composer = panel(page).getByTestId("chat-composer");
      const log = panel(page).getByRole("log");
      for (const draft of ["", "x".repeat(1100)]) {
        await panel(page).getByRole("textbox", { name: "Your question" }).fill(draft);
        await expectInViewport(page, panel(page), "panel");
        await expectInViewport(page, composer, "composer");
        await expectInside(composer, panel(page), "composer");
        await expectInViewport(page, panel(page).getByRole("button", { name: "Send" }), "Send");
        // The conversation keeps some room and the newest message stays in view.
        expect((await box(log, "conversation")).height).toBeGreaterThan(24);
        await expect(lastLine(page)).toBeInViewport();
      }
      await expect(panel(page).getByTestId("chat-counter")).toBeVisible();
      await expectInViewport(page, panel(page).getByTestId("chat-counter"), "counter");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const { width, height } of [
    { width: 768, height: 1024 },
    { width: 1280, height: 800 },
    { width: 1440, height: 900 },
  ]) {
    test(`at ${width} px the docked widget clears the header, footer and toasts`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(
        ([key, value]) => window.localStorage.setItem(key, value),
        [
          SHARDS_KEY,
          JSON.stringify(["title-screen", "quest-board", "quest-loot", "quest-log-end"]),
        ],
      );
      await goto(page, "/about");
      const header = page.getByRole("banner");

      // Closed and open, at the top of the page: clear of the HUD.
      await expectClearOf(page, header, "header");
      await openPanel(page);
      await ask(page, "What have you built?");
      await waitForReply(page);
      await expectClearOf(page, header, "header");
      for (const part of await widgetBoxes(page)) {
        expect(part.x + part.width).toBeLessThanOrEqual(width);
        expect(part.y + part.height).toBeLessThanOrEqual(height);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);

      // At the end of the page the closed bubble is clear of the footer's text and links. (The
      // open panel floats over the page, the footer included, until the visitor closes it.)
      await page.getByRole("button", { name: "Close chat" }).click();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      const footer = page.getByRole("contentinfo");
      for (const item of await footer.locator("p, a").all()) {
        await expectClearOf(page, item, `footer "${await item.textContent()}"`);
      }
      // With the skill map's bottom toolbar at the bottom of the screen, the bubble is clear of
      // its buttons (the 80 rem page reaches the bubble's column below 88 rem, #67).
      const mapView = page.getByRole("group", { name: "Map view" });
      await mapView.evaluate((el) => el.scrollIntoView({ block: "end" }));
      for (const button of await mapView.getByRole("button").all()) {
        await expectClearOf(
          page,
          button,
          `map button "${await button.getAttribute("aria-label")}"`,
        );
      }

      // The achievement toast (bottom corner): the bubble and panel stack above it.
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.getByRole("button", { name: "Collect rune shard 5 of 5" }).click();
      const toast = page.getByTestId("achievement-toast");
      await expect(toast).toBeVisible();
      await expect
        .poll(async () => overlaps(await box(bubble(page), "bubble"), await box(toast, "toast")))
        .toBe(false);
      await openPanel(page);
      await expectClearOf(page, toast, "achievement toast");
      await expectClearOf(page, header, "header");
      await expectInViewport(page, panel(page).getByTestId("chat-composer"), "composer");

      // The Easter egg toast (top on phones, bottom left from `sm` up).
      await page.getByRole("button", { name: "Close chat" }).click();
      await page.locator("body").click({ position: { x: 5, y: height / 2 } });
      for (const key of CHEAT_CODE) await page.keyboard.press(key);
      const egg = page.getByTestId("easter-egg-toast");
      await expect(egg).toBeVisible();
      await openPanel(page);
      await expectClearOf(page, egg, "Easter egg toast");
      await expectClearOf(page, toast, "achievement toast");
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test("at 375 px the open chat is a full sheet; the closed bubble clears the header, footer and toasts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.addInitScript(
      ([key, value]) => window.localStorage.setItem(key, value),
      [SHARDS_KEY, JSON.stringify(["title-screen", "quest-board", "quest-loot", "quest-log-end"])],
    );
    await goto(page, "/about");
    const header = page.getByRole("banner");
    await expectClearOf(page, header, "header");

    await openPanel(page);
    await expect(panel(page)).toHaveAttribute("aria-modal", "true");
    expect(await box(panel(page), "sheet")).toEqual({ x: 0, y: 0, width: 375, height: 667 });
    await expect(bubble(page)).toBeHidden();
    const close = panel(page).getByRole("button", { name: "Close chat" });
    await expectInViewport(page, close, "Close");
    expect((await box(close, "Close")).height).toBeGreaterThanOrEqual(44);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await close.click();
    await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toBeFocused();

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    for (const item of await page.getByRole("contentinfo").locator("p, a").all()) {
      await expectClearOf(page, item, `footer "${await item.textContent()}"`);
    }

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole("button", { name: "Collect rune shard 5 of 5" }).click();
    const toast = page.getByTestId("achievement-toast");
    await expect(toast).toBeVisible();
    await expect
      .poll(async () => overlaps(await box(bubble(page), "bubble"), await box(toast, "toast")))
      .toBe(false);
    await page.locator("body").click({ position: { x: 5, y: 300 } });
    for (const key of CHEAT_CODE) await page.keyboard.press(key);
    const egg = page.getByTestId("easter-egg-toast");
    await expect(egg).toBeVisible();
    await expectClearOf(page, egg, "Easter egg toast");
  });

  test("in the sheet, a related link to the page already shown closes it", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await goto(page, "/projects");
    await openPanel(page);
    await ask(page, "What have you built?");
    await waitForReply(page);
    const same = lastLine(page).locator('a[href="/projects"]');
    await expect(same).toHaveCount(1);
    await same.click();
    await expect(page).toHaveURL(/\/projects$/);
    await expect(panel(page)).toBeHidden();
    await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toBeFocused();
  });

  for (const { width, height, keyboard, toast } of [
    { width: 375, height: 380 },
    { width: 375, height: 420 },
    { width: 375, height: 553 },
    { width: 568, height: 320 },
    { width: 667, height: 375, toast: true },
    { width: 375, height: 667, keyboard: 290 },
    { width: 1280, height: 720, keyboard: 330 },
  ] as { width: number; height: number; keyboard?: number; toast?: boolean }[]) {
    const name = `${width}x${height}${keyboard ? ` with a ${keyboard} px keyboard` : ""}${toast ? " with the achievement toast" : ""}`;
    test(`at ${name} the composer and Close stay inside the panel and the visible area`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      if (keyboard) {
        // A stand-in visual viewport whose height the test shrinks, as an on-screen keyboard does.
        await page.addInitScript(() => {
          class FakeVisualViewport extends EventTarget {
            offsetTop = 0;
            offsetLeft = 0;
            scale = 1;
            covered = 0;
            get height() {
              return window.innerHeight - this.covered;
            }
            get width() {
              return window.innerWidth;
            }
          }
          const fake = new FakeVisualViewport();
          Object.defineProperty(window, "visualViewport", { configurable: true, get: () => fake });
          Object.assign(window, {
            showKeyboard(covered: number) {
              fake.covered = covered;
              fake.dispatchEvent(new Event("resize"));
            },
          });
        });
      }
      if (toast) {
        await page.addInitScript(
          ([key, value]) => window.localStorage.setItem(key, value),
          [
            SHARDS_KEY,
            JSON.stringify(["title-screen", "quest-board", "quest-loot", "quest-log-end"]),
          ],
        );
      }
      await goto(page, toast ? "/about" : "/projects");
      if (toast) {
        await page.getByRole("button", { name: "Collect rune shard 5 of 5" }).click();
        await expect(page.getByTestId("achievement-toast")).toBeVisible();
      }
      await openPanel(page);
      for (const question of ["What have you built?", "Where has he worked?"]) {
        await ask(page, question);
        await waitForReply(page);
      }
      if (keyboard) {
        await page.evaluate(
          (covered) =>
            (window as unknown as { showKeyboard(c: number): void }).showKeyboard(covered),
          keyboard,
        );
      }
      const visibleBottom = height - (keyboard ?? 0);
      const field = panel(page).getByRole("textbox", { name: "Your question" });
      const composer = panel(page).getByTestId("chat-composer");
      const log = panel(page).getByRole("log");
      const close = panel(page)
        .getByRole("button", { name: "Close chat" })
        .or(page.getByRole("button", { name: "Close chat" }));

      for (const draft of ["", "x".repeat(1100)]) {
        await field.fill(draft);
        await expect(async () => {
          const sheet = await box(panel(page), "panel");
          expect(sheet.y).toBeGreaterThanOrEqual(0);
          expect(sheet.y + sheet.height).toBeLessThanOrEqual(visibleBottom + 0.5);
          for (const [part, label] of [
            [composer, "composer"],
            [panel(page).getByRole("button", { name: "Send" }), "Send"],
            [close, "Close chat"],
          ] as const) {
            const b = await box(part, label);
            expect(b.y, `${label} top`).toBeGreaterThanOrEqual(0);
            expect(b.y + b.height, `${label} bottom`).toBeLessThanOrEqual(visibleBottom + 0.5);
          }
          await expectInside(composer, panel(page), "composer");
        }).toPass({ timeout: 10_000 });
        // The conversation keeps a readable height (about two lines even with a long draft).
        expect((await box(log, "conversation")).height).toBeGreaterThanOrEqual(draft ? 40 : 72);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // Close is reachable: a real click lands on it and closes the chat.
      await close.click();
      await expect(panel(page)).toBeHidden();
      await expect(page.getByRole("button", { name: "Ask mochk.ai" })).toBeFocused();
    });
  }

  test("nothing in the widget animates under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await goto(page, "/projects");
    await openPanel(page);
    await ask(page, "Slowly please [mock:slow]");
    await expect(lastLine(page)).toHaveAttribute("data-status", "streaming");
    const running = await page.getByTestId("chat-widget").evaluate((dock) =>
      dock
        .getAnimations({ subtree: true })
        .filter((animation) => {
          if (animation.playState !== "running") return false;
          const active = Number(animation.effect?.getComputedTiming().activeDuration ?? 0);
          return !Number.isFinite(active) || active > 0.011;
        })
        .map((animation) => (animation as CSSAnimation).animationName),
    );
    expect(running).toEqual([]);
  });
});
