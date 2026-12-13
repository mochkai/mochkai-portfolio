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

/** The map's fixed default scale (CSS px per map unit), `DEFAULT_SCALE` in `map-view.ts`. */
const DEFAULT_SCALE = 1;

/** CSS px per map unit right now. */
async function currentScale(page: Page) {
  return (await viewState(page)).scale;
}

/** Ids of the nodes whose centre is not inside the map frame. */
function nodesOutsideFrame(page: Page) {
  return page.evaluate(() => {
    const frame = document
      .querySelector('[data-testid="skill-map-frame"]')!
      .getBoundingClientRect();
    return Array.from(document.querySelectorAll("[data-node-id]"))
      .filter((node) => {
        const box = node.querySelector('[data-testid="node-focus-ring"]')!.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return x <= frame.left || x >= frame.right || y <= frame.top || y >= frame.bottom;
      })
      .map((node) => node.getAttribute("data-node-id"));
  });
}

/**
 * Whether the open node is drawn on top, as the card's emblem: what is under its centre, and a
 * point just above the card's top edge, belongs to the node and not to the card.
 */
function emblemOnTop(page: Page, node: Locator) {
  return node.evaluate((element) => {
    const disc = element.querySelector('[data-testid="node-focus-ring"]')!.getBoundingClientRect();
    const card = document.querySelector('[role="dialog"]')!.getBoundingClientRect();
    const x = disc.x + disc.width / 2;
    const atCentre = document.elementFromPoint(x, disc.y + disc.height / 2);
    // A little below the card's top edge, still inside the node's lower half.
    const belowEdge = document.elementFromPoint(x, card.top + 8);
    return element.contains(atCentre) && element.contains(belowEdge);
  });
}

