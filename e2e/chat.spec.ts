import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The homepage chat panel (#51). The e2e server has no `CHAT_AGENT_URL`, so ordinary messages
 * get the built-in static chatbot (#59): a deterministic answer from the site's content, streamed
 * a few words per chunk, then a `sources` event with related pages of the site. These tests
 * assert behaviour, not the answers' wording. Where a slow or failing reply is needed, the mock
 * agent's triggers are used: `[mock:slow]` streams its canned reply one word every 400 ms and
 * `[mock:fail]` fails after three words.
 *
 * Every test sends its own `X-Forwarded-For`, so each counts as a separate visitor for the
 * route's rate limit (10 messages a minute) and the suite never trips it.
 */

/** The first word of the mock agent's canned reply (`MOCK_REPLY` in `src/lib/chat/agent.ts`). */
const MOCK_REPLY_START = "This is a test stand-in";

/** The chat section on Home. */
function chat(page: Page) {
  return page.getByRole("region", { name: "Ask mochk.ai" });
}

/** The newest message in the conversation. */
function lastLine(page: Page) {
  return chat(page).getByTestId("chat-line").last();
}

/** Opens Home and waits until it is idle (hydrated), so typing reaches React. */
async function gotoHome(page: Page) {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
}

/** Types `text` into the chat field and presses Enter. */
async function ask(page: Page, text: string) {
  const field = chat(page).getByRole("textbox", { name: "Your question" });
  await field.fill(text);
  await field.press("Enter");
}

/** Horizontal overflow of the page, in CSS px (0 or less: no sideways scrolling). */
function overflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** Waits until the newest message is a complete, non-empty reply from mochk.ai. */
async function waitForReply(page: Page) {
  const reply = lastLine(page);
  await expect(reply).toHaveAttribute("data-role", "assistant");
  await expect(reply).toHaveAttribute("data-status", "complete");
  await expect(reply.locator("p").first()).toHaveText(/\S/);
}

/** Asks `text` and waits for the static chatbot's reply, with its Related strip, to complete. */
async function askAndWait(page: Page, text: string) {
  await ask(page, text);
  await waitForReply(page);
  await expect(lastLine(page).getByTestId("chat-related")).toBeVisible();
}

/** Asserts that `locator` lies entirely inside the viewport. */
async function expectInViewport(page: Page, locator: Locator) {
  const box = (await locator.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
}

test.describe("homepage chat panel", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    // One made-up address per test (and retry), so each test has its own rate-limit budget.
    const n = [...testInfo.testId].reduce(
      (sum, char) => (sum * 31 + char.charCodeAt(0)) % 64_516,
      7,
    );
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `10.${testInfo.retry}.${Math.floor(n / 254) + 1}.${(n % 254) + 1}`,
    });
  });

  test("shows mochk.ai's header, the AI assistant label, the disclosure and a greeting", async ({
    page,
  }) => {
    await gotoHome(page);
    const region = chat(page);
    await expect(region).toBeVisible();
    await expect(region.getByRole("heading", { name: "Ask mochk.ai" })).toBeVisible();
    await expect(region.getByText("AI assistant", { exact: true })).toBeVisible();
    await expect(
      region.getByText(
        /^\S+'s AI assistant\. It only knows what is on this site and can be wrong\.$/,
      ),
    ).toBeVisible();
    const log = region.getByRole("log", { name: "Conversation with mochk.ai" });
    await expect(log).toHaveAttribute("aria-live", "polite");
    await expect(log.getByText(/^Hi, I'm mochk\.ai, \S+'s AI assistant\./)).toBeVisible();
  });

  test("has no shortcut buttons and no messages-left meter", async ({ page }) => {
    await gotoHome(page);
    const region = chat(page);
    await askAndWait(page, "What have you built?");
    // Send is the panel's only button (Related rows are links); nothing counts messages down.
    await expect(region.getByRole("button")).toHaveCount(1);
    await expect(region.getByRole("button", { name: "Send" })).toBeVisible();
    await expect(region.getByRole("group")).toHaveCount(0);
    await expect(region.getByRole("meter")).toHaveCount(0);
    await expect(region.getByRole("progressbar")).toHaveCount(0);
    await expect(region.getByText(/messages? left|remaining/i)).toHaveCount(0);
  });

  test("mochk.ai answers on the left and the visitor's message sits on the right", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    await askAndWait(page, "Where has he worked?");
    const log = (await chat(page).getByRole("log").boundingBox())!;
    const lines = chat(page).getByTestId("chat-line");
    const visitor = lines.filter({ hasText: "Where has he worked?" });
    await expect(visitor).toHaveAttribute("data-role", "user");
    await expect(visitor.getByText(/^you:?$/)).toBeVisible();
    const reply = lines.last();
    await expect(reply).toHaveAttribute("data-role", "assistant");
    await expect(reply.getByText(/^mochk\.ai:?$/)).toBeVisible();
    await expect(reply.getByTestId("chat-avatar")).toBeVisible();

    const visitorBox = (await visitor.boundingBox())!;
    const replyBox = (await reply.boundingBox())!;
    // The visitor's panel hugs the right edge and stays within 75 % of the width...
    expect(log.x + log.width - (visitorBox.x + visitorBox.width)).toBeLessThanOrEqual(12);
    expect(visitorBox.width).toBeLessThanOrEqual(log.width * 0.75 + 1);
    expect(visitorBox.x).toBeGreaterThan(log.x + log.width / 2);
    // ...while mochk.ai's reply starts at the left edge.
    expect(replyBox.x - log.x).toBeLessThanOrEqual(4);
  });

  test("a reply lists its related pages as links to real pages of the site", async ({ page }) => {
    await gotoHome(page);
    await askAndWait(page, "What have you built?");
    const related = lastLine(page).getByRole("list", { name: "Related" });
    const links = related.getByRole("link");
    const hrefs = await links.evaluateAll((anchors) =>
      anchors.map((anchor) => anchor.getAttribute("href") ?? ""),
    );
    // One to five site-relative links, each named "kind: title".
    expect(hrefs.length).toBeGreaterThanOrEqual(1);
    expect(hrefs.length).toBeLessThanOrEqual(5);
    for (const [index, href] of hrefs.entries()) {
      expect(href).toMatch(/^\/(?!\/)\S*$/);
      await expect(links.nth(index)).toHaveAccessibleName(/^(project|experience|source): \S/);
    }
    for (const href of hrefs) {
      expect((await page.request.get(href)).status(), href).toBe(200);
    }
    for (const link of await links.all()) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    // A Related link navigates client-side and the conversation is still there on the way back.
    await links.first().click();
    await expect(page).toHaveURL((url) => `${url.pathname}${url.hash}` === hrefs[0]);
    await page.goBack();
    await expect(chat(page).getByText("What have you built?")).toBeVisible();
  });

  for (const [width, height] of [
    [1280, 800],
    [375, 667],
  ] as const) {
    test(`the composer stays in view at ${width}x${height}, after several exchanges`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await gotoHome(page);
      const region = chat(page);
      const composer = region.getByTestId("chat-composer");
      await region.scrollIntoViewIfNeeded();
      await expectInViewport(page, composer);

      for (const question of ["What have you built?", "Where has he worked?", "And skills?"]) {
        await askAndWait(page, question);
      }
      await region.scrollIntoViewIfNeeded();
      await expectInViewport(page, composer);
      // Only the conversation scrolls, and it follows the newest message.
      const log = region.getByRole("log");
      const scroll = await log.evaluate((el) => ({
        overflowing: el.scrollHeight > el.clientHeight,
        atBottom: el.scrollHeight - el.scrollTop - el.clientHeight <= 2,
      }));
      expect(scroll).toEqual({ overflowing: true, atBottom: true });
      // The composer sits directly under the conversation.
      const logBox = (await log.boundingBox())!;
      const composerBox = (await composer.boundingBox())!;
      expect(composerBox.y - (logBox.y + logBox.height)).toBeLessThanOrEqual(24);
    });
  }

  test("the whole panel is on the first screen at 1920x1080, before and after a conversation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await gotoHome(page);
    const region = chat(page);
    // The first thing in a panel: the intro above it floats on the page (#67).
    await expect(page.getByTestId("home-intro")).toBeInViewport({ ratio: 1 });
    await expectInViewport(page, region);
    await expectInViewport(page, region.getByTestId("chat-composer"));

    for (const question of ["What have you built?", "Where has he worked?", "And skills?"]) {
      await askAndWait(page, question);
    }
    // Still without scrolling: the conversation scrolls inside the panel instead.
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await expectInViewport(page, region);
    await expectInViewport(page, region.getByTestId("chat-composer"));
    const log = region.getByRole("log");
    expect(await log.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
    // Lines keep their length in the wide panel: the visitor's message stays within 44 rem.
    await ask(page, "x ".repeat(400).trim());
    const visitor = region.locator('[data-testid="chat-line"][data-role="user"]').last();
    expect((await visitor.boundingBox())!.width).toBeLessThanOrEqual(44 * 16 + 1);
  });

  /**
   * Checks the composer is on screen and the newest reply's last line sits in the visible part
   * of the conversation, below the sticky header.
   */
  async function expectComposerAndNewestTextInView(page: Page) {
    // Measured in one go in the page, so a chunk arriving between reads cannot skew them.
    const m = await chat(page).evaluate((region) => {
      const rect = (el: Element | null) => el!.getBoundingClientRect();
      const lines = region.querySelectorAll('[data-testid="chat-line"]');
      return {
        viewport: window.innerHeight,
        header: rect(document.querySelector("header")).bottom,
        composer: rect(region.querySelector('[data-testid="chat-composer"]')),
        log: rect(region.querySelector('[role="log"]')),
        text: rect(lines[lines.length - 1].querySelector("p")),
      };
    });
    expect(m.composer.top).toBeGreaterThanOrEqual(0);
    expect(m.composer.bottom).toBeLessThanOrEqual(m.viewport);
    expect(m.log.bottom).toBeLessThanOrEqual(m.viewport);
    expect(m.text.bottom).toBeLessThanOrEqual(m.log.bottom + 1);
    expect(m.text.bottom).toBeGreaterThan(Math.max(m.log.top, m.header));
  }

  // Shorter desktops (a maximized browser on a 1080p monitor is about 940 px tall): the page
  // follows the composer as the reply grows (#67).
  for (const [width, height] of [
    [1920, 940],
    [1440, 900],
    [1280, 900],
    [1280, 720],
  ] as const) {
    test(`at ${width}x${height} the composer and newest text stay in view during and after a reply`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width, height });
      await gotoHome(page);
      const region = chat(page);
      if (height >= 900) {
        // On the first screen at load, without scrolling.
        await expectInViewport(page, region.getByTestId("chat-composer"));
      }
      // At 1280x720 filling the field scrolls the composer into view first, as a visitor would.
      await ask(page, "hello [mock:slow]");
      const reply = lastLine(page);
      await expect(reply).toContainText(MOCK_REPLY_START);
      while ((await reply.getAttribute("data-status")) === "streaming") {
        await expectComposerAndNewestTextInView(page);
        await page.waitForTimeout(500);
      }
      await expect(reply).toHaveAttribute("data-status", "complete");
      await expect(reply.getByTestId("chat-related")).toBeVisible();
      await expectComposerAndNewestTextInView(page);
      // A second exchange, with the conversation now overflowing: still in view.
      await askAndWait(page, "Where has he worked?");
      await expectComposerAndNewestTextInView(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test("a visitor who scrolls away during a reply is not pulled back to the chat", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoHome(page);
    await ask(page, "hello [mock:slow]");
    const reply = lastLine(page);
    await expect(reply).toContainText(MOCK_REPLY_START);
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 900);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(400);
    const before = await page.evaluate(() => window.scrollY);
    // More chunks arrive (one word every 400 ms) and the Related strip at the end.
    const textBefore = (await reply.textContent()) ?? "";
    await expect
      .poll(async () => ((await reply.textContent()) ?? "").length, { timeout: 5000 })
      .toBeGreaterThan(textBefore.length + 10);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });

  test("a send made while the composer is off screen does not scroll the page", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await gotoHome(page);
    const field = chat(page).getByRole("textbox", { name: "Your question" });
    await field.fill("hello [mock:slow]");
    // Keep focus in the field but scroll the composer off screen, then press Enter there.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(field).toBeFocused();
    expect((await field.boundingBox())!.y).toBeGreaterThan(720);
    await page.keyboard.press("Enter");
    const reply = lastLine(page);
    await expect(reply).toContainText(MOCK_REPLY_START);
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  /** Moves the pointer to the middle of `locator` and turns the wheel by `deltaY` once. */
  async function wheelOver(page: Page, locator: Locator, deltaY: number) {
    const box = (await locator.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, deltaY);
  }

  /** The page's scroll position, once it has settled after a wheel turn. */
  async function settledScrollY(page: Page) {
    let last = -1;
    await expect
      .poll(async () => {
        const y = await page.evaluate(() => window.scrollY);
        const settled = y === last;
        last = y;
        return settled;
      })
      .toBe(true);
    return last;
  }

  test("the wheel over any part of the chat scrolls the page when the chat has nothing to scroll", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoHome(page);
    const region = chat(page);
    const parts = [
      ["header", region.getByRole("heading", { name: "Ask mochk.ai" })],
      ["short conversation", region.getByRole("log")],
      ["message field", region.getByRole("textbox", { name: "Your question" })],
    ] as const;
    for (const [name, part] of parts) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await wheelOver(page, part, 300);
      expect(await settledScrollY(page), `down over the ${name}`).toBeGreaterThan(100);
      const down = await settledScrollY(page);
      await wheelOver(page, part, -200);
      expect(await settledScrollY(page), `up over the ${name}`).toBeLessThan(down);
    }
  });

  test("the wheel scrolls the conversation first, then the page past either end", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoHome(page);
    const region = chat(page);
    const log = region.getByRole("log");
    for (const question of ["What have you built?", "Where has he worked?", "And skills?"]) {
      await askAndWait(page, question);
    }
    await log.evaluate((el) => el.scrollIntoView({ block: "center" }));
    const logTop = () => log.evaluate((el) => el.scrollTop);
    const atBottom = () =>
      log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 2);
    expect(await atBottom()).toBe(true);
    const start = await settledScrollY(page);

    // Up: the conversation scrolls, the page stays put.
    await wheelOver(page, log, -150);
    await expect
      .poll(logTop)
      .toBeLessThan(await log.evaluate((el) => el.scrollHeight - el.clientHeight - 50));
    expect(await settledScrollY(page)).toBe(start);

    // Up past its top: the page scrolls.
    await log.evaluate((el) => (el.scrollTop = 0));
    await wheelOver(page, log, -150);
    expect(await settledScrollY(page)).toBeLessThan(start);

    // Down: the conversation scrolls back first; past its bottom, the page scrolls.
    const before = await settledScrollY(page);
    await wheelOver(page, log, 150);
    await expect.poll(logTop).toBeGreaterThan(0);
    expect(await settledScrollY(page)).toBe(before);
    await log.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await wheelOver(page, log, 150);
    expect(await settledScrollY(page)).toBeGreaterThan(before);
  });

  test("with the pointer over the conversation, a streaming reply stays followed", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoHome(page);
    const region = chat(page);
    const log = region.getByRole("log");
    await askAndWait(page, "What have you built?");
    await askAndWait(page, "Where has he worked?");
    await ask(page, "hello [mock:slow]");
    const reply = lastLine(page);
    await expect(reply).toContainText(MOCK_REPLY_START);
    const box = (await log.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    const textBefore = (await reply.textContent()) ?? "";
    await expect
      .poll(async () => ((await reply.textContent()) ?? "").length, { timeout: 5000 })
      .toBeGreaterThan(textBefore.length + 10);
    expect(await log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 2)).toBe(
      true,
    );
    await expectInViewport(page, region.getByTestId("chat-composer"));
  });

  test("the conversation stays put when the visitor scrolls up during a reply", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    await askAndWait(page, "First question");
    await askAndWait(page, "Second question");
    await ask(page, "Third question [mock:slow]");
    await expect(lastLine(page)).toHaveAttribute("data-status", "streaming");
    const log = chat(page).getByRole("log");
    await log.evaluate((el) => {
      el.scrollTop = 0;
    });
    // The mock's canned reply, streamed slowly so the visitor can scroll up mid-reply.
    await expect(lastLine(page)).toContainText("stand-in for mochk.ai");
    expect(await log.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test("a message sent with Enter streams the reply", async ({ page }) => {
    await gotoHome(page);
    await ask(page, "What have you built?");
    const field = chat(page).getByRole("textbox", { name: "Your question" });
    await expect(field).toHaveValue("");
    await expect(field).toBeFocused();

    const lines = chat(page).getByTestId("chat-line");
    await expect(lines.filter({ hasText: "What have you built?" })).toHaveAttribute(
      "data-role",
      "user",
    );
    const reply = lines.last();
    await expect(reply).toHaveAttribute("data-role", "assistant");
    // The reply arrives in several pieces (one per streamed chunk), then completes.
    await waitForReply(page);
    expect(await reply.locator("p > span").count()).toBeGreaterThan(1);
  });

  test("the Send button sends too, and the reply shows while it streams", async ({ page }) => {
    await gotoHome(page);
    const region = chat(page);
    await region.getByRole("textbox", { name: "Your question" }).fill("Tell me more [mock:slow]");
    await region.getByRole("button", { name: "Send" }).click();
    const reply = region.getByTestId("chat-line").last();
    await expect(reply).toHaveAttribute("data-status", "streaming");
    await expect(reply).toContainText(MOCK_REPLY_START);
    await expect(reply.getByTestId("chat-related")).toHaveCount(0);
    // Sending is paused while the reply streams, without losing focus or the tab stop.
    await expect(region.getByRole("button", { name: "Send" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });

  test("a failed reply shows a readable error and the panel keeps working", async ({ page }) => {
    await gotoHome(page);
    await ask(page, "Break please [mock:fail]");
    const region = chat(page);
    const failed = region.getByTestId("chat-line").last();
    await expect(failed).toHaveAttribute("data-status", "error");
    await expect(failed).toContainText("Please try again.");

    await ask(page, "And now?");
    await waitForReply(page);
  });

  test("the conversation survives client-side navigation and is gone after a reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoHome(page);
    await ask(page, "Remember me?");
    await waitForReply(page);

    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: "Projects" }).click();
    await expect(page).toHaveURL(/\/projects$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(chat(page).getByText("Remember me?")).toBeVisible();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(chat(page).getByTestId("chat-line")).toHaveCount(1);
  });

  test("nothing about the conversation is stored in the browser", async ({ page, context }) => {
    await gotoHome(page);
    const secret = "Unique question 7f3c";
    await ask(page, secret);
    await waitForReply(page);

    const stored = await page.evaluate(() => {
      const dump = (storage: Storage) =>
        Array.from({ length: storage.length }, (_, i) => {
          const key = storage.key(i) ?? "";
          return `${key}=${storage.getItem(key) ?? ""}`;
        });
      return [...dump(localStorage), ...dump(sessionStorage), document.cookie].join("\n");
    });
    expect(stored).not.toContain(secret);
    expect(stored).not.toContain("test stand-in");
    const cookies = await context.cookies();
    expect(JSON.stringify(cookies)).not.toContain(secret);
  });

  test("works from the keyboard with 44 px targets and a visible focus ring", async ({ page }) => {
    await gotoHome(page);
    const region = chat(page);
    const field = region.getByRole("textbox", { name: "Your question" });
    const send = region.getByRole("button", { name: "Send" });
    await field.focus();
    await field.pressSequentially("Hi");
    await page.keyboard.press("Shift+Enter");
    await field.pressSequentially("there");
    await expect(field).toHaveValue("Hi\nthere");
    await page.keyboard.press("Tab");
    await expect(send).toBeFocused();
    expect(await send.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
    await page.keyboard.press("Enter");
    await waitForReply(page);

    for (const control of [field, send]) {
      const box = (await control.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    // The dialogue scrolls on its own, so it is reachable from the keyboard.
    await expect(region.getByRole("log")).toHaveAttribute("tabindex", "0");
  });

  for (const width of [375, 768, 1280]) {
    test(`no horizontal overflow at ${width} px with a conversation`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await gotoHome(page);
      await ask(page, `A very long word ${"supercalifragilistic".repeat(6)} in my question`);
      await waitForReply(page);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      const box = (await chat(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    });
  }

  test("nothing in the panel animates under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoHome(page);
    await ask(page, "Slowly please [mock:slow]");
    const reply = chat(page).getByTestId("chat-line").last();
    await expect(reply).toHaveAttribute("data-status", "streaming");
    const running = await chat(page).evaluate((section) =>
      section
        .getAnimations({ subtree: true })
        .filter((animation) => animation.playState === "running")
        .map((animation) => (animation as CSSAnimation).animationName),
    );
    expect(running).toEqual([]);
  });

  test("Stop halts a streaming reply and the visitor can ask again", async ({ page }) => {
    await gotoHome(page);
    const region = chat(page);
    await ask(page, "Tell me everything [mock:slow]");
    const reply = lastLine(page);
    await expect(reply).toContainText(MOCK_REPLY_START);
    const stop = region.getByRole("button", { name: "Stop" });
    await expect(stop).toBeVisible();
    expect((await stop.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await stop.click();
    await expect(reply).toHaveAttribute("data-status", "complete");
    await expect(reply).toContainText("You stopped this reply.");
    await expect(stop).toHaveCount(0);
    const field = region.getByRole("textbox", { name: "Your question" });
    await expect(field).toBeFocused();
    await expect(region.getByRole("button", { name: "Send" })).not.toHaveAttribute("aria-disabled");
    // Nothing more arrives after Stop (the slow mock sends a word every 400 ms).
    const stoppedText = await reply.locator("p").first().textContent();
    await page.waitForTimeout(1000);
    expect(await reply.locator("p").first().textContent()).toBe(stoppedText);

    await askAndWait(page, "What have you built?");
  });

  test("Stop works from the keyboard", async ({ page }) => {
    await gotoHome(page);
    const region = chat(page);
    await ask(page, "Slow one [mock:slow]");
    await expect(lastLine(page)).toContainText(MOCK_REPLY_START);
    await page.keyboard.press("Tab");
    await expect(region.getByRole("button", { name: "Stop" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(lastLine(page)).toHaveAttribute("data-status", "complete");
    await expect(region.getByRole("textbox", { name: "Your question" })).toBeFocused();
  });

  test("when the reply ends while Stop has focus, the page does not jump back", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const region = chat(page);
    // Slow words, then a failure after three: the reply ends on its own a second or so later.
    await ask(page, "Slow then broken [mock:slow] [mock:fail]");
    // Only the first three words arrive before the failure.
    await expect(lastLine(page)).toContainText("This");
    await page.keyboard.press("Tab");
    await expect(region.getByRole("button", { name: "Stop" })).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(lastLine(page)).toHaveAttribute("data-status", "error");
    // Focus moved to the field without scrolling the page back to it.
    await expect(region.getByRole("textbox", { name: "Your question" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("Try again does not scroll the page to the composer", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const region = chat(page);
    await ask(page, "Break please [mock:fail]");
    const retry = lastLine(page).getByRole("button", { name: "Try again" });
    await expect(retry).toBeVisible();
    // Scroll so Try again is at the top of the viewport and the composer is below it.
    await retry.evaluate((el) => {
      window.scrollBy(0, el.getBoundingClientRect().top - 120);
    });
    const before = await page.evaluate(() => window.scrollY);
    await retry.click();
    await expect(region.getByRole("textbox", { name: "Your question" })).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });

  test("a tooltip shown only by keyboard focus lets clicks through", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const region = chat(page);
    const send = region.getByRole("button", { name: "Send" });
    const tip = send.getByTestId("chat-tooltip");
    const pointerEvents = () => tip.evaluate((el) => getComputedStyle(el).pointerEvents);
    await region.scrollIntoViewIfNeeded();
    await region.getByRole("textbox", { name: "Your question" }).focus();
    await page.keyboard.press("Tab");
    await expect(send).toBeFocused();
    await expect(tip).toBeVisible();
    expect(await pointerEvents()).toBe("none");
    // A click where the tooltip sits reaches what is under it, not Send.
    const box = (await tip.boundingBox())!;
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("[data-testid='chat-send']") !== null,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(hit).toBe(false);
    // Hovered, it takes the pointer, so it can be moved onto.
    await send.hover();
    await expect.poll(pointerEvents).toBe("auto");
  });

  test("a hovered tooltip closes with Escape while focus is elsewhere, and stays under the pointer", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const region = chat(page);
    const field = region.getByRole("textbox", { name: "Your question" });
    const send = region.getByRole("button", { name: "Send" });
    const tip = send.getByTestId("chat-tooltip");
    await region.scrollIntoViewIfNeeded();
    await field.focus();

    await send.hover();
    await expect(tip).toBeVisible();
    // Moving the pointer from the button onto the tooltip keeps it open.
    const buttonBox = (await send.boundingBox())!;
    const tipBox = (await tip.boundingBox())!;
    await page.mouse.move(buttonBox.x + buttonBox.width / 2, buttonBox.y + 2, { steps: 2 });
    await page.mouse.move(tipBox.x + tipBox.width / 2, tipBox.y + tipBox.height / 2, {
      steps: 6,
    });
    await expect(tip).toBeVisible();
    // Escape dismisses it although the field, not the button, has focus.
    await page.keyboard.press("Escape");
    await expect(tip).toBeHidden();
    await expect(field).toBeFocused();
    // Leaving and hovering again shows it again.
    await page.mouse.move(0, 0);
    await send.hover();
    await expect(tip).toBeVisible();
  });

  test("Stop keeps focus and the page stays put while chunks stream in", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const region = chat(page);
    await ask(page, "Slow [mock:slow]");
    const reply = lastLine(page);
    await expect(reply).toContainText(MOCK_REPLY_START);
    await page.keyboard.press("Tab");
    const stop = region.getByRole("button", { name: "Stop" });
    await expect(stop).toBeFocused();
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      const log: string[] = [];
      (window as unknown as { focusLog: string[] }).focusLog = log;
      document.addEventListener("focusin", (event) => {
        log.push((event.target as HTMLElement).tagName);
      });
    });
    const textBefore = (await reply.textContent()) ?? "";
    // Several 400 ms chunks arrive while Stop has focus.
    await expect
      .poll(async () => ((await reply.textContent()) ?? "").length, { timeout: 5000 })
      .toBeGreaterThan(textBefore.length + 10);
    await expect(stop).toBeFocused();
    expect(
      await page.evaluate(() => (window as unknown as { focusLog: string[] }).focusLog),
    ).toEqual([]);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("an agent failure offers Try again, which asks the same question once more", async ({
    page,
  }) => {
    await gotoHome(page);
    const region = chat(page);
    await ask(page, "Break please [mock:fail]");
    const failed = lastLine(page);
    await expect(failed).toHaveAttribute("data-status", "error");
    const retry = failed.getByRole("button", { name: "Try again" });
    await expect(retry).toBeVisible();
    expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    const request = page.waitForRequest("**/api/chat");
    await retry.click();
    const body: unknown = (await request).postDataJSON();
    expect(body).toEqual({ messages: [{ role: "user", content: "Break please [mock:fail]" }] });
    // The mock fails again; the question is not repeated in the conversation.
    await expect(lastLine(page)).toHaveAttribute("data-status", "error");
    await expect(region.getByText("Break please [mock:fail]")).toHaveCount(1);
    await expect(region.getByRole("button", { name: "Try again" })).toHaveCount(1);
  });

  test("a dropped connection shows a friendly message and Try again recovers", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/chat", async (route) => {
      calls += 1;
      if (calls === 1) await route.abort("connectionreset");
      else await route.continue();
    });
    await gotoHome(page);
    await ask(page, "What have you built?");
    const failed = lastLine(page);
    await expect(failed).toHaveAttribute("data-status", "error");
    await expect(failed).toContainText("Couldn't reach the assistant");

    await failed.getByRole("button", { name: "Try again" }).click();
    await expect(chat(page).getByRole("textbox", { name: "Your question" })).toBeFocused();
    await waitForReply(page);
    await expect(chat(page).getByText(/Couldn't reach the assistant/)).toHaveCount(0);
    await expect(chat(page).getByRole("button", { name: "Try again" })).toHaveCount(0);
  });

  test("a refused request shows the route's reason with Try again", async ({ page }) => {
    let calls = 0;
    await page.route("**/api/chat", async (route) => {
      calls += 1;
      if (calls === 1) {
        await route.fulfill({
          status: 429,
          json: { error: "You're sending messages quickly. Please wait a moment and try again." },
        });
      } else await route.continue();
    });
    await gotoHome(page);
    await ask(page, "Where has he worked?");
    const failed = lastLine(page);
    await expect(failed).toContainText("Please wait a moment and try again.");
    await failed.getByRole("button", { name: "Try again" }).click();
    await waitForReply(page);
  });

  test("a counter appears near the length limit and an over-long message is refused", async ({
    page,
  }) => {
    await gotoHome(page);
    const region = chat(page);
    const field = region.getByRole("textbox", { name: "Your question" });
    const counter = region.getByTestId("chat-counter");

    await field.fill("a".repeat(799));
    await expect(counter).toHaveCount(0);
    await field.fill("a".repeat(850));
    await expect(counter).toHaveText("150 characters left");

    await field.fill("a".repeat(1010));
    await expect(counter).toHaveText(
      /10 characters too many\. Messages can be up to 1000 characters, so shorten this one to send it\./,
    );
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(region.getByRole("button", { name: "Send" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await field.press("Enter");
    await expect(region.getByTestId("chat-line")).toHaveCount(1);
    await expect(field).toHaveValue("a".repeat(1010));

    // Exactly at the limit the message is sent, and the route accepts it.
    await field.fill(`  ${"a".repeat(1000)}  `);
    await expect(counter).toHaveText("0 characters left");
    await field.press("Enter");
    await waitForReply(page);
    await expect(counter).toHaveCount(0);
  });

  for (const [width, height] of [
    [375, 667],
    [1280, 800],
  ] as const) {
    test(`an over-long draft keeps the composer in view at ${width}x${height}, with a danger border`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await gotoHome(page);
      const region = chat(page);
      // A few exchanges first, so the conversation is at its full height.
      for (const question of ["What have you built?", "Where has he worked?"]) {
        await askAndWait(page, question);
      }
      const field = region.getByRole("textbox", { name: "Your question" });
      await field.fill("Long question ".repeat(80));
      await expect(region.getByTestId("chat-counter")).toContainText("too many");
      await region.scrollIntoViewIfNeeded();
      await expectInViewport(page, region.getByTestId("chat-composer"));
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      // The capped conversation stays readable: at least its 12 rem floor.
      expect((await region.getByRole("log").boundingBox())!.height).toBeGreaterThanOrEqual(191);
      // The conversation shrank to make room and still shows the newest message.
      await expect
        .poll(() =>
          region
            .getByRole("log")
            .evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight <= 2),
        )
        .toBe(true);

      // The well around the field turns `danger` (#ff8f8f), like any invalid field.
      const well = region.getByTestId("chat-composer-well");
      await expect
        .poll(() => well.evaluate((el) => getComputedStyle(el).borderTopColor))
        .toBe("rgb(255, 143, 143)");
      await field.fill("Short again");
      // The border colour eases back over 150 ms.
      await expect
        .poll(() => well.evaluate((el) => getComputedStyle(el).borderTopColor))
        .not.toBe("rgb(255, 143, 143)");
    });
  }

  for (const [width, height] of [
    [667, 375],
    [844, 390],
    [640, 360],
    [360, 640],
  ] as const) {
    test(`on a short ${width}x${height} screen the conversation stays readable and the composer stays in the card`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await gotoHome(page);
      const region = chat(page);
      const card = page.getByTestId("home-chat");
      const composer = region.getByTestId("chat-composer");
      const log = region.getByRole("log");

      /** The log is at least its 12 rem floor and the composer lies inside the card. */
      async function expectReadableLayout() {
        expect((await log.boundingBox())!.height).toBeGreaterThanOrEqual(192 - 1);
        const cardBox = (await card.boundingBox())!;
        const composerBox = (await composer.boundingBox())!;
        expect(composerBox.y).toBeGreaterThanOrEqual(cardBox.y);
        expect(composerBox.y + composerBox.height).toBeLessThanOrEqual(cardBox.y + cardBox.height);
      }

      await askAndWait(page, "What have you built?");
      await expectReadableLayout();
      await region
        .getByRole("textbox", { name: "Your question" })
        .fill("Long question ".repeat(80));
      await expect(region.getByTestId("chat-counter")).toContainText("too many");
      await expectReadableLayout();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  for (const width of [375, 768, 1280]) {
    test(`the counter and controls fit at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoHome(page);
      const region = chat(page);
      await region.getByRole("textbox", { name: "Your question" }).fill("a".repeat(1100));
      await expect(region.getByTestId("chat-counter")).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await region.getByRole("textbox", { name: "Your question" }).fill("Slow [mock:slow]");
      await region.getByRole("textbox", { name: "Your question" }).press("Enter");
      await expect(region.getByRole("button", { name: "Stop" })).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await region.scrollIntoViewIfNeeded();
      await expectInViewport(page, region.getByTestId("chat-composer"));
    });
  }

  for (const [width, height] of [
    [1280, 800],
    [375, 667],
  ] as const) {
    test(`Send, Stop and Try again are borderless 44 px icon buttons with tooltips at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await gotoHome(page);
      const region = chat(page);
      const card = page.getByTestId("home-chat");
      const field = region.getByRole("textbox", { name: "Your question" });
      const send = region.getByRole("button", { name: "Send" });

      /** The button is icon-only, borderless and 44 px; its tooltip fits the card and the page. */
      async function expectIconButtonWithTooltip(button: Locator, label: string) {
        await expect(button).toHaveText(label); // only the tooltip's text
        expect(await button.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("0px");
        const box = (await button.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        const tip = button.getByTestId("chat-tooltip");
        await expect(tip).toBeVisible();
        const tipBox = (await tip.boundingBox())!;
        const cardBox = (await card.boundingBox())!;
        expect(tipBox.x).toBeGreaterThanOrEqual(cardBox.x);
        expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width);
        expect(tipBox.x + tipBox.width).toBeLessThanOrEqual(width);
        expect(await overflow(page)).toBeLessThanOrEqual(0);
      }

      await region.scrollIntoViewIfNeeded();
      await expect(send.getByTestId("chat-tooltip")).toBeHidden();
      // Keyboard focus shows the tooltip...
      await field.focus();
      await page.keyboard.press("Tab");
      await expect(send).toBeFocused();
      await expectIconButtonWithTooltip(send, "Send");
      // ...Escape hides it, and so does moving on.
      await page.keyboard.press("Escape");
      await expect(send.getByTestId("chat-tooltip")).toBeHidden();
      await field.focus();
      // Hover shows it too.
      await send.hover();
      await expect(send.getByTestId("chat-tooltip")).toBeVisible();

      await ask(page, "Slow [mock:slow]");
      const stop = region.getByRole("button", { name: "Stop" });
      await expect(stop).toBeVisible();
      await page.keyboard.press("Tab");
      await expect(stop).toBeFocused();
      await expectIconButtonWithTooltip(stop, "Stop");
      await page.keyboard.press("Enter");

      await ask(page, "Break please [mock:fail]");
      const retry = lastLine(page).getByRole("button", { name: "Try again" });
      await retry.focus();
      await expectIconButtonWithTooltip(retry, "Try again");
    });
  }

  test("Send looks disabled while it can't send", async ({ page }) => {
    await gotoHome(page);
    const region = chat(page);
    const send = region.getByRole("button", { name: "Send" });
    const color = () => send.evaluate((el) => getComputedStyle(el).color);
    const enabled = await color();
    await region.getByRole("textbox", { name: "Your question" }).fill("a".repeat(1001));
    await expect(send).toHaveAttribute("aria-disabled", "true");
    await expect.poll(color).not.toBe(enabled);
  });

  test("on phones the buttons get their own row under the text, inside the box", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await gotoHome(page);
    const region = chat(page);
    const well = (await region.getByTestId("chat-composer-well").boundingBox())!;
    const field = (await region.getByRole("textbox", { name: "Your question" }).boundingBox())!;
    const actions = (await region.getByTestId("chat-composer-actions").boundingBox())!;
    // The field spans the box (less its 4 px padding and 1 px border on each side)...
    expect(field.width).toBeGreaterThanOrEqual(well.width - 12);
    // ...and the buttons sit below it, inside the box, at its end.
    expect(actions.y).toBeGreaterThanOrEqual(field.y + field.height - 1);
    expect(actions.y + actions.height).toBeLessThanOrEqual(well.y + well.height);
    expect(well.x + well.width - (actions.x + actions.width)).toBeLessThanOrEqual(8);
  });

  test("on desktop the buttons sit inline at the end of the field", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoHome(page);
    const region = chat(page);
    const field = (await region.getByRole("textbox", { name: "Your question" }).boundingBox())!;
    const actions = (await region.getByTestId("chat-composer-actions").boundingBox())!;
    expect(actions.x).toBeGreaterThanOrEqual(field.x + field.width - 1);
    expect(actions.y).toBeLessThan(field.y + field.height);
  });
});
