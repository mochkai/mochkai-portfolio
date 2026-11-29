import { expect, test, type Locator, type Page } from "@playwright/test";

/** The skill map's `Skills` section on About. */
function skills(page: Page) {
  return page.getByRole("region", { name: "Skills" });
}

/** Escapes RegExp metacharacters so `text` matches literally inside a pattern. */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A skill node by its skill name. */
function skillNode(page: Page, name: string) {
  return skills(page).getByRole("button", { name: new RegExp(`^${escapeRegExp(name)},`) });
}

/** The map SVG. */
function map(page: Page) {
  return page.getByTestId("skill-map");
}

/** The map's current viewBox. */
function viewBox(page: Page) {
  return map(page).evaluate((svg) => svg.getAttribute("viewBox") ?? "");
}

/** Width of the current viewBox in map units (smaller is more zoomed in). */
async function viewWidth(page: Page) {
  return Number((await viewBox(page)).split(" ")[2]);
}

/** Waits until the client has measured the frame and set a live view (not the server box). */
async function waitForLiveView(page: Page) {
  const surface = page.getByTestId("skill-map-surface");
  await expect(surface).toBeVisible();
  await expect
    .poll(async () => {
      const [frame, box] = await Promise.all([
        surface.evaluate((el) => el.getBoundingClientRect()),
        viewBox(page),
      ]);
      const [, , width, height] = box.split(" ").map(Number);
      // A live view has the frame's aspect ratio.
      return Math.abs(width / height - frame.width / frame.height) < 0.01;
    })
    .toBe(true);
}

/** Waits until the view stops moving (a released drag may glide when motion is allowed). */
async function waitForStill(page: Page) {
  await expect
    .poll(async () => {
      const before = await viewBox(page);
      await page.waitForTimeout(150);
      return (await viewBox(page)) === before;
    })
    .toBe(true);
}

/** How many connectors are lit right now. */
function litEdgeCount(page: Page) {
  return skills(page).locator('[data-testid="skill-edge"][data-lit="true"]').count();
}

/** Horizontal overflow of the whole page, in px (0 when nothing scrolls sideways). */
function pageOverflow(page: Page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** Rendered font size of every skill label, in CSS px, with its text. */
function labelSizes(page: Page) {
  return page.getByTestId("skill-name").evaluateAll((labels) =>
    labels.map((label) => {
      const text = label as SVGTextElement;
      const scale = text.ownerSVGElement?.getScreenCTM()?.a ?? 0;
      return { name: text.textContent, px: parseFloat(getComputedStyle(text).fontSize) * scale };
    }),
  );
}

/** Skill names whose box is not fully inside the map frame. */
function namesOutsideFrame(page: Page) {
  return page.evaluate(() => {
    const frame = document
      .querySelector('[data-testid="skill-map-frame"]')!
      .getBoundingClientRect();
    return Array.from(document.querySelectorAll('[data-testid="skill-name"]'))
      .filter((label) => {
        const box = label.getBoundingClientRect();
        return (
          box.left < frame.left ||
          box.right > frame.right ||
          box.top < frame.top ||
          box.bottom > frame.bottom
        );
      })
      .map((label) => label.textContent);
  });
}

/** Whether a node's centre is inside the map frame. */
async function inFrame(page: Page, node: Locator) {
  const [frame, box] = await Promise.all([
    page.getByTestId("skill-map-frame").boundingBox(),
    node.locator("circle").last().boundingBox(),
  ]);
  if (!frame || !box) return false;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  return x > frame.x && x < frame.x + frame.width && y > frame.y && y < frame.y + frame.height;
}

/** Drags with the mouse from the centre of `from` by (dx, dy), in steps. */
async function mouseDrag(page: Page, from: Locator, dx: number, dy: number) {
  const box = await from.boundingBox();
  if (!box) throw new Error("nothing to drag");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

/** A one-finger touch drag through the Chrome DevTools protocol (real touch input). */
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

/**
 * A two-finger pinch through the Chrome DevTools protocol: both fingers go down `from` px apart
 * around (x, y), spread (or close) horizontally to `to` px apart in steps, and lift. With
 * `dragFirst`, the first finger drags a little before the second one lands.
 */
async function touchPinch(
  page: Page,
  x: number,
  y: number,
  from: number,
  to: number,
  { dragFirst = false } = {},
) {
  const cdp = await page.context().newCDPSession(page);
  /** The two finger positions at a given spread. */
  const fingers = (spread: number) => [
    { id: 1, x: x - spread / 2, y },
    { id: 2, x: x + spread / 2, y },
  ];
  // One finger first, then the second, as a person does.
  const [first] = fingers(from);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [first] });
  if (dragFirst) {
    // The first finger drags past the threshold (the surface takes its capture over from the
    // node under it) and comes back, before the second finger lands.
    for (const dx of [10, 20, 10, 0]) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ ...first, x: first.x + dx }],
      });
    }
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(from) });
  for (let step = 1; step <= 10; step++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: fingers(from + ((to - from) * step) / 10),
    });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

