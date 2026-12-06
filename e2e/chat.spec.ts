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
const MOCK_REPLY_START = "Greetings,";

/** The chat section on Home. */
function chat(page: Page) {
  return page.getByRole("region", { name: "Ask mochkai" });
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

/** Waits until the newest message is a complete, non-empty reply from mochkai. */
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

  test("shows mochkai's header, the AI assistant label, the disclosure and a greeting", async ({
    page,
  }) => {
    await gotoHome(page);
    const region = chat(page);
    await expect(region).toBeVisible();
    await expect(region.getByRole("heading", { name: "Ask mochkai" })).toBeVisible();
    await expect(region.getByText("AI assistant", { exact: true })).toBeVisible();
    await expect(
      region.getByText(/only knows what is on this site and can be wrong/),
    ).toBeVisible();
    const log = region.getByRole("log", { name: "Conversation with mochkai" });
    await expect(log).toHaveAttribute("aria-live", "polite");
    await expect(log.getByText(/I'm mochkai, the AI assistant for .+'s portfolio/)).toBeVisible();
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

  test("mochkai answers on the left and the visitor's message sits on the right", async ({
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
    await expect(reply.getByText(/^mochkai:?$/)).toBeVisible();
    await expect(reply.getByTestId("chat-avatar")).toBeVisible();

    const visitorBox = (await visitor.boundingBox())!;
    const replyBox = (await reply.boundingBox())!;
    // The visitor's panel hugs the right edge and stays within 75 % of the width...
    expect(log.x + log.width - (visitorBox.x + visitorBox.width)).toBeLessThanOrEqual(12);
    expect(visitorBox.width).toBeLessThanOrEqual(log.width * 0.75 + 1);
    expect(visitorBox.x).toBeGreaterThan(log.x + log.width / 2);
    // ...while mochkai's reply starts at the left edge.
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
    await expect(lastLine(page)).toContainText("stand-in guide");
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
    expect(stored).not.toContain("Greetings");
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
});
