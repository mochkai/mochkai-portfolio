import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * Project media (#43): neutrally framed diagram images, their explanations and the
 * full-screen pan-and-zoom viewer. The `embed` type (Lucid, click-to-load) is still supported but
 * no project uses it now; its facade is covered by unit tests, and the CSP still allows it.
 */

const BUILDER = "/projects/ai-integration-builder";
const PLATFORM = "/projects/serverless-integration-platform";

/** The builder page's diagrams: caption and file name, in page order (#86). */
const MEDIA: Record<string, { caption: string; file: string }[]> = {
  [BUILDER]: [
    { caption: "Overview — the builder in one view", file: "builder-overview" },
    { caption: "Agent flow — what happens to one message", file: "builder-agent-flow" },
    { caption: "Architecture — every service in the builder", file: "builder-architecture" },
    {
      caption: "Application workflow — what each user action does",
      file: "builder-application-workflow",
    },
    {
      caption: "Chat message — from the browser to the agent and back",
      file: "builder-api-chat-message",
    },
    { caption: "GET /templates — list the templates", file: "builder-api-get-templates" },
    {
      caption: "GET /integrations — list the user's integrations",
      file: "builder-api-get-integrations",
    },
    {
      caption: "GET /integrations/{id} — load one integration",
      file: "builder-api-get-integration",
    },
    {
      caption: "POST /integrations — save a new integration",
      file: "builder-api-post-integration",
    },
    {
      caption: "POST /integrations/{id} — update an integration",
      file: "builder-api-post-integration-id",
    },
    {
      caption: "GET /reviews — list what is waiting for a decision",
      file: "builder-api-get-reviews",
    },
    { caption: "POST /reviews/{id} — approve or reject", file: "builder-api-post-review" },
    { caption: "Webhook processing — receiving an event", file: "builder-webhook-processing" },
    {
      caption: "Integration processing — running it step by step",
      file: "builder-integration-processing",
    },
  ],
};

/** The parts of a project entry these tests read. */
interface ProjectEntry {
  slug: string;
  approachMedia?: string[];
  documentation?: { media?: string[] }[];
  media?: { id: string; caption: string; src: string }[];
}

/** The pages whose diagrams are checked against the content file (#88 to #94, #96, #97). */
const DATA_DRIVEN_SLUGS = [
  "mochkai-portfolio",
  "code-factory",
  "latency-eu-migration",
  "terraform-provisioning",
  "login-prototypes",
  "headless-cms-sleep-brand",
  "travel-commerce-storefront",
  "signage-player",
  "design-review-app",
];

const PROJECTS = JSON.parse(
  readFileSync(join(__dirname, "../src/data/projects.json"), "utf8"),
) as ProjectEntry[];

for (const slug of DATA_DRIVEN_SLUGS) {
  const project = PROJECTS.find((entry) => entry.slug === slug)!;
  // Page order: the approach's diagrams, then each Documentation section's.
  const ids = [
    ...(project.approachMedia ?? []),
    ...(project.documentation ?? []).flatMap((section) => section.media ?? []),
  ];
  MEDIA[`/projects/${slug}`] = ids.map((id) => {
    const { caption, src } = project.media!.find((item) => item.id === id)!;
    return { caption, file: src.replace(/^.*\/|\.png$/g, "") };
  });
}

/** The first figure's "View full size" button. */
function viewButton(page: Page): Locator {
  return page.getByRole("button", { name: "View full size" }).first();
}

/** The open viewer dialog. */
function viewer(page: Page): Locator {
  return page.locator("dialog[open][data-testid='image-viewer']");
}

/** The viewer's pan surface. */
function surface(page: Page): Locator {
  return viewer(page).getByTestId("image-viewer-surface");
}

/** The viewer's current scale, once its frame is measured. */
async function scale(page: Page): Promise<number> {
  await expect(surface(page)).toHaveAttribute("data-scale", /\d/);
  return Number(await surface(page).getAttribute("data-scale"));
}

/** Opens the first diagram's viewer with the button and waits for it to go live. */
async function openViewer(page: Page, path = BUILDER): Promise<void> {
  await page.goto(path);
  await viewButton(page).click();
  await expect(viewer(page)).toBeVisible();
  await scale(page);
}

/** Horizontal overflow of the page, in px (0 when nothing scrolls sideways). */
function overflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** A one-finger touch drag through CDP, as in `e2e/skill-tree.spec.ts`. */
async function touchDrag(page: Page, x: number, y: number, dx: number, dy: number) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let step = 1; step <= 8; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: x + (dx * step) / 8, y: y + (dy * step) / 8 }],
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.describe("project media", () => {
  for (const [path, items] of Object.entries(MEDIA)) {
    test(`${path} shows captioned diagrams with alt text and explanations`, async ({ page }) => {
      await page.goto(path);
      // Every diagram sits in the section that explains it, so there is no closing Media section.
      await expect(page.getByRole("region", { name: "Media" })).toHaveCount(0);
      const figures = page.getByTestId("project-media-item");
      await expect(figures).toHaveCount(items.length);
      for (const [index, { caption, file }] of items.entries()) {
        const figure = figures.nth(index);
        await figure.scrollIntoViewIfNeeded();
        await expect(figure).toHaveAccessibleName(caption);
        const img = figure.locator("img");
        expect((await img.getAttribute("alt"))?.trim().length).toBeGreaterThan(40);
        await expect(img).toHaveJSProperty("complete", true);
        expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
        expect(await img.getAttribute("src")).toContain(
          encodeURIComponent(`/images/projects/diagrams/${file}.png`),
        );
        await expect(figure.getByRole("button", { name: "View full size" })).toBeVisible();

        // An explanation follows the figure as body text and describes it, when it has one.
        const descriptionId = await figure.getAttribute("aria-describedby");
        if (descriptionId) {
          await expect(page.locator(`[id="${descriptionId}"] p`)).not.toHaveCount(0);
        }
      }
      // No third-party frame anywhere.
      await expect(page.locator("iframe")).toHaveCount(0);
    });
  }

  test("the viewer opens from the button, traps focus, and Escape closes it", async ({ page }) => {
    await openViewer(page);
    const dialog = viewer(page);
    await expect(dialog).toHaveAccessibleName(MEDIA[BUILDER][0].caption);
    await expect(surface(page)).toBeFocused();
    // The page behind is inert: Tab only cycles through the viewer's controls.
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(() => {
          const open = document.querySelector("dialog[open]");
          return (
            !!open &&
            (open.contains(document.activeElement) || document.activeElement === document.body)
          );
        }),
      ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(viewButton(page)).toBeFocused();
  });

  test("a click on the inline image opens it; the Close button returns focus", async ({ page }) => {
    await page.goto(BUILDER);
    const frame = page.getByTestId("media-image-frame").nth(2);
    await frame.click();
    await expect(viewer(page)).toHaveAccessibleName(MEDIA[BUILDER][2].caption);
    await viewer(page).getByRole("button", { name: "Close viewer" }).click();
    await expect(viewer(page)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "View full size" }).nth(2)).toBeFocused();
  });

  test("the page behind does not scroll while the viewer is open", async ({ page }) => {
    await page.goto(BUILDER);
    await viewButton(page).scrollIntoViewIfNeeded();
    const scrollY = await page.evaluate(() => window.scrollY);
    await viewButton(page).click();
    await expect(viewer(page)).toBeVisible();
    await scale(page);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      "hidden",
    );
    // Wheel and keyboard scrolling over the viewer's header leave the page where it was.
    const header = viewer(page).getByRole("heading", { name: MEDIA[BUILDER][0].caption });
    await header.hover();
    await page.mouse.wheel(0, 800);
    await page.keyboard.press("PageDown");
    await page.keyboard.press("End");
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);

    await page.keyboard.press("Escape");
    await expect(viewer(page)).toHaveCount(0);
    // The native dialog closes at once, but its `close` event (which closes the viewer and
    // releases the lock) is queued as a task by the HTML spec, so it lands a moment later.
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).overflow))
      .not.toBe("hidden");
    await page.mouse.wheel(0, 400);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollY);
  });

  test("the viewer is titled by its own caption copy and no id repeats", async ({ page }) => {
    await openViewer(page);
    const titleId = await viewer(page).getAttribute("aria-labelledby");
    expect(titleId).toMatch(/-caption-viewer$/);
    await expect(viewer(page).locator(`[id="${titleId}"]`)).toHaveText(MEDIA[BUILDER][0].caption);
    const duplicates = await page.evaluate(() => {
      const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
      return ids.filter((id, index) => ids.indexOf(id) !== index);
    });
    expect(duplicates).toEqual([]);
  });

  for (const width of [375, 1280]) {
    test(`a very tall diagram is capped inline at ${width} px and shown whole`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(BUILDER);
      const frame = page.getByTestId("media-image-frame").nth(1);
      const img = frame.locator("img");
      await expect(img).toHaveJSProperty("complete", true);
      const box = (await img.boundingBox())!;
      // The cap is min(80svh, 52rem); its natural height would be far taller on desktop.
      expect(box.height).toBeLessThanOrEqual(Math.min(800 * 0.8, 52 * 16) + 1);
      expect(await img.evaluate((el) => getComputedStyle(el).objectFit)).toBe("contain");
      // The viewer still opens on the full image.
      await frame.click();
      await expect(viewer(page)).toHaveAccessibleName(MEDIA[BUILDER][1].caption);
      await expect(viewer(page).getByRole("link", { name: /Open file/ })).toHaveCount(0);
    });
  }

  test("zoom buttons, keys and Fit change the scale", async ({ page }) => {
    await openViewer(page);
    const fit = await scale(page);
    await viewer(page).getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(() => scale(page)).toBeCloseTo(fit * 1.4, 3);
    await viewer(page).getByRole("button", { name: "Zoom out" }).click();
    await expect.poll(() => scale(page)).toBeCloseTo(fit, 3);
    await surface(page).focus();
    await page.keyboard.press("+");
    await expect.poll(() => scale(page)).toBeGreaterThan(fit * 1.3);
    await viewer(page).getByRole("button", { name: "Fit" }).click();
    await expect.poll(() => scale(page)).toBeCloseTo(fit, 3);
  });

  test("the wheel zooms at the pointer, a drag pans and a double click zooms in", async ({
    page,
  }) => {
    // The tall agent flow: it fits at a small scale, so there is room to zoom three times over.
    await page.goto(BUILDER);
    await page.getByRole("button", { name: "View full size" }).nth(1).click();
    await expect(viewer(page)).toHaveAccessibleName(MEDIA[BUILDER][1].caption);
    const fit = await scale(page);
    const box = (await surface(page).boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;

    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => scale(page)).toBeGreaterThan(fit * 1.2);

    const before = await surface(page).getAttribute("data-view-box");
    await page.mouse.down();
    await page.mouse.move(cx + 120, cy + 60, { steps: 6 });
    await page.mouse.up();
    await expect(surface(page)).not.toHaveAttribute("data-view-box", before ?? "");

    const zoomed = await scale(page);
    await page.mouse.dblclick(cx, cy);
    await expect.poll(() => scale(page)).toBeGreaterThan(zoomed * 3);
    // The page itself never zoomed or scrolled sideways.
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });

  test("Full screen puts the viewer into full screen and back", async ({ page }) => {
    await openViewer(page);
    const button = viewer(page).getByRole("button", { name: "Full screen" });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => document.fullscreenElement?.getAttribute("data-testid"))).toBe(
      "image-viewer-panel",
    );
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "false");
  });

  test("the viewer has no Open file link", async ({ page }) => {
    await openViewer(page);
    await expect(viewer(page).getByRole("link", { name: /Open file/ })).toHaveCount(0);
  });

  test.describe("on a 375 px phone with touch", () => {
    test.use({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true });

    test("a finger drag pans the image", async ({ page }) => {
      await openViewer(page);
      const box = (await surface(page).boundingBox())!;
      const before = await surface(page).getAttribute("data-view-box");
      await touchDrag(page, box.x + box.width / 2, box.y + box.height / 2, -90, 70);
      await expect(surface(page)).not.toHaveAttribute("data-view-box", before ?? "");
      // Every toolbar control is a 44 px target and the toolbar fits the phone.
      for (const control of await viewer(page).locator("button, a").all()) {
        const size = (await control.boundingBox())!;
        expect(size.height).toBeGreaterThanOrEqual(44);
        expect(size.x + size.width).toBeLessThanOrEqual(375);
      }
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  });

  for (const width of [375, 768, 1280, 1920]) {
    test(`fits ${width} px without horizontal scrolling`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const path of [PLATFORM, ...Object.keys(MEDIA)]) {
        await page.goto(path);
        for (const frame of await page.getByTestId("media-image-frame").all()) {
          const box = (await frame.boundingBox())!;
          expect(box.x).toBeGreaterThanOrEqual(0);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
        }
        expect(await overflow(page), `${path} at ${width}px`).toBeLessThanOrEqual(0);
      }
      await page.goto(BUILDER);
      await viewButton(page).click();
      const dialog = (await viewer(page).boundingBox())!;
      expect(dialog.width).toBeLessThanOrEqual(width);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    });
  }

  test("the platform page shows its own four diagrams without opening anything", async ({
    page,
  }) => {
    await page.goto(PLATFORM);
    // The approach shows the architecture and the Lambda flow; the Documentation shows the same two
    // as sequence diagrams for technical readers, so there is no closing Media section (#87).
    for (const name of [
      "serverless-architecture.png",
      "serverless-lambda-flow.png",
      "serverless-architecture-sequence.png",
      "serverless-lambda-sequence.png",
    ]) {
      await expect(page.locator(`img[src*='${name}']`)).toBeVisible();
    }
    const docs = page.getByRole("region", { name: "Documentation" });
    await expect(docs.locator("img[src*='diagrams']")).toHaveCount(2);
    await expect(page.getByRole("region", { name: "Media" })).toHaveCount(0);
    await expect(page.locator("img[src*='diagrams']")).toHaveCount(4);
    // The builder's diagrams describe the AI builder, not the platform.
    await expect(page.locator("img[src*='builder-']")).toHaveCount(0);
  });

  test("the retired configuration framework URL redirects to the platform page", async ({
    page,
  }) => {
    const response = await page.goto("/projects/integration-config-framework");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(new RegExp(`${PLATFORM}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Serverless integration platform",
    );
    // The framework is the page's first key decision.
    await expect(
      page.getByRole("heading", { level: 3, name: "One codebase, configured by JSON" }),
    ).toBeVisible();
  });

  test("the media pages keep the Lucid frame-src (embeds stay supported) and frame-ancestors 'none'", async ({
    request,
  }) => {
    const res = await request.get(BUILDER);
    const csp = res.headers()["content-security-policy"];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toMatch(/(^|;\s*)frame-src https:\/\/lucid\.app(;|$)/);
  });

  test.describe("under reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("zooms are instant and nothing in the viewer transitions or animates", async ({
      page,
    }) => {
      await openViewer(page);
      const fit = await scale(page);
      await viewer(page).getByRole("button", { name: "Zoom in" }).click();
      // No easing: the very next read is already at the target.
      expect(await scale(page)).toBeCloseTo(fit * 1.4, 3);

      const moving = await page.evaluate(() =>
        document
          .getAnimations()
          .filter((animation) => {
            const timing = animation.effect?.getComputedTiming();
            return animation.playState === "running" && Number(timing?.activeDuration) > 0.011;
          })
          .map((animation) => String((animation.effect as KeyframeEffect | null)?.target)),
      );
      expect(moving).toEqual([]);
      for (const control of await viewer(page).locator("button").all()) {
        const animation = await control.evaluate((el) => getComputedStyle(el).animationName);
        expect(animation).toBe("none");
      }
    });
  });
});