/** The current view: viewBox origin and width, and CSS px per map unit. */
async function viewState(page: Page) {
  const [x, y, width] = (await viewBox(page)).split(" ").map(Number);
  const frame = (await page.getByTestId("skill-map-surface").boundingBox())!;
  return { x, y, width, scale: frame.width / width };
}

/** The open skill card. */
function card(page: Page) {
  return skills(page).getByRole("dialog");
}

/**
 * Where a node's disc and the open card are, and the map frame: to check the card hangs from
 * the node's centre (over the lower half of its icon) and that the node is centred.
 */
async function cardGeometry(page: Page, node: Locator) {
  // The focus ring is centred on every kind of node (the start node's logo has circles too).
  const [disc, details, frame] = await Promise.all([
    node.getByTestId("node-focus-ring").boundingBox(),
    card(page).boundingBox(),
    page.getByTestId("skill-map-frame").boundingBox(),
  ]);
  if (!disc || !details || !frame) throw new Error("no card geometry");
  return {
    nodeX: disc.x + disc.width / 2,
    nodeY: disc.y + disc.height / 2,
    discTop: disc.y,
    discBottom: disc.y + disc.height,
    cardTop: details.y,
    cardBottom: details.y + details.height,
    cardLeft: details.x,
    cardRight: details.x + details.width,
    cardWidth: details.width,
    cardCentreX: details.x + details.width / 2,
    frame,
  };
}

/** Checks the card sits under its node, overlapping the lower half of the icon, all in frame. */
async function expectCardUnderNode(page: Page, node: Locator) {
  await expect
    .poll(async () => {
      const g = await cardGeometry(page, node);
      return (
        Math.abs(g.nodeX - (g.frame.x + g.frame.width / 2)) < 4 &&
        Math.abs(g.cardCentreX - g.nodeX) < 2 &&
        Math.abs(g.cardTop - g.nodeY) < 3 &&
        g.cardTop > g.discTop &&
        g.cardTop < g.discBottom &&
        g.cardLeft >= g.frame.x &&
        g.cardRight <= g.frame.x + g.frame.width &&
        g.cardTop >= g.frame.y &&
        g.cardBottom <= g.frame.y + g.frame.height
      );
    })
    .toBe(true);
}

/**
 * A node (skill, hub or the start node) that is well inside the map frame and clear of the
 * open card, so a click or tap on it reaches the map (the card covers whatever lies under it).
 */
async function nodeClearOfCard(page: Page): Promise<Locator> {
  const name = await page.evaluate(() => {
    const frame = document
      .querySelector('[data-testid="skill-map-frame"]')!
      .getBoundingClientRect();
    const open = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    for (const node of document.querySelectorAll('[data-node-id][data-selected="false"]')) {
      const box = node.getBoundingClientRect();
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const inside =
        box.left > frame.left + 8 &&
        box.right < frame.right - 8 &&
        box.top > frame.top + 64 &&
        box.bottom < frame.bottom - 64;
      const pad = 24;
      const clear =
        x < open.left - pad || x > open.right + pad || y < open.top - pad || y > open.bottom + pad;
      if (inside && clear) {
        return node.getAttribute("data-node-id");
      }
    }
    return null;
  });
  if (name === null) throw new Error("no node clear of the card");
  return skills(page).locator(`[data-node-id="${name}"]`);
}