/** The centre of a node's disc on screen (its focus ring is centred on every kind). */
async function nodeCentre(node: Locator) {
  const box = (await node.getByTestId("node-focus-ring").boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Checks the start node is in the middle of the map frame (within 2 px). */
async function expectStartCentred(page: Page) {
  const frame = (await page.getByTestId("skill-map-frame").boundingBox())!;
  const start = await nodeCentre(skills(page).getByRole("button", { name: /^Start,/ }));
  expect(Math.abs(start.x - (frame.x + frame.width / 2))).toBeLessThan(2);
  expect(Math.abs(start.y - (frame.y + frame.height / 2))).toBeLessThan(2);
}

/**
 * Checks the World tree's start node is horizontally centred near the top of the frame, its label
 * 12 px below the top toolbar band (64 px) and clear of the layout button, with a hub below it on
 * screen.
 */
async function expectTreeStartAtTop(page: Page) {
  const frame = (await page.getByTestId("skill-map-frame").boundingBox())!;
  const start = await nodeCentre(skills(page).getByRole("button", { name: /^Start,/ }));
  const label = (await page.getByTestId("start-name").boundingBox())!;
  const toggle = (await page.getByTestId("skill-map-layout-toggle").boundingBox())!;
  expect(Math.abs(start.x - (frame.x + frame.width / 2))).toBeLessThan(2);
  expect(start.y).toBeLessThan(frame.y + frame.height / 2);
  // The layout counts 0.8 em of the 16 px label above its baseline. (The element's own box is the
  // font's line box, which is taller than the capitals.)
  const baseline = await page.getByTestId("start-name").evaluate((el) => {
    const text = el as SVGTextElement;
    const { d, f } = text.getScreenCTM()!;
    return Number(text.getAttribute("y")) * d + f;
  });
  expect(Math.abs(baseline - 0.8 * 16 - (frame.y + 64 + 12))).toBeLessThan(2);
  expect(label.y).toBeGreaterThan(toggle.y + toggle.height);
  // Its nearest hub is below it, clear of the bottom toolbar band.
  const hub = await nodeCentre(skills(page).getByRole("button", { name: /^DevOps branch/ }));
  expect(hub.x).toBeLessThan(frame.x + frame.width);
  expect(hub.y).toBeGreaterThan(start.y + 100);
  expect(hub.y).toBeLessThan(frame.y + frame.height - 64);
}

/**
 * Checks the Collapse all button sits right beside the layout switch, as big, and covers no hub,
 * no start node and none of their names.
 */
async function expectFoldAllClear(page: Page) {
  const layout = (await page.getByTestId("skill-map-layout-toggle").boundingBox())!;
  const button = (await page.getByTestId("skill-map-fold-all").boundingBox())!;
  expect(button.width).toBe(layout.width);
  expect(button.height).toBe(layout.height);
  expect(button.width).toBeGreaterThanOrEqual(44);
  expect(button.y).toBe(layout.y);
  const gap = button.x - (layout.x + layout.width);
  expect(gap).toBeGreaterThanOrEqual(4);
  expect(gap).toBeLessThanOrEqual(12);
  const covered = await page.evaluate((box) => {
    const ids = [...document.querySelectorAll('[data-node-id^="@"]')].map(
      (node) => (node as SVGElement).dataset.nodeId!,
    );
    return ids.filter((id) =>
      [
        document.querySelector(`[data-node-id="${id}"] [data-testid="node-focus-ring"]`)!,
        document.querySelector(`[data-magnify-label="${id}"]`)!,
      ].some((element) => {
        const { left, right, top, bottom } = element.getBoundingClientRect();
        return (
          left < box.x + box.width && right > box.x && top < box.y + box.height && bottom > box.y
        );
      }),
    );
  }, button);
  expect(covered).toEqual([]);
}

/** Whether a node's whole ring is inside the map frame, between the 64 px toolbar bands. */
async function clearOfToolbarBands(page: Page, node: Locator) {
  const [frame, box] = await Promise.all([
    page.getByTestId("skill-map-frame").boundingBox(),
    node.getByTestId("node-focus-ring").boundingBox(),
  ]);
  if (!frame || !box) return false;
  // The focus ring measured here is drawn a little outside the node itself.
  const slack = 3;
  return (
    box.x >= frame.x - slack &&
    box.x + box.width <= frame.x + frame.width + slack &&
    box.y >= frame.y + 64 - slack &&
    box.y + box.height <= frame.y + frame.height - 64 + slack
  );
}

/**
 * Checks the Constellation's start view on a phone: zoomed out, centred on the start node, with
 * every hub and every skill on a hub (read from the profile) in the clear part of the frame.
 */
async function expectPhoneStartView(page: Page) {
  await waitForStill(page);
  const scale = await currentScale(page);
  expect(scale).toBeLessThan(DEFAULT_SCALE);
  expect(scale).toBeGreaterThanOrEqual(0.35);
  await expectStartCentred(page);
  const profile: {
    skillTree: { name: string; skills: { name: string; requires?: string[] }[] }[];
  } = await (await page.request.get("/api/profile")).json();
  for (const branch of profile.skillTree) {
    const hub = skills(page).getByRole("button", {
      name: new RegExp(`^${escapeRegExp(branch.name)} branch`),
    });
    expect(await clearOfToolbarBands(page, hub), branch.name).toBe(true);
    for (const { name, requires = [] } of branch.skills) {
      if (requires.length > 0) continue;
      expect(await clearOfToolbarBands(page, skillNode(page, name)), name).toBe(true);
    }
  }
}

/** The rendered width of a node's magnifying drawing, in CSS px. */
async function drawnWidth(node: Locator) {
  return (await node.locator("[data-magnify]").boundingBox())!.width;
}

/** A node's magnification right now (its CSS `scale`, 1 when none is set). */
function magnifyOf(node: Locator) {
  return node
    .locator("[data-magnify]")
    .evaluate((el) => Number((el as SVGElement).style.scale || 1));
}

/** How many nodes are magnified right now. */
function magnifiedCount(page: Page) {
  return page
    .locator("[data-magnify]")
    .evaluateAll(
      (elements) => elements.filter((el) => (el as SVGElement).style.scale !== "").length,
    );
}

/**
 * Nodes whose magnification does not match their distance from the pointer at (x, y), by the same
 * falloff as `magnifyScale`: the kind's maximum over the node, 1x from 92 map units past its edge.
 */
function magnifyMismatches(page: Page, x: number, y: number) {
  return page.evaluate(
    ({ px, py }) => {
      const svg = document.querySelector<SVGSVGElement>('[data-testid="skill-map"]')!;
      const unit = svg.getScreenCTM()!.a;
      const kinds = [
        { prefix: "@start", max: 1.25, edge: 52 },
        { prefix: "@hub-", max: 1.35, edge: 49 },
        { prefix: "", max: 1.5, edge: 28 },
      ];
      return Array.from(document.querySelectorAll<SVGElement>("[data-magnify]"))
        .filter((el) => {
          const { max, edge } = kinds.find(({ prefix }) => el.dataset.magnify!.startsWith(prefix))!;
          const ring = el.querySelector('[data-testid="node-focus-ring"]')!.getBoundingClientRect();
          const distance = Math.hypot(ring.x + ring.width / 2 - px, ring.y + ring.height / 2 - py);
          const past = Math.max(0, distance / unit - edge) / 92;
          const expected = past < 1 ? 1 + (max - 1) * ((Math.cos(Math.PI * past) + 1) / 2) : 1;
          return Math.abs(Number(el.style.scale || 1) - expected) > 0.02;
        })
        .map((el) => el.getAttribute("data-magnify"));
    },
    { px: x, py: y },
  );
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

/**
 * Checks the card sits under its node, which sits on the card's top edge as its emblem (about
 * half overlapping, fully visible and drawn above the card), at the default scale, all in frame.
 */
async function expectCardUnderNode(page: Page, node: Locator) {
  await expect
    .poll(async () => {
      const g = await cardGeometry(page, node);
      return (
        Math.abs((await currentScale(page)) - DEFAULT_SCALE) < 0.01 &&
        g.discTop >= g.frame.y &&
        (await emblemOnTop(page, node)) &&
        Math.abs(g.nodeX - (g.frame.x + g.frame.width / 2)) < 4 &&
        Math.abs(g.cardCentreX - g.nodeX) < 2 &&
        Math.abs(g.cardTop - g.nodeY) < 3 &&
        g.cardTop > g.discTop &&
        g.cardTop < g.discBottom &&
        g.cardLeft >= g.frame.x &&
        g.cardRight <= g.frame.x + g.frame.width &&
        g.cardTop >= g.frame.y &&
        g.cardBottom <= g.frame.y + g.frame.height &&
        // The emblem and card together are centred between the toolbar bands when they fit
        // (the focus ring sits 4 px inside the emblem's halo, so allow a few px).
        (g.cardBottom - g.discTop > g.frame.height - 128 ||
          Math.abs((g.discTop + g.cardBottom) / 2 - (g.frame.y + g.frame.height / 2)) < 5)
      );
    })
    .toBe(true);
}

/**
 * A node with a card (a skill or the start node) whose whole disc is inside the map frame and clear of
 * the open card, its emblem and the toolbar buttons, so a click or tap on it reaches the map
 * (labels take no pointer events, so they may run under the card).
 */
async function nodeClearOfCard(page: Page): Promise<Locator> {
  const name = await page.evaluate(() => {
    const frame = document
      .querySelector('[data-testid="skill-map-frame"]')!
      .getBoundingClientRect();
    const blockers = [
      document.querySelector('[role="dialog"]')!,
      document.querySelector('[data-node-id][data-selected="true"]')!,
      ...document.querySelectorAll('[data-testid="skill-map-frame"] button'),
    ].map((element) => element.getBoundingClientRect());
    const gap = 1;
    for (const node of document.querySelectorAll(
      '[data-node-id][data-selected="false"]:not([data-testid="skill-hub"])',
    )) {
      const disc = node.querySelector('[data-testid="node-focus-ring"]')!;
      const box = disc.getBoundingClientRect();
      const inside =
        box.left > frame.left + 8 &&
        box.right < frame.right - 8 &&
        box.top > frame.top + 8 &&
        box.bottom < frame.bottom - 8;
      const clear = blockers.every(
        (other) =>
          box.bottom < other.top - gap ||
          box.top > other.bottom + gap ||
          box.right < other.left - gap ||
          box.left > other.right + gap,
      );
      if (inside && clear) return node.getAttribute("data-node-id");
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
    { width: 375, height: 800 },
    { width: 1024, height: 800 },
    { width: 1280, height: 900 },
  ]) {
    for (const layout of ["constellation", "tree"] as const) {
      test(`opens the ${layout} map on the start node at ${width} px`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await expect(map(page)).toHaveAttribute("data-layout", layout);
        await waitForLiveView(page);
        if (layout === "constellation" && width < 480) {
          // A phone opens zoomed out, to show the hubs and the skills on them.
          await expectPhoneStartView(page);
        } else {
          // The same scale on every screen, whatever the number of skills: 1 CSS px per unit.
          expect(await currentScale(page)).toBeCloseTo(DEFAULT_SCALE, 2);
          const sizes = await labelSizes(page);
          expect(sizes.length).toBeGreaterThan(10);
          for (const { name, px } of sizes) expect(px, name ?? "").toBeGreaterThanOrEqual(10);
        }
        // The Constellation's start node sits exactly in the middle; the World tree's sits near
        // the top, so the tree fills the frame below it.
        if (layout === "tree") await expectTreeStartAtTop(page);
        else await expectStartCentred(page);
        // No details panel: the map spans the whole viewport width.
        await expect(skills(page).getByRole("dialog")).toHaveCount(0);
        const frame = (await page.getByTestId("skill-map-frame").boundingBox())!;
        expect(frame.x).toBeLessThanOrEqual(1);
        expect(frame.width).toBeGreaterThanOrEqual(width - 1);
        expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
      });
    }
  }

  for (const { width, height, touch } of [
    { width: 1280, height: 900, touch: false },
    { width: 375, height: 812, touch: true },
  ]) {
    test.describe(`Centre with a card open at ${width} px`, () => {
      test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

      test("closes the card and returns to the start node", async ({ page }) => {
        await page.goto("/about");
        await waitForLiveView(page);
        await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
        const node = skillNode(page, "API design");
        if (touch) await node.tap();
        else await node.click();
        await expect(card(page)).toHaveAccessibleName("API design");
        await waitForStill(page);
        const centre = page.getByRole("button", { name: "Centre" });
        if (touch) await centre.tap();
        else await centre.click();
        await expect(card(page)).toHaveCount(0);
        await expect(node).toHaveAttribute("data-selected", "false");
        await expect(centre).toBeFocused();
        await waitForStill(page);
        if (touch) await expectPhoneStartView(page);
        else expect(await currentScale(page)).toBeCloseTo(DEFAULT_SCALE, 2);
        await expectStartCentred(page);
      });
    });
  }

  /**
   * Checks the open card and its node (the emblem) are on screen, below the sticky header, once
   * any page scroll has settled.
   */
  async function expectCardOnScreen(page: Page, node: Locator) {
    await expect
      .poll(async () => {
        const header = await page.locator("[data-site-header]").boundingBox();
        const headerBottom = Math.max(0, header ? header.y + header.height : 0);
        const viewportHeight = page.viewportSize()!.height;
        const [disc, details] = await Promise.all([
          node.getByTestId("node-focus-ring").boundingBox(),
          card(page).boundingBox(),
        ]);
        if (!disc || !details) return false;
        return (
          disc.y >= headerBottom - 1 &&
          details.y + details.height <= viewportHeight + 1 &&
          details.y > disc.y
        );
      })
      .toBe(true);
  }

  // The character sheet above the map is short (#67), so nodes near the bottom of the screen are
  // visible on load: a click there must not leave the card below the fold.
  for (const { width, height, skill } of [
    { width: 1440, height: 900, skill: "API design" },
    { width: 1920, height: 940, skill: "Front end frameworks" },
    { width: 1280, height: 900, skill: "Mobile development" },
    { width: 1920, height: 1080, skill: "Web fundamentals" },
  ]) {
    test(`a click on ${skill} without scrolling first shows its card at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/about");
      await waitForLiveView(page);
      const node = skillNode(page, skill);
      await expect(node).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await node.click();
      await expect(card(page)).toHaveAccessibleName(skill);
      await expectCardOnScreen(page, node);
      await expect(card(page)).toBeFocused();
    });
  }

  test("the start node shows the chat avatar with no second rim, in both layouts", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const avatar = page.waitForResponse((r) => r.url().endsWith("/images/chat-avatar.svg"));
    await page.goto("/about");
    expect((await avatar).ok()).toBe(true);
    await waitForLiveView(page);
    const start = skills(page).getByRole("button", { name: /^Start,/ });
    for (const layout of ["constellation", "tree"] as const) {
      if (layout === "tree") {
        // From the keyboard, so the focus below still counts as keyboard focus.
        await page.getByTestId("skill-map-layout-toggle").focus();
        await page.keyboard.press("Enter");
        await expect(map(page)).toHaveAttribute("data-layout", "tree");
      }
      const disc = start.getByTestId("node-disc");
      const image = start.locator('[data-testid="skill-map-logo"] image');
      await expect(image).toHaveAttribute("href", "/images/chat-avatar.svg");
      // The avatar's own ring is the only rim: the disc under it draws none.
      await expect(disc).toHaveCSS("stroke", "none");
      // Same size as the disc, so the node keeps its size; the START label stays.
      const discBox = (await disc.boundingBox())!;
      const imageBox = (await image.boundingBox())!;
      expect(Math.abs(imageBox.width - discBox.width), layout).toBeLessThan(1);
      expect(Math.abs(imageBox.x - discBox.x), layout).toBeLessThan(1);
      await expect(page.getByTestId("start-name")).toBeVisible();
      // Keyboard focus still shows the focus ring around it.
      await start.focus();
      await expect(start.getByTestId("node-focus-ring")).toHaveCSS("opacity", "1");
      await start.blur();
    }
  });

  test("opening a card that is already on screen does not scroll the page", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/about");
    await waitForLiveView(page);
    await page.getByTestId("skill-map-frame").evaluate((el) => {
      // The frame's top just under the header: the centred card fits on screen.
      window.scrollBy(0, el.getBoundingClientRect().top - 80);
    });
    const before = await page.evaluate(() => window.scrollY);
    const node = skillNode(page, "API design");
    await node.click();
    await expect(card(page)).toHaveAccessibleName("API design");
    await expectCardOnScreen(page, node);
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
  });

  test("opening a card from the keyboard brings it on screen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/about");
    await waitForLiveView(page);
    const node = skillNode(page, "Next.js");
    await node.evaluate((el) => (el as unknown as HTMLElement).focus({ preventScroll: true }));
    await page.keyboard.press("Enter");
    await expect(card(page)).toHaveAccessibleName("Next.js");
    await expectCardOnScreen(page, node);
  });

  test("a ?skill= link without a hash opens the card on screen", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/about?skill=python");
    await expect(card(page)).toHaveAccessibleName("Python");
    await expectCardOnScreen(page, skillNode(page, "Python"));
  });

  test("on a phone, a tap on a node near the bottom of the screen shows its card", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.goto("/about");
    await waitForLiveView(page);
    // The map's top 160 px above the bottom of the screen.
    await page.getByTestId("skill-map-frame").evaluate((el) => {
      window.scrollBy(0, el.getBoundingClientRect().top - (window.innerHeight - 160));
    });
    // The lowest node whose centre is on screen.
    const name = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll("[data-node-id]")]
        .map((el) => ({
          el,
          r: el.querySelector('[data-testid="node-focus-ring"]')!.getBoundingClientRect(),
        }))
        .filter(
          ({ r }) =>
            r.top + r.height / 2 < window.innerHeight - 8 &&
            r.left >= 0 &&
            r.right <= window.innerWidth,
        )
        .sort((a, b) => b.r.top - a.r.top);
      const label = nodes
        .find(({ el }) => /,/.test(el.getAttribute("aria-label") ?? ""))
        ?.el.getAttribute("aria-label");
      return label?.split(",")[0] ?? null;
    });
    expect(name).not.toBeNull();
    const node = skillNode(page, name!);
    await node.tap();
    await expect(card(page)).toBeVisible();
    await expectCardOnScreen(page, node);
    await context.close();
  });

  test.describe("desktop", () => {
    test.use({ viewport: { width: 1280, height: 900 } });

    test("hover lights the path to the start node; a click opens the centred card", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      // Full view, so the far end of the longest chain is on screen.
      await page.getByRole("button", { name: "Full view" }).click();
      await waitForStill(page);
      await skillNode(page, "TypeScript").hover();
      for (const name of ["TypeScript", "JavaScript", "HTML & CSS", "Web fundamentals"]) {
        await expect(skillNode(page, name)).toHaveAttribute("data-on-path", "true");
      }
      await expect(skillNode(page, "Tailwind CSS")).toHaveAttribute("data-on-path", "false");
      await expect(skills(page).getByRole("button", { name: /^Start,/ })).toHaveAttribute(
        "data-on-path",
        "true",
      );
      // Start -> hub -> Web fundamentals -> HTML & CSS -> JavaScript -> TypeScript.
      expect(await litEdgeCount(page)).toBe(5);

      // Hover never opens a card.
      await expect(card(page)).toHaveCount(0);

      await skillNode(page, "REST & OAuth").click();
      await expect(skillNode(page, "REST & OAuth")).toHaveAttribute("data-selected", "true");
      const details = skills(page).getByRole("dialog", { name: "REST & OAuth" });
      await expect(details).toBeFocused();
      await expect(details).toContainText("Builds on API design");
      await expect(details).toContainText(/Used in \d+ projects?|No projects yet/);
      await expect(details).toContainText(/Used in \d+ compan(y|ies)|No companies yet/);
      await expect(skills(page).locator("[aria-live]")).toHaveCount(0);
      await expectCardUnderNode(page, skillNode(page, "REST & OAuth"));
      await expect(skillNode(page, "REST & OAuth")).toHaveAccessibleName(
        "REST & OAuth, Mastered, requires API design",
      );
    });

    test("clicking another skill or an Unlocks chip swaps the card", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "Front end frameworks").click();
      await expect(card(page)).toHaveAccessibleName("Front end frameworks");
      await card(page).getByRole("button", { name: "React" }).click();
      await expect(card(page)).toHaveCount(1);
      await expect(card(page)).toHaveAccessibleName("React");
      await expect(skillNode(page, "Front end frameworks")).toHaveAttribute(
        "data-selected",
        "false",
      );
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

    test("a click outside closes the card; a drag closes it and pans in the same gesture", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "API design").click();
      await expect(card(page)).toHaveAccessibleName("API design");
      const before = await viewState(page);
      const g = await cardGeometry(page, skillNode(page, "API design"));
      // One drag on the map beside the card: the card closes and the map pans the whole way.
      const start = { x: g.frame.x + 60, y: g.nodeY - 40 };
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x - 50, start.y, { steps: 4 });
      await page.mouse.move(start.x - 100, start.y, { steps: 4 });
      await page.mouse.up();
      await expect(card(page)).toHaveCount(0);
      const after = await viewState(page);
      expect((after.x - before.x) * before.scale).toBeGreaterThan(100 * 0.9);
      expect((after.x - before.x) * before.scale).toBeLessThan(100 * 1.1);
      // Focus was in the card: it goes back to the node, not to the page.
      await expect(skillNode(page, "API design")).toBeFocused();
      // A click on the heading above the map closes it.
      await skillNode(page, "API design").click();
      await expect(card(page)).toHaveAccessibleName("API design");
      await page.getByRole("heading", { level: 2, name: "Skills" }).click();
      await expect(card(page)).toHaveCount(0);
      await expect(skillNode(page, "API design")).toHaveAttribute("data-selected", "false");
      // Escape closes too.
      await skillNode(page, "API design").click();
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(skillNode(page, "API design")).toBeFocused();
    });

    test("any zoom or view action closes an open card and acts at once", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const view = skills(page).getByRole("group", { name: "Map view" });
      /** Opens API design's card at the default scale. */
      const open = async () => {
        await view.getByRole("button", { name: "Centre" }).click();
        await waitForStill(page);
        await skillNode(page, "API design").click();
        await expectCardUnderNode(page, skillNode(page, "API design"));
        await waitForStill(page);
      };
      for (const [name, check] of [
        ["Zoom in", (scale: number) => scale > DEFAULT_SCALE * 1.2],
        ["Zoom out", (scale: number) => scale < DEFAULT_SCALE / 1.2],
        ["Full view", (scale: number) => scale < DEFAULT_SCALE * 0.95],
      ] as const) {
        await open();
        const button = view.getByRole("button", { name });
        await expect(button).not.toHaveAttribute("aria-disabled");
        await button.click();
        // One press: the card closes and the view changes.
        await expect(card(page), name).toHaveCount(0);
        await expect.poll(async () => check(await currentScale(page)), name).toBe(true);
        await expect(button).toBeFocused();
      }
      // Ctrl + wheel over the card zooms the map (never the page) and closes the card.
      await open();
      const box = (await card(page).boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.keyboard.down("Control");
      await page.mouse.wheel(0, -300);
      await page.keyboard.up("Control");
      await expect(card(page)).toHaveCount(0);
      await expect.poll(() => currentScale(page)).toBeGreaterThan(DEFAULT_SCALE * 1.1);
      // The layout switch closes it too.
      await open();
      await skills(page).getByRole("button", { name: "Switch to world tree layout" }).click();
      await expect(card(page)).toHaveCount(0);
    });

    test("the open node sits on the card's top edge as its emblem, above the card", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      for (const node of [
        skillNode(page, "Web fundamentals"),
        skillNode(page, "Front end frameworks"),
        skills(page).getByRole("button", { name: /^Start,/ }),
      ]) {
        await node.click();
        await expectCardUnderNode(page, node);
        const g = await cardGeometry(page, node);
        // The whole node shows: its top is above the card, about half of it overlaps the card.
        expect(g.discTop).toBeLessThan(g.cardTop);
        expect(g.cardTop - g.discTop).toBeGreaterThan((g.discBottom - g.discTop) * 0.4);
        expect(g.cardTop - g.discTop).toBeLessThan((g.discBottom - g.discTop) * 0.6);
        // No duplicate icon inside the card: the heading has no badge.
        await expect(card(page).getByRole("heading", { level: 3 })).toBeVisible();
        await expect(card(page).locator("[data-testid=skill-map-logo]")).toHaveCount(0);
        const headingTop = (await card(page).getByRole("heading", { level: 3 }).boundingBox())!.y;
        expect(headingTop).toBeGreaterThan(g.discBottom - 20);
        await page.keyboard.press("Escape");
        await expect(card(page)).toHaveCount(0);
        await expect(node).toBeFocused();
      }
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
      await skillNode(page, "API design").click();
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(toast).toBeVisible();

      // With the palette open over an open card, Escape closes only the palette, and focus
      // returns into the card.
      await skillNode(page, "API design").click();
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Control+k");
      const palette = page.getByRole("dialog", { name: "Fast travel" });
      await expect(palette).toBeVisible();
      // A click inside the modal palette is not an outside click.
      await palette.getByRole("combobox").click();
      await page.keyboard.press("Escape");
      await expect(palette).toBeHidden();
      await expect(card(page)).toHaveAccessibleName("API design");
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
        const name = (await control.getAttribute("aria-label")) ?? (await control.textContent());
        expect(nearTop || nearBottom, name ?? "").toBe(true);
      }
    });

    test("a drag is never clamped: the map can leave the frame, and Centre brings it back", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      const box = (await frame.boundingBox())!;
      // Three long drags to the right, from empty space near the frame's left edge.
      for (let i = 0; i < 3; i++) {
        await page.mouse.move(box.x + 30, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + 600, box.y + box.height / 2, { steps: 6 });
        await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2, { steps: 6 });
        await page.mouse.up();
      }
      await page.waitForTimeout(400);
      // Every node is off to the right of the frame, and stays there.
      const outside = async () => {
        const centres = await skills(page)
          .locator("[data-node-id]")
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().left));
        return centres.every((left) => left > box.x + box.width);
      };
      expect(await outside()).toBe(true);
      await page.waitForTimeout(400);
      expect(await outside()).toBe(true);
      await page.getByRole("button", { name: "Centre" }).click();
      await expectStartCentred(page);
    });

    for (const layout of ["constellation", "tree"] as const) {
      test(`branch hubs read as categories, bigger than skills, in the ${layout}`, async ({
        page,
      }) => {
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await expect(map(page)).toHaveAttribute("data-layout", layout);
        await waitForLiveView(page);
        // Away from the map, so nothing is magnified.
        await page.mouse.move(2, 2);
        const size = async (node: Locator) => {
          const box = (await node.getByTestId("node-disc").boundingBox())!;
          return Math.max(box.width, box.height);
        };
        const skill = await size(skillNode(page, "Python"));
        const hubs = skills(page).getByTestId("skill-hub");
        const profile: { skillTree: unknown[] } = await (
          await page.request.get("/api/profile")
        ).json();
        await expect(hubs).toHaveCount(profile.skillTree.length);
        for (const hub of await hubs.all()) {
          // A hexagonal crest with a double rune ring, about 1.5x a skill's disc.
          await expect(hub.getByTestId("hub-rune-ring")).toHaveCount(2);
          expect(await hub.getByTestId("node-disc").evaluate((el) => el.tagName)).toBe("path");
          const hubSize = await size(hub);
          expect(hubSize / skill).toBeGreaterThanOrEqual(1.5);
          expect(hubSize).toBeGreaterThanOrEqual(44);
        }
        // The start node stays the largest.
        const start = await size(skills(page).getByRole("button", { name: /^Start,/ }));
        expect(start).toBeGreaterThan(await size(hubs.first()));
      });
    }

    test("the open node's label hides while it is the emblem", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await skillNode(page, "API design").click();
      await expectCardUnderNode(page, skillNode(page, "API design"));
      // The card names it; its accessible name stays.
      await expect(page.getByTestId("skill-name").filter({ hasText: /^API design$/ })).toHaveCount(
        0,
      );
      await expect(skillNode(page, "API design")).toHaveAccessibleName(/^API design, /);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("skill-name").filter({ hasText: /^API design$/ })).toHaveCount(
        1,
      );
    });

    test("nodes magnify as the mouse comes near, without moving", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const node = skillNode(page, "API design");
      const rest = await drawnWidth(node);
      const at = await nodeCentre(node);
      // Far away (outside the map): normal size.
      await page.mouse.move(5, 5);
      await page.mouse.move(at.x + 10, at.y + 10, { steps: 4 });
      await expect.poll(() => magnifyOf(node)).toBe(1.5);
      // Rendered bigger once the short transition settles, with its centre in place.
      await expect.poll(() => drawnWidth(node)).toBeGreaterThan(rest * 1.45);
      const after = await nodeCentre(node);
      expect(Math.abs(after.x - at.x)).toBeLessThan(1);
      expect(Math.abs(after.y - at.y)).toBeLessThan(1);
      // Half the reach past its edge (28 + 46 px): half way.
      await page.mouse.move(at.x + 74, at.y, { steps: 2 });
      await expect.poll(() => magnifyOf(node)).toBeCloseTo(1.25, 1);
      // Every node's size matches its distance from the pointer.
      await expect.poll(() => magnifyMismatches(page, at.x + 74, at.y)).toEqual([]);
      // Leaving the map returns every node to its size.
      await page.mouse.move(at.x, 2);
      await page.mouse.move(5, 5);
      await expect.poll(() => magnifiedCount(page)).toBe(0);
      await expect.poll(() => drawnWidth(node)).toBeLessThan(rest + 0.5);
    });

    for (const layout of ["constellation", "tree"] as const) {
      test(`a skill, a hub and the start node magnify clearly in the ${layout}, on top and off their names`, async ({
        page,
      }) => {
        await page.emulateMedia({ reducedMotion: "no-preference" });
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await waitForLiveView(page);
        await page
          .getByTestId("skill-map-frame")
          .evaluate((frame) => frame.scrollIntoView({ block: "center" }));
        for (const [node, scale] of [
          [skillNode(page, "Cloud infrastructure"), 1.5],
          [skills(page).getByRole("button", { name: /^DevOps branch/ }), 1.35],
          [skills(page).getByRole("button", { name: /^Start,/ }), 1.25],
        ] as const) {
          const at = await nodeCentre(node);
          // Off the exact centre: the whole node is the plateau.
          await page.mouse.move(at.x + 14, at.y - 8, { steps: 4 });
          await expect.poll(() => magnifyOf(node)).toBe(scale);
          const shown = await node.evaluate((el) => {
            const id = el.getAttribute("data-node-id")!;
            const disc = el.querySelector('[data-testid="node-disc"]')!.getBoundingClientRect();
            const label = document
              .querySelector(`[data-magnify-label="${id}"]`)!
              .getBoundingClientRect();
            const top = document.querySelector("[data-magnify-top]")!;
            return {
              overlap: Math.min(disc.bottom, label.bottom) - Math.max(disc.top, label.top),
              topHref: top.getAttribute("href"),
              drawing: `#${el.querySelector("[data-magnify] > [id]")!.id}`,
            };
          });
          // Above or below its name, never over it, and redrawn above its neighbours.
          expect(shown.overlap).toBeLessThanOrEqual(1);
          expect(shown.topHref).toBe(shown.drawing);
        }
        // Away from the map everything is back to its size and the copy is gone.
        await page.mouse.move(5, 5);
        await expect.poll(() => magnifiedCount(page)).toBe(0);
        await expect(page.locator("[data-magnify-top]")).not.toHaveAttribute("href");
      });
    }

    test("the magnifier's frame loop stops once every size is settled", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const node = skillNode(page, "Cloud infrastructure");
      const at = await nodeCentre(node);
      await page.mouse.move(at.x, at.y, { steps: 3 });
      await expect.poll(() => magnifyOf(node)).toBe(1.5);
      const writes = await node.locator("[data-magnify]").evaluate(
        (el) =>
          new Promise<number>((resolve) => {
            let count = 0;
            const observer = new MutationObserver((records) => (count += records.length));
            observer.observe((el as SVGElement).ownerSVGElement!, {
              attributes: true,
              subtree: true,
            });
            setTimeout(() => {
              observer.disconnect();
              resolve(count);
            }, 400);
          }),
      );
      expect(writes).toBe(0);
    });

    for (const layout of ["constellation", "tree"] as const) {
      test(`a click on a hub folds its branch and a second one brings it back, in the ${layout}`, async ({
        page,
      }) => {
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await waitForLiveView(page);
        await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
        const hub = skills(page).getByRole("button", { name: /^DevOps branch, 24 skills/ });
        const git = skills(page).locator('[data-skill-id="git"]');
        const other = skills(page).locator('[data-skill-id="databases"]');
        const before = await viewBox(page);
        await expect(hub).toHaveAttribute("aria-expanded", "true");
        await hub.click();
        await expect(hub).toHaveAttribute("aria-expanded", "false");
        // The Tab stop, with no focus ring after a press with the mouse.
        await expect(hub).toHaveAttribute("tabindex", "0");
        await expect(hub.getByTestId("node-focus-ring")).toHaveCSS("opacity", "0");
        await expect(hub.getByTestId("hub-count")).toHaveText("+24");
        await expect(card(page)).toHaveCount(0);
        // Hidden: not visible, not focusable, no name in the accessibility tree.
        await expect(git).toBeHidden();
        expect(
          await git.evaluate((el) => {
            (el as SVGElement).focus();
            return document.activeElement === el;
          }),
        ).toBe(false);
        await expect(skillNode(page, "Git")).toHaveCount(0);
        await expect(page.getByTestId("skill-name").filter({ hasText: /^Git$/ })).toBeHidden();
        await expect(page.locator('[data-testid="skill-edge"][data-to="git"]')).toBeHidden();
        // Nothing else moved.
        await expect(other).toBeVisible();
        expect(await viewBox(page)).toBe(before);
        // Focus skips the hidden skills.
        await hub.focus();
        await page.keyboard.press("ArrowRight");
        await expect(skills(page).getByRole("button", { name: /^AI dev branch/ })).toBeFocused();
        // Enter and Space toggle too.
        await hub.focus();
        await page.keyboard.press("Enter");
        await expect(hub).toHaveAttribute("aria-expanded", "true");
        await expect(git).toBeVisible();
        await page.keyboard.press("Space");
        await expect(hub).toHaveAttribute("aria-expanded", "false");
        await expect(git).toBeHidden();
        // The state carries over to the other layout.
        await page.getByRole("button", { name: /^Switch to/ }).click();
        await expect(hub).toHaveAttribute("aria-expanded", "false");
        await expect(git).toBeHidden();
      });
    }

    for (const layout of ["constellation", "tree"] as const) {
      test(`Collapse all folds every branch and Expand all brings them back, in the ${layout}`, async ({
        page,
      }) => {
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await waitForLiveView(page);
        const before = await viewBox(page);
        const button = page.getByTestId("skill-map-fold-all");
        const hubs = skills(page).getByTestId("skill-hub");
        /** How many hubs say their branch is open. */
        const open = () =>
          hubs.evaluateAll(
            (all) => all.filter((hub) => hub.getAttribute("aria-expanded") === "true").length,
          );
        const visibleSkills = skills(page).getByTestId("skill-node").filter({ visible: true });
        const total = await visibleSkills.count();
        expect(total).toBeGreaterThan(50);
        await expect(button).toHaveAccessibleName("Collapse all");
        await expect(button).toHaveAttribute("title", "Collapse all");
        // Beside the layout switch, the same size, clear of it and of the start view's hubs.
        await expectFoldAllClear(page);
        await button.click();
        await expect(visibleSkills).toHaveCount(0);
        expect(await open()).toBe(0);
        await expect(button).toHaveAccessibleName("Expand all");
        expect(await viewBox(page)).toBe(before);
        // A single hub keeps the button in sync.
        const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
        await hub.click();
        await expect(button).toHaveAccessibleName("Collapse all");
        await hub.click();
        await expect(button).toHaveAccessibleName("Expand all");
        // By keyboard, focus stays on the button; the map's Tab stop is a visible node.
        await button.focus();
        await page.keyboard.press("Enter");
        await expect(visibleSkills).toHaveCount(total);
        await expect(button).toBeFocused();
        const skill = skillNode(page, "Cloud infrastructure");
        await skill.focus();
        await button.focus();
        await page.keyboard.press("Space");
        await expect(visibleSkills).toHaveCount(0);
        await expect(button).toBeFocused();
        const stops = skills(page).locator('[data-node-id][tabindex="0"]');
        await expect(stops).toHaveCount(1);
        await expect(stops).toHaveAttribute("data-node-id", "@hub-devops");
        // The other layout shows the same.
        await page.getByTestId("skill-map-layout-toggle").click();
        await expect(visibleSkills).toHaveCount(0);
        await expect(button).toHaveAccessibleName("Expand all");
      });
    }

    test("Collapse all closes an open card, and the hover zoom treats it as a toolbar", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page
        .getByTestId("skill-map-frame")
        .evaluate((frame) => frame.scrollIntoView({ block: "center" }));
      await skillNode(page, "Web fundamentals").click();
      await expect(card(page)).toBeVisible();
      const button = page.getByTestId("skill-map-fold-all");
      await button.click();
      await expect(card(page)).toHaveCount(0);
      await expect(button).toBeFocused();
      await expect(button).toHaveAccessibleName("Expand all");
      // A chip expands one branch, and the name follows.
      await page.getByRole("button", { name: "Centre" }).click();
      await waitForStill(page);
      await skills(page)
        .getByRole("button", { name: /^Start,/ })
        .click();
      await card(page).getByRole("button", { name: "DevOps" }).click();
      await expect(button).toHaveAccessibleName("Collapse all");
      // Playwright may scroll the page to click a chip while the card opens, taking the toolbar
      // out of the window: bring the map back, and wait for the pan to the hub to arrive.
      const frame = page.getByTestId("skill-map-frame");
      await frame.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
      await expect
        .poll(async () => {
          const [at, box] = [await nodeCentre(hub), (await frame.boundingBox())!];
          const [dx, dy] = [at.x - box.x - box.width / 2, at.y - box.y - box.height / 2];
          return Math.hypot(dx, dy);
        })
        .toBeLessThan(2);
      await waitForStill(page);
      // Drag the hub right under the button: it would magnify there, were it not a toolbar.
      const from = await nodeCentre(hub);
      const box = (await button.boundingBox())!;
      const to = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x + 60, to.y + 60, { steps: 6 });
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await page.waitForTimeout(150);
      await page.mouse.up();
      await waitForStill(page);
      await page.mouse.move(to.x + 60, to.y + 60, { steps: 3 });
      await expect.poll(() => magnifiedCount(page)).toBeGreaterThan(0);
      await page.mouse.move(to.x, to.y, { steps: 3 });
      await expect.poll(() => magnifiedCount(page)).toBe(0);
    });

    test("a branch folds smoothly, and a second click turns it back half way", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
      await expect(hub).toBeVisible();
      // Holds a skill's transition half way (so a slow machine cannot run past it), then clicks
      // again and reads where the way back starts.
      const seen = await hub.evaluate(async (el) => {
        const fold = document.querySelector('[data-skill-id="delivery"]')!.parentElement!;
        const opacity = () => Number(getComputedStyle(fold).opacity);
        /** A click, and the moment React takes to render it. */
        const press = async () => {
          el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          await new Promise((resolve) => setTimeout(resolve));
        };
        const until = async (done: () => boolean) => {
          const end = performance.now() + 3000;
          while (!done() && performance.now() < end) await new Promise(requestAnimationFrame);
        };
        /** The running fade of the skill, if any. */
        const fade = () =>
          fold
            .getAnimations()
            .find((item) => item instanceof CSSTransition && item.transitionProperty === "opacity");
        await press();
        const out = fade()!;
        out.pause();
        const { delay = 0, duration } = out.effect!.getTiming();
        out.currentTime = delay + Number(duration) / 2;
        const half = opacity();
        await press();
        const back = fade()!;
        const from = Number((back.effect as KeyframeEffect).getKeyframes()[0].opacity);
        await until(() => opacity() === 1);
        return { half, from, total: delay + Number(duration), end: opacity() };
      });
      expect(seen.total).toBeLessThanOrEqual(400);
      expect(seen.half).toBeGreaterThan(0.1);
      expect(seen.half).toBeLessThan(0.9);
      // Back from where it was, not from either end.
      expect(seen.from).toBeCloseTo(seen.half, 2);
      expect(seen.end).toBe(1);
    });

    test("a drag that starts on a hub pans and never folds it", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
      const before = await viewBox(page);
      await mouseDrag(page, hub.getByTestId("node-disc"), -120, 60);
      await expect.poll(() => viewBox(page)).not.toBe(before);
      await waitForStill(page);
      await expect(hub).toHaveAttribute("aria-expanded", "true");
    });

    test("a branch chip in the start card expands the branch and centres its hub", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
      await hub.click();
      await expect(hub).toHaveAttribute("aria-expanded", "false");
      await skills(page)
        .getByRole("button", { name: /^Start,/ })
        .click();
      await card(page).getByRole("button", { name: "DevOps" }).click();
      await expect(card(page)).toHaveCount(0);
      await expect(hub).toBeFocused();
      await expect(hub).toHaveAttribute("aria-expanded", "true");
      await expect(skillNode(page, "Delivery")).toBeVisible();
      await waitForStill(page);
      const frame = (await page.getByTestId("skill-map-frame").boundingBox())!;
      const at = await nodeCentre(hub);
      expect(Math.abs(at.x - (frame.x + frame.width / 2))).toBeLessThan(4);
      expect(Math.abs(at.y - (frame.y + frame.height / 2))).toBeLessThan(4);
    });

    test("a ?skill= link into a collapsed branch expands it", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const hub = skills(page).getByRole("button", { name: /^Front end branch/ });
      await hub.click();
      await expect(hub).toHaveAttribute("aria-expanded", "false");
      // Client-side navigation keeps the About page, and what is collapsed on it, mounted.
      const header = page.getByRole("banner");
      await header.getByRole("link", { name: "Experience" }).click();
      await expect(page).toHaveURL(/\/experience/);
      await page.locator('a[href^="/about?skill=react#"]').first().click();
      await expect(page).toHaveURL(/skill=react/);
      await expect(card(page)).toHaveAccessibleName("React");
      await expect(hub).toHaveAttribute("aria-expanded", "true");
    });

    test("magnification follows the map under a still pointer, and stops over the card and toolbars", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page
        .getByTestId("skill-map-frame")
        .evaluate((frame) => frame.scrollIntoView({ block: "center" }));
      const at = await nodeCentre(skillNode(page, "API design"));
      await page.mouse.move(at.x + 10, at.y + 10, { steps: 3 });
      await expect.poll(() => magnifiedCount(page)).toBeGreaterThan(0);
      // Full view by keyboard: the map moves under the still pointer and the sizes follow.
      await page.getByRole("button", { name: "Full view" }).focus();
      await page.keyboard.press("Enter");
      await waitForStill(page);
      await expect.poll(() => magnifyMismatches(page, at.x + 10, at.y + 10)).toEqual([]);
      // A page scroll moves the map under the pointer too.
      await page.evaluate(() => window.scrollBy(0, 60));
      await expect.poll(() => magnifyMismatches(page, at.x + 10, at.y + 10)).toEqual([]);
      // Over a toolbar button: nothing is magnified.
      const zoomIn = (await page.getByRole("button", { name: "Zoom in" }).boundingBox())!;
      await page.mouse.move(zoomIn.x + zoomIn.width / 2, zoomIn.y + zoomIn.height / 2, {
        steps: 3,
      });
      await expect.poll(() => magnifiedCount(page)).toBe(0);
      // Over the open card: nothing is magnified either.
      await page
        .getByTestId("skill-map-frame")
        .evaluate((frame) => frame.scrollIntoView({ block: "center" }));
      await skillNode(page, "API design").click();
      await expect(card(page)).toHaveAccessibleName("API design");
      // Playwright may scroll the page while it clicks; bring the whole frame back on screen.
      await page
        .getByTestId("skill-map-frame")
        .evaluate((frame) => frame.scrollIntoView({ block: "center" }));
      await expectCardUnderNode(page, skillNode(page, "API design"));
      const box = (await card(page).boundingBox())!;
      await page.mouse.move(box.x + 12, box.y + 12, { steps: 3 });
      await page.mouse.move(box.x + 16, box.y + 40, { steps: 3 });
      await page.waitForTimeout(150);
      await expect.poll(() => magnifiedCount(page)).toBe(0);
    });

    test("drag pans the map and never selects the node it started on", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByRole("button", { name: "Zoom in" }).click();
      const before = await viewBox(page);
      // Delivery sits near the middle of the map, so it stays inside the frame after a zoom step
      // (an outer skill such as Git leaves the visible frame once zoomed in).
      await mouseDrag(page, skillNode(page, "Delivery"), -120, 80);
      await expect.poll(() => viewBox(page)).not.toBe(before);
      await expect(skills(page).locator('[data-selected="true"]')).toHaveCount(0);
      await expect(card(page)).toHaveCount(0);
      // A press without movement still opens the card.
      await waitForStill(page);
      await skillNode(page, "Delivery").click();
      await expect(skillNode(page, "Delivery")).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveAccessibleName("Delivery");
    });

    test("zoom buttons; Full view shows every node and Centre returns to the start", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const initial = await viewWidth(page);
      expect(await currentScale(page)).toBeCloseTo(DEFAULT_SCALE, 2);
      await page.getByRole("button", { name: "Zoom in" }).click();
      await expect.poll(() => viewWidth(page)).toBeLessThan(initial * 0.8);
      await page.getByRole("button", { name: "Full view" }).click();
      await expect.poll(() => nodesOutsideFrame(page)).toEqual([]);
      await waitForStill(page);
      const full = await viewWidth(page);
      // Full view zooms out past the default scale: the two buttons differ.
      expect(full).toBeGreaterThan(initial * 1.05);
      await page.getByRole("button", { name: "Zoom out" }).click();
      await expect.poll(() => viewWidth(page)).toBeGreaterThan(full);
      await page.getByRole("button", { name: "Centre" }).click();
      await expect.poll(() => viewWidth(page)).toBeCloseTo(initial, 0);
      await waitForStill(page);
      expect(await currentScale(page)).toBeCloseTo(DEFAULT_SCALE, 2);
      await expectStartCentred(page);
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
      // Tailwind CSS is far out on the Front end branch: arrowing to it pans it into view.
      await page.keyboard.press("ArrowDown");
      for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowDown");
      await expect(skillNode(page, "Tailwind CSS")).toBeFocused();
      // Arrowing never opens a card; Enter does, and Escape hands focus back.
      await expect(card(page)).toHaveCount(0);
      await expect.poll(() => inFrame(page, skillNode(page, "Tailwind CSS"))).toBe(true);
      await page.keyboard.press("Enter");
      await expect(card(page)).toHaveAccessibleName("Tailwind CSS");
      await expect(card(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      await expect(skillNode(page, "Tailwind CSS")).toBeFocused();
      await waitForStill(page);
      await page.keyboard.press("-");
      await page.keyboard.press("0");
      await expect.poll(() => viewWidth(page)).toBeCloseTo(initial, 0);
    });

    test("the World tree starts at the top; a card never hides the children to the right", async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.setItem("mochkai:skill-map-layout:v1", "tree"));
      await page.goto("/about");
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await waitForLiveView(page);
      await expectTreeStartAtTop(page);
      // Centre (after a pan) comes back to the same place.
      await mouseDrag(page, page.getByTestId("skill-map-surface"), -150, 90);
      await page.getByRole("button", { name: "Centre" }).click();
      await waitForStill(page);
      await expectTreeStartAtTop(page);
      // The start node is the highest node; every other node is below it.
      const centres = await skills(page)
        .locator("[data-node-id]")
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const ring = node
              .querySelector('[data-testid="node-focus-ring"]')!
              .getBoundingClientRect();
            return { id: node.getAttribute("data-node-id"), y: ring.y + ring.height / 2 };
          }),
        );
      const start = centres.find((node) => node.id === "@start")!;
      for (const node of centres) {
        if (node.id !== "@start") expect(node.y, node.id ?? "").toBeGreaterThan(start.y + 100);
      }
      // A card hangs to the left of its node, so the children to the right stay clear of it,
      // names included. (DevOps is next to the start node; the outer branches are a pan away.)
      for (const { node, children } of [
        { node: skillNode(page, "Cloud infrastructure"), children: ["AWS", "Netlify"] },
        { node: skillNode(page, "AWS"), children: ["Terraform & IaC", "CloudWatch monitoring"] },
      ]) {
        await node.click();
        await expect(card(page)).toBeVisible();
        await waitForStill(page);
        const g = await cardGeometry(page, node);
        // The node is centred, on the card's top edge, above the card, which is all in frame.
        expect(Math.abs(g.nodeX - (g.frame.x + g.frame.width / 2))).toBeLessThan(4);
        expect(Math.abs(g.cardTop - g.nodeY)).toBeLessThan(3);
        expect(g.cardLeft).toBeGreaterThanOrEqual(g.frame.x);
        expect(g.cardBottom).toBeLessThanOrEqual(g.frame.y + g.frame.height);
        expect(g.cardRight).toBeGreaterThan(g.nodeX);
        expect(await emblemOnTop(page, node)).toBe(true);
        for (const name of children) {
          const disc = (await skillNode(page, name).getByTestId("node-focus-ring").boundingBox())!;
          const label = (await page
            .getByTestId("skill-name")
            .filter({ hasText: new RegExp(`^${escapeRegExp(name)}$`) })
            .boundingBox())!;
          for (const box of [disc, label]) {
            expect(box.x, name).toBeGreaterThanOrEqual(g.cardRight);
            expect(box.x + box.width, name).toBeLessThanOrEqual(g.frame.x + g.frame.width);
            expect(box.y, name).toBeGreaterThanOrEqual(g.frame.y);
            expect(box.y + box.height, name).toBeLessThanOrEqual(g.frame.y + g.frame.height);
          }
        }
        // The X button is clear of the node on the card's corner, and closes the card.
        await card(page).getByRole("button", { name: "Close" }).click();
        await expect(card(page)).toHaveCount(0);
        await expect(node).toBeFocused();
      }
      // The arrows follow the picture: down to a hub and its trunk, right to a child, and back.
      const startNode = skills(page).getByRole("button", { name: /^Start,/ });
      await startNode.focus();
      for (const [key, name] of [
        ["ArrowDown", /^Front end branch/],
        ["ArrowDown", /^Web fundamentals,/],
        ["ArrowRight", /^HTML & CSS,/],
        ["ArrowLeft", /^Web fundamentals,/],
        ["ArrowUp", /^Front end branch/],
        ["ArrowRight", /^Back end branch/],
        ["ArrowUp", /^Start,/],
      ] as const) {
        await page.keyboard.press(key);
        const focused = skills(page).getByRole("button", { name });
        await expect(focused).toBeFocused();
        await waitForStill(page);
        expect(await inFrame(page, focused)).toBe(true);
      }
    });

    test("the layout button shows the layout it switches to; the choice is remembered", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const toggle = page.getByTestId("skill-map-layout-toggle");
      // One 44 px icon button that offers (and pictures) the other layout.
      await expect(skills(page).getByRole("group", { name: "Map layout" })).toHaveCount(0);
      await expect(toggle).toHaveAccessibleName("Switch to world tree layout");
      await expect(toggle).toHaveAttribute("title", "Switch to world tree layout");
      await expect(toggle.locator("svg")).toHaveAttribute("data-icon", "tree");
      const box = (await toggle.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      await toggle.click();
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await expect(toggle).toHaveAccessibleName("Switch to constellation layout");
      await expect(toggle).toHaveAttribute("title", "Switch to constellation layout");
      await expect(toggle.locator("svg")).toHaveAttribute("data-icon", "constellation");
      await page.reload();
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await expect(toggle).toHaveAccessibleName("Switch to constellation layout");
      await waitForLiveView(page);
      for (const { name, px } of await labelSizes(page)) {
        expect(px, name ?? "").toBeGreaterThanOrEqual(9.9);
      }
      await toggle.click();
      await expect(map(page)).toHaveAttribute("data-layout", "constellation");
      await page.reload();
      await expect(map(page)).toHaveAttribute("data-layout", "constellation");
    });
  });

  test.describe("phone", () => {
    test.use({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true });

    test("opens zoomed out on the hubs and first ring, centred on the start node", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      // Poll until the view settles instead of reading it once: under parallel load the first
      // frames after hydration can still be applying the start view.
      await expectPhoneStartView(page);
      const startOffset = () =>
        page.evaluate(() => {
          const frame = document
            .querySelector('[data-testid="skill-map-frame"]')!
            .getBoundingClientRect();
          const start = document
            .querySelector('[data-testid="skill-map"] [role="button"][aria-label^="Start,"]')!
            .getBoundingClientRect();
          return Math.abs(start.x + start.width / 2 - (frame.x + frame.width / 2));
        });
      await expect.poll(startOffset).toBeLessThan(4);
      // Opening a skill brings the map to the default scale, where every name is readable.
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      await skillNode(page, "Databases").tap();
      await expect(card(page)).toHaveAccessibleName("Databases");
      await expect.poll(() => currentScale(page)).toBeCloseTo(DEFAULT_SCALE, 2);
      for (const { name, px } of await labelSizes(page)) {
        expect(px, name ?? "").toBeGreaterThanOrEqual(9.9);
      }
      await page.keyboard.press("Escape");
      await expect(card(page)).toHaveCount(0);
      // Every skill name is rendered (one round trip for all of them, not one per name).
      const hiddenNames = await page.getByTestId("skill-name").evaluateAll((names) =>
        names
          .filter((name) => {
            const box = name.getBoundingClientRect();
            const style = getComputedStyle(name);
            return box.width === 0 || style.visibility === "hidden" || style.display === "none";
          })
          .map((name) => name.textContent),
      );
      expect(hiddenNames).toEqual([]);
      // The controls float in the map's faded top and bottom edges, as 44 px targets.
      const { frame, controls } = await page.evaluate(() => {
        const frameBox = document
          .querySelector('[data-testid="skill-map-frame"]')!
          .getBoundingClientRect()
          .toJSON() as DOMRect;
        const group = document.querySelector('[role="group"][aria-label="Map view"]')!;
        return {
          frame: frameBox,
          controls: [...group.querySelectorAll("button")].map((button) => ({
            name: button.getAttribute("aria-label") ?? button.textContent ?? "",
            title: button.getAttribute("title"),
            box: button.getBoundingClientRect().toJSON() as DOMRect,
          })),
        };
      });
      expect(controls.length).toBeGreaterThan(0);
      for (const { name, title, box } of controls) {
        expect(
          box.y >= frame.y + frame.height - 64 && box.y + box.height <= frame.y + frame.height,
          name,
        ).toBe(true);
        expect(box.x + box.width).toBeLessThanOrEqual(375);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
        // Square icon buttons, each with a tooltip.
        expect(Math.abs(box.width - box.height)).toBeLessThan(1);
        expect(title).toBeTruthy();
      }
      // The frame is about 70 % of the viewport tall and spans its full width.
      expect(frame.height).toBeGreaterThan(500);
      expect(frame.height).toBeLessThanOrEqual(0.7 * 800 + 1);
      expect(frame.x).toBeLessThanOrEqual(1);
      expect(frame.width).toBeGreaterThanOrEqual(374);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    });

    test("a one-finger drag pans without opening; a tap opens the card", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const frame = page.getByTestId("skill-map-frame");
      await frame.scrollIntoViewIfNeeded();
      const before = await viewBox(page);
      const node = (await skillNode(page, "API design").boundingBox())!;
      await touchDrag(page, node.x + node.width / 2, node.y + node.height / 2, -60, 90);
      await expect.poll(() => viewBox(page)).not.toBe(before);
      await expect(skills(page).locator('[data-selected="true"]')).toHaveCount(0);
      await waitForStill(page);
      await skillNode(page, "API design").tap();
      await expect(skillNode(page, "API design")).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveAccessibleName("API design");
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
      const hub = skills(page).getByRole("button", { name: /^Front end branch/ });
      const node = (await hub.boundingBox())!;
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
      // A skill with a short card (one Unlocks chip), so map nodes stay clear of it on a phone.
      await skillNode(page, "React").tap();
      await expect(card(page)).toHaveAccessibleName("React");
      await expectCardUnderNode(page, skillNode(page, "React"));
      const { cardWidth } = await cardGeometry(page, skillNode(page, "React"));
      expect(cardWidth).toBeLessThanOrEqual(0.9 * 375 + 1);
      // Tapping another node on the map (above the card) swaps it, centred again.
      await waitForStill(page);
      const other = await nodeClearOfCard(page);
      await other.tap();
      await expect(other).toHaveAttribute("data-selected", "true");
      await expect(card(page)).toHaveCount(1);
      await expect(skillNode(page, "React")).toHaveAttribute("data-selected", "false");
      await expectCardUnderNode(page, other);
      // A tap outside the card (on the page above the map) closes it.
      await page.getByRole("heading", { level: 2, name: "Skills" }).tap();
      await expect(card(page)).toHaveCount(0);
      expect(await pageOverflow(page)).toBeLessThanOrEqual(0);
    });

    for (const layout of ["constellation", "tree"] as const) {
      test(`Collapse all works by touch and covers nothing of the ${layout}'s start view`, async ({
        page,
      }) => {
        await page.addInitScript(
          (value) => localStorage.setItem("mochkai:skill-map-layout:v1", value),
          layout,
        );
        await page.goto("/about");
        await waitForLiveView(page);
        await expectFoldAllClear(page);
        const before = await viewBox(page);
        const button = page.getByTestId("skill-map-fold-all");
        const visibleSkills = skills(page).getByTestId("skill-node").filter({ visible: true });
        await button.tap();
        await expect(button).toHaveAccessibleName("Expand all");
        await expect(visibleSkills).toHaveCount(0);
        expect(await viewBox(page)).toBe(before);
        await button.tap();
        await expect(button).toHaveAccessibleName("Collapse all");
        await expect(visibleSkills).not.toHaveCount(0);
      });
    }

    test("a tap on a hub folds and unfolds its branch; a drag or pinch on it does not", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
      const before = await viewBox(page);
      await hub.tap();
      await expect(hub).toHaveAttribute("aria-expanded", "false");
      await expect(skillNode(page, "Delivery")).toHaveCount(0);
      expect(await viewBox(page)).toBe(before);
      await hub.tap();
      await expect(hub).toHaveAttribute("aria-expanded", "true");
      await expect(skillNode(page, "Delivery")).toBeVisible();
      const at = await nodeCentre(hub);
      await touchDrag(page, at.x, at.y, -60, 40);
      await expect.poll(() => viewBox(page)).not.toBe(before);
      await expect(hub).toHaveAttribute("aria-expanded", "true");
      const { scale } = await viewState(page);
      const now = await nodeCentre(hub);
      await touchPinch(page, now.x, now.y, 40, 120);
      expect(await currentScale(page)).toBeGreaterThan(scale * 1.5);
      await expect(hub).toHaveAttribute("aria-expanded", "true");
    });

    test("a World tree card fits the narrow frame, centred under its node", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("mochkai:skill-map-layout:v1", "tree"));
      await page.goto("/about");
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await waitForLiveView(page);
      const start = skills(page).getByRole("button", { name: /^Start,/ });
      await start.tap();
      await expectCardUnderNode(page, start);
    });

    test("Full view fits every node of the World tree too", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("mochkai:skill-map-layout:v1", "tree"));
      await page.goto("/about");
      await expect(map(page)).toHaveAttribute("data-layout", "tree");
      await waitForLiveView(page);
      await page.getByRole("button", { name: "Full view" }).click();
      await expect.poll(() => nodesOutsideFrame(page)).toEqual([]);
    });

    test("Full view fits every node in the frame; Centre returns to the start view", async ({
      page,
    }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      expect((await nodesOutsideFrame(page)).length).toBeGreaterThan(0);
      await page.getByRole("button", { name: "Full view" }).click();
      await expect.poll(() => nodesOutsideFrame(page)).toEqual([]);
      await waitForStill(page);
      const full = await currentScale(page);
      expect(full).toBeLessThan(DEFAULT_SCALE * 0.6);
      await page.getByRole("button", { name: "Centre" }).click();
      await expect.poll(() => currentScale(page)).toBeGreaterThan(full * 1.2);
      await expectPhoneStartView(page);
    });

    test("a pinch or a one-finger drag closes an open card and acts in the same gesture", async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      await skillNode(page, "API design").tap();
      await expect(card(page)).toHaveAccessibleName("API design");
      let g = await cardGeometry(page, skillNode(page, "API design"));
      // Pinch on the map above the card: half way between the frame's top and the open node,
      // which a tall card pushes up towards the toolbar band (the toolbar buttons are at its
      // left, clear of the middle).
      await touchPinch(page, g.frame.x + g.frame.width / 2, (g.frame.y + g.discTop) / 2, 60, 200);
      await expect(card(page)).toHaveCount(0);
      expect(await currentScale(page)).toBeGreaterThan(DEFAULT_SCALE * 1.5);
      // A one-finger drag closes it too and pans with the finger.
      await page.getByRole("button", { name: "Centre" }).tap();
      await skillNode(page, "API design").tap();
      await expect(card(page)).toHaveAccessibleName("API design");
      g = await cardGeometry(page, skillNode(page, "API design"));
      const before = await viewState(page);
      await touchDrag(page, g.frame.x + 30, g.frame.y + 110, 120, 0);
      await expect(card(page)).toHaveCount(0);
      const moved = ((await viewState(page)).x - before.x) * -before.scale;
      expect(moved).toBeGreaterThan(120 * 0.85);
      expect(moved).toBeLessThan(120 * 1.15);
    });
  });

  test.describe("reduced motion", () => {
    test.use({ viewport: { width: 1280, height: 900 } });
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
    });

    test("nodes never magnify near the mouse", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      await page.getByTestId("skill-map-frame").scrollIntoViewIfNeeded();
      const node = skillNode(page, "API design");
      const rest = await drawnWidth(node);
      const at = await nodeCentre(node);
      await page.mouse.move(at.x + 5, at.y + 5, { steps: 4 });
      await page.waitForTimeout(300);
      expect(await drawnWidth(node)).toBeCloseTo(rest, 1);
      expect(
        await node.locator("[data-magnify]").evaluate((el) => (el as SVGElement).style.scale),
      ).toBe("");
    });

    test("a branch folds and unfolds at once", async ({ page }) => {
      await page.goto("/about");
      await waitForLiveView(page);
      const hub = skills(page).getByRole("button", { name: /^DevOps branch/ });
      await expect(hub).toBeVisible();
      for (const expected of ["hidden", "visible"]) {
        // Read in the next frame after the press: no transition, no delay.
        const states = await hub.evaluate(async (el) => {
          el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
          return [...document.querySelectorAll('[data-branch-id="devops"] .skill-fold')].map(
            (fold) => getComputedStyle(fold).visibility,
          );
        });
        expect(states).toHaveLength(24);
        expect(new Set(states)).toEqual(new Set([expected]));
      }
      // Every branch at once, too.
      for (const expected of ["hidden", "visible"]) {
        const states = await page.getByTestId("skill-map-fold-all").evaluate(async (el) => {
          (el as HTMLElement).click();
          await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
          return [...document.querySelectorAll("[data-testid='skill-branch'] .skill-fold")].map(
            (fold) => getComputedStyle(fold).visibility,
          );
        });
        expect(states.length).toBeGreaterThan(50);
        expect(new Set(states)).toEqual(new Set([expected]));
      }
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

      // Opening a card centres its node at the default scale at once (no animation frames).
      await skillNode(page, "Delivery").click();
      await expect(card(page)).toBeVisible();
      expect(await currentScale(page)).toBeCloseTo(DEFAULT_SCALE, 2);
      const opened = await cardGeometry(page, skillNode(page, "Delivery"));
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
    // A skill on the first ring, inside the frame at its default view.
    await skillNode(page, "Front end frameworks").hover();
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