test.describe("skill map", () => {
  test("is server-rendered: every node and connector, Constellation, fitted viewBox", async ({
    request,
  }) => {
    const html = await (await request.get("/about")).text();
    const profile: { skillTree: { skills: { requires?: string[] }[] }[] } = await (
      await request.get("/api/profile")
    ).json();
    const skillCount = profile.skillTree.reduce((n, branch) => n + branch.skills.length, 0);
    const edgeCount =
      profile.skillTree.length +
      profile.skillTree
        .flatMap((branch) => branch.skills)
        .reduce((n, skill) => n + Math.max(1, skill.requires?.length ?? 0), 0);
    expect(html.match(/data-testid="skill-node"/g)).toHaveLength(skillCount);
    expect(html.match(/data-testid="skill-hub"/g)).toHaveLength(profile.skillTree.length);
    expect(html.match(/data-testid="skill-start"/g)).toHaveLength(1);
    expect(html.match(/data-testid="skill-edge"/g)).toHaveLength(edgeCount);
    expect(html).toMatch(/data-testid="skill-map" data-layout="constellation" viewBox="[-\d. ]+"/);
  });

  for (const { width, height } of [
    { width: 1024, height: 800 },
    { width: 1280, height: 900 },
  ]) {
    for (const layout of ["constellation", "tree"] as const) {
      test(`opens on the whole ${layout} map with every name readable at ${width} px`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await expect(map(page)).toHaveAttribute("data-layout", layout);
        await waitForLiveView(page);
        const sizes = await labelSizes(page);
        expect(sizes.length).toBeGreaterThan(10);
        for (const { name, px } of sizes) expect(px, name ?? "").toBeGreaterThanOrEqual(10);
        expect(await namesOutsideFrame(page)).toEqual([]);
        // No details panel: the map spans the whole viewport width.
        await expect(skills(page).getByRole("dialog")).toHaveCount(0);
        const frame = (await page.getByTestId("skill-map-frame").boundingBox())!;
        expect(frame.x).toBeLessThanOrEqual(1);
        expect(frame.width).toBeGreaterThanOrEqual(width - 1);
        expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
      });
    }
  }

  test.describe("desktop", () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test("hover lights the path to the start node; a click opens the centred card", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "Next.js").hover();
      for (const name of ["Next.js", "React", "TypeScript", "JavaScript", "HTML & CSS"]) {
        await expect(skillNode(page, name)).toHaveAttribute("data-on-path", "true");
      }
      await expect(skillNode(page, "Tailwind CSS")).toHaveAttribute("data-on-path", "false");
      await expect(skills(page).getByRole("button", { name: /^Start,/ })).toHaveAttribute(
        "data-on-path",
        "true",
      );
      // Start -> hub -> HTML & CSS -> JavaScript -> TypeScript -> React -> Next.js.
      expect(await litEdgeCount(page)).toBe(6);

      // Hover never opens a card.
      await expect(card(page)).toHaveCount(0);

      await skillNode(page, "REST APIs").click();
      await expect(skillNode(page, "REST APIs")).toHaveAttribute("data-selected", "true");
      const details = skills(page).getByRole("dialog", { name: "REST APIs" });
      await expect(details).toBeFocused();
      await expect(details).toContainText("Builds on Python and Node.js");
      await expect(details).toContainText(/Used in \d+ quests?|No quests yet/);
      await expect(skills(page).locator("[aria-live]")).toHaveCount(0);
      await expectCardUnderNode(page, skillNode(page, "REST APIs"));
      await expect(skillNode(page, "REST APIs")).toHaveAccessibleName(
        "REST APIs, Mastered, requires Python and Node.js",
      );
    });

    test("clicking another skill or an Unlocks chip swaps the card", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "TypeScript").click();
      await expect(card(page)).toHaveAccessibleName("TypeScript");
      await card(page).getByRole("button", { name: "React" }).click();
      await expect(card(page)).toHaveCount(1);
      await expect(card(page)).toHaveAccessibleName("React");
      await expect(skillNode(page, "TypeScript")).toHaveAttribute("data-selected", "false");
      await expectCardUnderNode(page, skillNode(page, "React"));
      await card(page).getByRole("button", { name: "Next.js" }).click();
      await expect(card(page)).toHaveAccessibleName("Next.js");
      await expect(skillNode(page, "Next.js")).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toBeFocused();
      await expectCardUnderNode(page, skillNode(page, "Next.js"));
      // A skill on the map swaps it too, centred again.
      await waitForStill(page);
      const other = await nodeClearOfCard(page);
      await other.click();
      await expect(other).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveCount(1);
      await expect(skillNode(page, "Next.js")).toHaveAttribute("data-selected", "false");
      await expectCardUnderNode(page, other);
      // The X button closes it and focus returns to the node.
      await card(page).getByRole("button", { name: "Close" }).click();
      await expect(card(page)).toHaveCount(0);
      await expect(other).toBeFocused();
    });

    test("a click outside the card closes it; the end of a drag does not", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "Python").click();
      await expect(card(page)).toHaveAccessibleName("Python");
      await waitForStill(page);
      // Dragging the map: the card stays open and follows its node.
      const before = await cardGeometry(page, skillNode(page, "Python"));
      // Start the drag left of the card, on the map itself.
      const start = { x: before.frame.x + 60, y: before.nodeY - 40 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x - 50, start.y + 20, { steps: 4 });
      await page.mouse.move(start.x - 100, start.y + 40, { steps: 4 });
      await page.mouse.up();
      await waitForStill(page);
      await expect(card(page)).toBeVisible();
      const after = await cardGeometry(page, skillNode(page, "Python"));
      expect(after.cardCentreX - before.cardCentreX).toBeLessThan(-60);
      expect(Math.abs(after.cardCentreX - after.nodeX)).toBeLessThan(2);
      expect(Math.abs(after.cardTop - after.nodeY)).toBeLessThan(3);
      // A click on the heading above the map closes it.
      await page.getByRole("heading", { level: 2, name: "Skills" }).click();
      await expect(card(page)).toHaveCount(0);
      await expect(skillNode(page, "Python")).toHaveAttribute("data-selected", "false");
      // Escape closes too.
      await skillNode(page, "Python").click();
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(skillNode(page, "Python")).toBeFocused();
    });

    test("zoom buttons keep the card on its node; the layout toggle closes it", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "Python").click();
      await expect(card(page)).toHaveAccessibleName("Python");
      const view = skills(page).getByRole("group", { name: "Map view" });
      for (const name of ["Zoom in", "Zoom out", "Zoom in"]) {
        await view.getByRole("button", { name }).click();
        await waitForStill(page);
        await expect(card(page)).toHaveAccessibleName("Python");
        const g = await cardGeometry(page, skillNode(page, "Python"));
        expect(Math.abs(g.cardCentreX - g.nodeX)).toBeLessThan(2);
        expect(Math.abs(g.cardTop - g.nodeY)).toBeLessThan(3);
      }
      await skills(page).getByRole("button", { name: "World tree" }).click();
      await expect(card(page)).toHaveCount(0);
    });

    test("Escape belongs to the command palette first and never closes a toast too", async ({
      page,
    }) => {
      await page.goto("/about");
      await page.waitForLoadState("networkidle");
      await waitForLiveView(page);
      // The Easter egg toast (the secret arrow-key input, typed with focus on the page).
      for (const key of [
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
      ]) {
        await page.keyboard.press(key);
      }
      const toast = page.getByTestId("easter-egg-toast");
      await expect(toast).toBeVisible();
      await skillNode(page, "Python").click();
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(toast).toBeVisible();

      // With the palette open over an open card, Escape closes only the palette, and focus
      // returns into the card.
      await skillNode(page, "Python").click();
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Control+k");
      const palette = page.getByRole("dialog", { name: "Fast travel" });
      await expect(palette).toBeVisible();
      // A click inside the modal palette is not an outside click.
      await palette.getByRole("combobox").click();
      await page.keyboard.press("Escape");
      await expect(palette).toBeHidden();
      await expect(card(page)).toHaveAccessibleName("Python");
      expect(await card(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
    });

    test("the map has no frame and its faded edges never cover the content", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      for (const [property, value] of [
        ["border-top-width", "0px"],
        ["border-left-width", "0px"],
        ["border-radius", "0px"],
        ["background-color", "rgba(0, 0, 0, 0)"],
        ["background-image", "none"],
        ["box-shadow", "none"],
        ["overflow", "hidden"],
      ]) {
        await expect(frame, property).toHaveCSS(property, value);
      }
      expect(await frame.evaluate((el) => getComputedStyle(el, "::before").content)).toMatch(
        /^(none|normal)$/,
      );
      // The edge treatment: a mask fade at top and bottom, and the two glowing divider lines.
      expect(
        await page
          .getByTestId("skill-map-surface")
          .evaluate((el) => getComputedStyle(el).maskImage),
      ).toContain("linear-gradient");
      await expect(page.getByTestId("skill-map-edge")).toHaveCount(2);
      // Zoomed in, nodes run past the frame's top and bottom, but nothing of the map is ever
      // drawn over the content just above or below it.
      for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Zoom in" }).click();
      await waitForStill(page);
      // Scroll so the strips just above and below the map are both on screen, below the header.
      const header = (await page.getByRole("banner").boundingBox())!;
      const scrollBy = (await frame.boundingBox())!.y - (header.y + header.height + 12);
      await page.evaluate((dy) => window.scrollBy(0, dy), scrollBy);
      const box = (await frame.boundingBox())!;
      const viewport = page.viewportSize()!;
      // The probes must be real points on screen, or the check below would pass vacuously.
      expect(box.y - 2).toBeGreaterThan(header.y + header.height);
      expect(box.y + box.height + 2).toBeLessThan(viewport.height);
      const heading = (await page
        .getByRole("heading", { level: 2, name: "Skills" })
        .boundingBox())!;
      expect(heading.y + heading.height).toBeLessThanOrEqual(box.y);
      const hits = await page.evaluate(
        ({ top, bottom, width }) => {
          const svg = document.querySelector('[data-testid="skill-map"]');
          const found: string[] = [];
          let probed = 0;
          for (let x = 4; x < width; x += 24) {
            for (const y of [top - 2, bottom + 2]) {
              const hit = document.elementFromPoint(x, y);
              if (hit === null) continue;
              probed++;
              if (svg?.contains(hit)) found.push(`${x},${y}`);
            }
          }
          return { found, probed };
        },
        { top: box.y, bottom: box.y + box.height, width: box.width },
      );
      expect(hits.probed).toBe(2 * Math.ceil((box.width - 4) / 24));
      expect(hits.found).toEqual([]);
      // Inside the map, the same probes do hit it (the probe itself works).
      expect(
        await page.evaluate(
          ({ x, y }) =>
            document
              .querySelector('[data-testid="skill-map-surface"]')
              ?.contains(document.elementFromPoint(x, y)) ?? false,
          { x: box.width / 2, y: box.y + box.height / 2 },
        ),
      ).toBe(true);
      // The toolbars float inside the faded edge bands.
      const controls = await frame.locator("button").all();
      expect(controls.length).toBe(6);
      for (const control of controls) {
        const inside = (await control.boundingBox())!;
        const nearTop = inside.y + inside.height - box.y <= 64;
        const nearBottom = box.y + box.height - inside.y <= 64;
        expect(nearTop || nearBottom, (await control.textContent()) ?? "").toBe(true);
      }
    });

    test("drag pans the map and never selects the node it started on", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByRole("button", { name: "Zoom in" }).click();
      const before = await viewBox(page);
      await mouseDrag(page, skillNode(page, "Python"), -120, 80);
      await expect.poll(() => viewBox(page)).not.toBe(before);
      await expect(skills(page).locator('[data-selected="true"]')).toHaveCount(0);
      await expect(card(page)).toHaveCount(0);
      // A press without movement still opens the card.
      await waitForStill(page);
      await skillNode(page, "Python").click();
      await expect(skillNode(page, "Python")).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveAccessibleName("Python");
    });

    test("zoom buttons, Full view and Centre", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const initial = await viewWidth(page);
      await page.getByRole("button", { name: "Zoom in" }).click();
      await expect.poll(() => viewWidth(page)).toBeLessThan(initial * 0.8);
      await page.getByRole("button", { name: "Full view" }).click();
      await expect.poll(() => viewWidth(page)).toBeCloseTo(initial, 0);
      for (const name of ["Next.js", "LangGraph", "PostgreSQL", "Playwright"]) {
        expect(await inFrame(page, skillNode(page, name)), name).toBe(true);
      }
      await page.getByRole("button", { name: "Zoom out" }).click();
      await expect.poll(() => viewWidth(page)).toBeGreaterThan(initial);
      await page.getByRole("button", { name: "Centre" }).click();
      await expect.poll(() => viewWidth(page)).toBeCloseTo(initial, 0);
    });

    test("Ctrl + wheel zooms the map; a plain wheel scrolls the page", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      const box = (await frame.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const initial = await viewWidth(page);
      const scrollY = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(0, 200);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollY);
      expect(await viewWidth(page)).toBe(initial);
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -200);
      await page.keyboard.up("Control");
      await expect.poll(() => viewWidth(page)).toBeLessThan(initial);
    });

    test("keyboard: Tab reaches the start node, arrows pan focus into view, + − 0 zoom", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const start = skills(page).getByRole("button", { name: /^Start,/ });
      for (
        let i = 0;
        i < 60 && !(await start.evaluate((el) => el === document.activeElement));
        i++
      ) {
        await page.keyboard.press("Tab");
      }
      await expect(start).toBeFocused();
      // A visible focus ring (not the browser outline, which an SVG group would draw square).
      await expect(start.getByTestId("node-focus-ring")).toHaveCSS("opacity", "1");
      const initial = await viewWidth(page);
      await page.keyboard.press("+");
      await page.keyboard.press("+");
      await expect.poll(() => viewWidth(page)).toBeLessThan(initial * 0.6);
      // Next.js is far out on the Front end branch: arrowing to it pans it into view.
      await page.keyboard.press("ArrowDown");
      for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
      await expect(skillNode(page, "Next.js")).toBeFocused();
      // Arrowing never opens a card; Enter does, and Escape hands focus back.
      await expect(card(page)).toHaveCount(0);
      await expect.poll(() => inFrame(page, skillNode(page, "Next.js"))).toBe(true);
      await page.keyboard.press("Enter");
      await expect(card(page)).toHaveAccessibleName("Next.js");
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(skillNode(page, "Next.js")).toBeFocused();
      await waitForStill(page);
      await page.keyboard.press("-");
      await page.keyboard.press("0");
      await expect.poll(() => viewWidth(page)).toBeCloseTo(initial, 0);
    });

    test("switching layouts is remembered across a reload", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const layout = skills(page).getByRole("group", { name: "Map layout" });
      await expect(layout.getByRole("button", { name: "Constellation" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await layout.getByRole("button", { name: "World tree" }).click();
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await page.reload();
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await expect(layout.getByRole("button", { name: "World tree" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await waitForLiveView(page);
      for (const { name, px } of await labelSizes(page)) {
        expect(px, name ?? "").toBeGreaterThanOrEqual(9.9);
      }
      await layout.getByRole("button", { name: "Constellation" }).click();
      await expect(map(page)).toHaveAttribute("data-layout", "constellation");
      await page.reload();
      await expect(map(page)).toHaveAttribute("data-layout", "constellation");
    });
  });

  test.describe("phone", () => {
    test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

    test("opens zoomed to a readable scale, centred on the start node", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      for (const { name, px } of await labelSizes(page)) {
        expect(px, name ?? "").toBeGreaterThanOrEqual(9.9);
      }
      const names = await page.getByTestId("skill-name").all();
      for (const name of names) await expect(name).toBeVisible();
      // The controls float in the map's faded top and bottom edges, as 44 px targets.
      const frameBox = (await page.getByTestId("skill-map-frame").boundingBox())!;
      for (const control of await skills(page)
        .getByRole("group", { name: "Map view" })
        .getByRole("button")
        .all()) {
        const box = (await control.boundingBox())!;
        expect(
          box.y >= frameBox.y + frameBox.height - 64 &&
            box.y + box.height <= frameBox.y + frameBox.height,
          (await control.getAttribute("aria-label")) ?? (await control.textContent()) ?? "",
        ).toBe(true);
        expect(box.x + box.width).toBeLessThanOrEqual(375);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      const [frame, start] = await Promise.all([
        page.getByTestId("skill-map-frame").boundingBox(),
        skills(page)
          .getByRole("button", { name: /^Start,/ })
          .boundingBox(),
      ]);
      expect(Math.abs(start!.x + start!.width / 2 - (frame!.x + frame!.width / 2))).toBeLessThan(4);
      // The frame is about 70 % of the viewport tall and spans its full width.
      expect(frame!.height).toBeGreaterThan(500);
      expect(frame!.height).toBeLessThanOrEqual(0.7 * 800 + 1);
      expect(frame!.x).toBeLessThanOrEqual(1);
      expect(frame!.width).toBeGreaterThanOrEqual(374);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("a one-finger drag pans without opening; a tap opens the card", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      const before = await viewBox(page);
      const python = (await skillNode(page, "Python").boundingBox())!;
      await touchDrag(page, python.x + python.width / 2, python.y + python.height / 2, -60, 90);
      await expect.poll(() => viewBox(page)).not.toBe(before);
      await expect(skills(page).locator('[data-selected="true"]')).toHaveCount(0);
      await waitForStill(page);
      await skillNode(page, "Python").tap();
      await expect(skillNode(page, "Python")).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveAccessibleName("Python");
    });

    test("a multi-step touch drag keeps panning with the finger all the way", async ({ page }) => {
      // No glide, so the map ends exactly where the finger does.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const before = await viewState(page);
      // Start on a node: Chrome implicitly captures the touch to it, and the surface must keep
      // the gesture when it takes that capture over past the drag threshold.
      const node = (await skillNode(page, "Node.js").boundingBox())!;
      await touchDrag(page, node.x + node.width / 2, node.y + node.height / 2, 120, 0);
      const after = await viewState(page);
      const moved = (before.x - after.x) * before.scale;
      expect(moved).toBeGreaterThan(120 * 0.85);
      expect(moved).toBeLessThan(120 * 1.15);
      expect(after.width).toBeCloseTo(before.width, 0);
      await expect(skills(page).locator('[data-selected="true"]')).toHaveCount(0);
    });

    test("a two-finger pinch zooms the map", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      const box = (await frame.boundingBox())!;
      const before = await viewState(page);
      await touchPinch(page, box.x + box.width / 2, box.y + box.height / 2, 60, 200);
      const zoomedIn = await viewState(page);
      // Fingers 60 -> 200 px apart: a 3.3x spread, capped by the zoom limit (about 3.1x here).
      const limit = Math.min(200 / 60, 2.5 / before.scale);
      expect(before.width / zoomedIn.width).toBeGreaterThan(limit * 0.85);
      await touchPinch(page, box.x + box.width / 2, box.y + box.height / 2, 200, 70);
      expect((await viewState(page)).width).toBeGreaterThan(zoomedIn.width * 1.8);
      await expect(skills(page).locator('[data-selected="true"]')).toHaveCount(0);
    });

    test("a pinch that starts after a one-finger drag still zooms", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      const box = (await frame.boundingBox())!;
      const before = await viewState(page);
      await touchPinch(page, box.x + box.width / 2, box.y + box.height / 2, 60, 200, {
        dragFirst: true,
      });
      const limit = Math.min(200 / 60, 2.5 / before.scale);
      expect(before.width / (await viewState(page)).width).toBeGreaterThan(limit * 0.85);
    });

    test("the page still scrolls when touching outside the map", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await expect(page.getByTestId("skill-map-surface")).toHaveCSS("touch-action", "none");
      const heading = page.getByRole("heading", { level: 2, name: "Skills" });
      await heading.scrollIntoViewIfNeeded();
      const box = (await heading.boundingBox())!;
      const scrollY = await page.evaluate(() => window.scrollY);
      await touchDrag(page, box.x + 20, box.y + box.height / 2, 0, -200);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollY + 50);
    });

    test("a tap centres the skill under a narrow card; outside taps close, others swap", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      await skillNode(page, "Python").tap();
      await expect(card(page)).toHaveAccessibleName("Python");
      await expectCardUnderNode(page, skillNode(page, "Python"));
      const { cardWidth } = await cardGeometry(page, skillNode(page, "Python"));
      expect(cardWidth).toBeLessThanOrEqual(0.9 * 375 + 1);
      // Tapping another node on the map (above the card) swaps it, centred again.
      await waitForStill(page);
      const other = await nodeClearOfCard(page);
      await other.tap();
      await expect(other).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveCount(1);
      await expect(skillNode(page, "Python")).toHaveAttribute("data-selected", "false");
      await expectCardUnderNode(page, other);
      // A tap outside the card (on the page above the map) closes it.
      await page.getByRole("heading", { level: 2, name: "Skills" }).tap();
      await expect(card(page)).toHaveCount(0);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("Full view fits the whole map in the frame", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByRole("button", { name: "Full view" }).click();
      for (const name of ["Next.js", "LangGraph", "PostgreSQL", "Playwright"]) {
        await expect.poll(() => inFrame(page, skillNode(page, name)), name).toBe(true);
      }
    });
  });

  test.describe("reduced motion", () => {
    test.use({ viewport: { width: 1280, height: 900 } });
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("zooms are instant, drags do not glide and the lit path is still", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const initial = await viewWidth(page);
      await page.getByRole("button", { name: "Zoom in" }).click();
      // No animation frames: the very next read is the final view.
      expect(await viewWidth(page)).toBeLessThan(initial * 0.8);
      await mouseDrag(page, page.getByTestId("skill-map-surface"), -200, 0);
      const released = await viewBox(page);
      await page.waitForTimeout(300);
      expect(await viewBox(page)).toBe(released);

      // Opening a card centres its node at once (no animation frames).
      await skillNode(page, "Python").click();
      await expect(card(page)).toBeVisible();
      const opened = await cardGeometry(page, skillNode(page, "Python"));
      expect(Math.abs(opened.nodeX - (opened.frame.x + opened.frame.width / 2))).toBeLessThan(4);
      await expect(card(page)).toHaveCSS("animation-name", "none");
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);

      const node = skillNode(page, "React");
      await page.getByRole("button", { name: "Full view" }).click();
      await node.hover();
      await expect(node).toHaveAttribute("data-on-path", "true");
      const path = skills(page).getByTestId("skill-path");
      await expect(path).toHaveCSS("animation-name", "none");
      await expect(path).toHaveCSS("opacity", "1");
      await expect(skills(page).getByTestId("skill-flow").first()).toHaveCSS(
        "animation-name",
        "none",
      );
      const running = await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (animation) =>
                animation.playState === "running" &&
                Number(animation.effect?.getComputedTiming().activeDuration ?? 0) > 0.011,
            ).length,
      );
      expect(running).toBe(0);
    });
  });

  test("the lit path powers up and flows when motion is allowed", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/about");
    await waitForLiveView(page);
    await skillNode(page, "React").hover();
    const path = skills(page).getByTestId("skill-path");
    await expect(path).toHaveCSS("animation-name", "path-charge");
    await expect(skills(page).getByTestId("skill-flow").first()).toHaveCSS(
      "animation-name",
      "skill-flow",
    );
    // The glow lives on the wrapper, so the charge's filter never hides it.
    const wrapperFilter = await path.evaluate(
      (el) => getComputedStyle(el.parentElement as Element).filter,
    );
    expect(wrapperFilter).toContain("drop-shadow");
  });
});
