import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAYOUT_STORAGE_KEY, layoutStore } from "@/lib/skill-map-layout";
import { buildSkillMap, type SkillTreeBranchInput } from "@/lib/skill-tree";
import { isEscapeClaimed } from "@/lib/toast-focus";
import { makeProject } from "../../tests/fixtures";
import { SkillTree } from "./SkillTree";

const tree: SkillTreeBranchInput[] = [
  {
    id: "frontend",
    name: "Front end",
    skills: [
      { id: "typescript", name: "TypeScript", rank: "mastered" },
      { id: "react", name: "React", rank: "mastered", requires: ["typescript"] },
      { id: "tailwind-css", name: "Tailwind CSS", rank: "proficient" },
    ],
  },
  {
    id: "ai-dev",
    name: "AI dev",
    skills: [
      { id: "llm-apis", name: "LLM APIs", rank: "proficient" },
      { id: "langgraph", name: "LangGraph", rank: "learning", requires: ["llm-apis"] },
    ],
  },
];

const data = buildSkillMap(tree, [
  makeProject({ tech: ["React", "Tailwind CSS"] }),
  makeProject({ tech: ["React"] }),
]);

/** The component under test with fixed start-node text. */
function Map() {
  return <SkillTree data={data} startTitle="Ada" startSubtitle="Full-stack" />;
}

/** The node button for a skill name. */
function node(name: string) {
  return screen.getByRole("button", { name: new RegExp(`^${name},`) });
}

/** The map's SVG. */
function svg() {
  return screen.getByTestId("skill-map");
}

/** Width of the current viewBox (smaller means zoomed in). */
function viewWidth() {
  return Number(svg().getAttribute("viewBox")?.split(" ")[2]);
}

/**
 * Stubs `matchMedia` (reduced motion on or off) and a `ResizeObserver` that reports a
 * phone-sized frame, so the viewport goes live as it does in a browser.
 */
function mockBrowser({ reducedMotion = true, width = 340, height = 560 } = {}) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: reducedMotion && query.includes("reduce"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      private readonly callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe() {
        this.callback(
          [{ contentRect: { width, height } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      disconnect() {}
      unobserve() {}
    },
  );
}

beforeEach(() => {
  // jsdom has no pointer capture.
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => layoutStore.set("constellation"));
  localStorage.clear();
});

describe("SkillTree", () => {
  describe("server render", () => {
    it("renders the whole Constellation map with a viewBox that fits it", () => {
      const html = renderToString(<Map />);
      const container = document.createElement("div");
      container.innerHTML = html;
      const map = container.querySelector('[data-testid="skill-map"]');
      expect(map).toHaveAttribute("data-layout", "constellation");
      const { x, y, width, height } = data.layouts.constellation.bounds;
      expect(map).toHaveAttribute("viewBox", `${x} ${y} ${width} ${height}`);
      expect(container.querySelectorAll('[data-testid="skill-start"]')).toHaveLength(1);
      expect(container.querySelectorAll('[data-testid="skill-hub"]')).toHaveLength(2);
      expect(container.querySelectorAll('[data-testid="skill-node"]')).toHaveLength(5);
      // Two spokes, one link per skill on a hub (3) and one per requires (2).
      expect(container.querySelectorAll('[data-testid="skill-edge"]')).toHaveLength(7);
      expect(container.querySelectorAll('[data-testid="skill-name"]')).toHaveLength(5);
      expect(container.querySelector('[data-testid="skill-map-logo"]')).not.toBeNull();
    });

    it("hydrates a stored World tree without a mismatch, then shows it", async () => {
      mockBrowser();
      const html = renderToString(<Map />);
      expect(html).toContain('data-layout="constellation"');
      act(() => layoutStore.set("tree"));
      const container = document.createElement("div");
      container.innerHTML = html;
      document.body.append(container);
      const onRecoverableError = vi.fn();
      await act(async () => {
        hydrateRoot(container, <Map />, { onRecoverableError });
      });
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(container.querySelector('[data-testid="skill-map"]')).toHaveAttribute(
        "data-layout",
        "tree",
      );
      container.remove();
    });
  });

  it("names every node: skills with rank and prerequisites, hubs and the start node", () => {
    render(<Map />);
    expect(node("React")).toHaveAccessibleName("React, Mastered, requires TypeScript");
    expect(node("LangGraph")).toHaveAccessibleName("LangGraph, Learning, requires LLM APIs");
    expect(screen.getByRole("button", { name: "Front end branch, 3 skills" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Start, 2 branches" })).toBeVisible();
    expect(screen.getByRole("group", { name: "AI dev branch" })).toBeVisible();
    // Every name is always drawn on the map, and the rank ring lights by rank.
    expect(screen.getAllByTestId("skill-name").map((label) => label.textContent)).toEqual([
      "TypeScript",
      "React",
      "Tailwind CSS",
      "LLM APIs",
      "LangGraph",
    ]);
    const lit = (name: string) =>
      within(node(name))
        .getAllByTestId("rank-segment")
        .filter((segment) => segment.dataset.lit === "true").length;
    expect([lit("React"), lit("Tailwind CSS"), lit("LangGraph")]).toEqual([3, 2, 1]);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  describe("layout toggle", () => {
    it("switches layouts and remembers the choice", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const group = screen.getByRole("group", { name: "Map layout" });
      const constellation = within(group).getByRole("button", { name: "Constellation" });
      const worldTree = within(group).getByRole("button", { name: "World tree" });
      expect(constellation).toHaveAttribute("aria-pressed", "true");
      expect(worldTree).toHaveAttribute("aria-pressed", "false");
      await user.click(worldTree);
      expect(worldTree).toHaveAttribute("aria-pressed", "true");
      expect(svg()).toHaveAttribute("data-layout", "tree");
      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe("tree");
      await user.click(constellation);
      expect(svg()).toHaveAttribute("data-layout", "constellation");
      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe("constellation");
    });

    it("closes an open card when the layout is switched (a click outside the card)", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("React"));
      expect(screen.getByRole("dialog", { name: "React" })).toBeVisible();
      await user.click(screen.getByRole("button", { name: "World tree" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("React")).toHaveAttribute("data-selected", "false");
    });
  });

  describe("the skill card", () => {
    /** The open card. */
    function card() {
      return screen.getByRole("dialog");
    }

    it("opens only on a click: rank, what it builds on, unlocks and quests", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      expect(screen.queryByRole("dialog")).toBeNull();
      // Hover previews the path but never opens a card.
      fireEvent.pointerEnter(node("TypeScript"), { pointerType: "mouse" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("TypeScript")).toHaveAttribute("aria-haspopup", "dialog");
      expect(node("TypeScript")).toHaveAttribute("aria-expanded", "false");

      await user.click(node("TypeScript"));
      const details = screen.getByRole("dialog", { name: "TypeScript" });
      expect(node("TypeScript")).toHaveAttribute("data-selected", "true");
      expect(node("TypeScript")).toHaveAttribute("aria-expanded", "true");
      expect(node("TypeScript")).toHaveAttribute("aria-controls", details.id);
      expect(details).toHaveFocus();
      expect(details).not.toHaveAttribute("aria-modal");
      expect(details).toHaveTextContent("Mastered");
      expect(details).toHaveTextContent("First skill in the Front end branch");
      const unlocks = within(details).getByRole("list", { name: "Unlocked by TypeScript" });
      expect(within(unlocks).getByRole("button", { name: "React" })).toBeVisible();
      expect(details).toHaveTextContent("No quests yet");
      expect(within(details).queryByRole("link")).toBeNull();
      expect(screen.queryByTestId("skill-details-status")).toBeNull();
      expect(document.querySelector("[aria-live]")).toBeNull();

      // Another skill swaps the card.
      await user.click(node("React"));
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      expect(card()).toHaveAccessibleName("React");
      expect(card()).toHaveTextContent("Builds on TypeScript");
      expect(node("TypeScript")).toHaveAttribute("data-selected", "false");
      const link = within(card()).getByRole("link", { name: "Used in 2 quests (React)" });
      expect(link).toHaveAttribute("href", "/projects?tech=React");
    });

    it("opens with Enter or Space; Escape closes it and focus returns to the node", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      node("React").focus();
      await user.keyboard("{Enter}");
      expect(card()).toHaveFocus();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("React")).toHaveFocus();
      await user.keyboard(" ");
      expect(card()).toHaveAccessibleName("React");
      // Escape from a node (focus outside the card) closes it too.
      node("React").focus();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("stays open while the zoom and view buttons are pressed", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("React"));
      const before = viewWidth();
      await user.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(viewWidth()).toBeLessThan(before);
      expect(card()).toHaveAccessibleName("React");
      for (const name of ["Zoom out", "Full view", "Centre"]) {
        await user.click(screen.getByRole("button", { name }));
        expect(card()).toHaveAccessibleName("React");
      }
    });

    it("leaves Escape and clicks to an open modal dialog such as the command palette", async () => {
      mockBrowser();
      const user = userEvent.setup();
      const palette = document.createElement("dialog");
      palette.innerHTML = "<button>Inside the palette</button>";
      document.body.append(palette);
      // jsdom has no `:modal`: report the palette as the open modal dialog.
      const querySelector = document.querySelector.bind(document);
      const spy = vi
        .spyOn(document, "querySelector")
        .mockImplementation((selector: string) =>
          selector === "dialog:modal" ? palette : querySelector(selector),
        );
      render(<Map />);
      await user.click(node("React"));
      await user.keyboard("{Escape}");
      expect(card()).toHaveAccessibleName("React");
      fireEvent.click(palette.querySelector("button")!);
      expect(card()).toHaveAccessibleName("React");
      // Once the palette has closed, Escape is the card's again.
      spy.mockRestore();
      palette.remove();
      card().focus();
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("React")).toHaveFocus();
    });

    it("claims Escape, so a toast listening on the document stays open", async () => {
      mockBrowser();
      const user = userEvent.setup();
      // A toast's listener, registered first, as `CollectibleToast` and `EasterEggs` do.
      const dismissToast = vi.fn();
      const toastListener = (event: KeyboardEvent) => {
        if (event.key === "Escape" && !isEscapeClaimed(event)) dismissToast();
      };
      document.addEventListener("keydown", toastListener);
      render(<Map />);
      await user.click(node("React"));
      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(dismissToast).not.toHaveBeenCalled();
      // With no card open, Escape reaches the toast.
      await user.keyboard("{Escape}");
      expect(dismissToast).toHaveBeenCalledTimes(1);
      document.removeEventListener("keydown", toastListener);
    });

    it("closes with the X button and returns focus to the node", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("LangGraph"));
      await user.click(within(card()).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("LangGraph")).toHaveFocus();
      expect(node("LangGraph")).toHaveAttribute("tabindex", "0");
    });

    it("closes on a click or tap outside the card, but not on one inside it", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(
        <>
          <Map />
          <p>Outside</p>
        </>,
      );
      await user.click(node("React"));
      await user.click(within(card()).getByText("Builds on", { exact: false }));
      expect(card()).toBeVisible();
      await user.click(screen.getByText("Outside"));
      expect(screen.queryByRole("dialog")).toBeNull();
      // Focus had been in the card and went nowhere useful: it returns to the node.
      expect(node("React")).toHaveFocus();
      // An empty spot on the map is outside the card too.
      await user.click(node("React"));
      fireEvent.click(screen.getByTestId("skill-map-surface"));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("stays open when a map drag ends (that click is not an outside click)", () => {
      mockBrowser();
      render(<Map />);
      fireEvent.click(node("React"));
      const surface = screen.getByTestId("skill-map-surface");
      const before = card().style.left;
      const press = { pointerId: 5, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      fireEvent.pointerDown(surface, press);
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 160, clientY: 100 });
      fireEvent.pointerUp(surface, { ...press, clientX: 160, clientY: 100 });
      fireEvent.click(surface);
      expect(card()).toHaveAccessibleName("React");
      // The card follows its node: 60 px of drag moves both 60 px.
      expect(parseFloat(card().style.left) - parseFloat(before)).toBeCloseTo(60, 0);
    });

    it("centres the node, even one at the map's edge, and eases back in on close", () => {
      mockBrowser({ width: 340, height: 560 });
      render(<Map />);
      const { bounds, positions } = data.layouts.constellation;
      /** The view's centre, in map units. */
      const centre = () => {
        const [x, y, width, height] = (svg().getAttribute("viewBox") ?? "").split(" ").map(Number);
        return { x: x + width / 2, y: y + height / 2, width, height };
      };
      // LangGraph is the outermost AI dev skill; the plain clamp could not centre it.
      for (const [id, name] of [
        ["langgraph", "LangGraph"],
        ["tailwind-css", "Tailwind CSS"],
      ]) {
        fireEvent.click(node(name));
        // jsdom has no layout, so the card is 0 px tall and the node sits mid-frame.
        expect(centre().x).toBeCloseTo(positions[id].x, 1);
        expect(centre().y).toBeCloseTo(positions[id].y, 1);
        expect(card().style.left).toBe("170px");
        expect(card().style.top).toBe("280px");
      }
      fireEvent.click(within(card()).getByRole("button", { name: "Close" }));
      // Reduced motion: back inside the map's box at once (centred on an axis it cannot fill).
      const view = centre();
      for (const [middle, span, start, length] of [
        [view.x, view.width, bounds.x, bounds.width],
        [view.y, view.height, bounds.y, bounds.height],
      ]) {
        if (span >= length) expect(middle).toBeCloseTo(start + length / 2, 1);
        else {
          expect(middle - span / 2).toBeGreaterThanOrEqual(start - 0.01);
          expect(middle + span / 2).toBeLessThanOrEqual(start + length + 0.01);
        }
      }
    });

    it("keeps the loose clamp for a drag during the ease back in, then eases in", () => {
      mockBrowser({ reducedMotion: false });
      // Animation frames run only when flushed, so the ease can be caught half way.
      let frames: FrameRequestCallback[] = [];
      vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      });
      vi.stubGlobal("cancelAnimationFrame", () => {
        frames = [];
      });
      /** Runs every queued frame as if the animation had finished. */
      const flush = () => {
        for (let i = 0; i < 5 && frames.length > 0; i++) {
          const queued = frames;
          frames = [];
          act(() => queued.forEach((callback) => callback(performance.now() + 10_000)));
        }
      };
      render(<Map />);
      const { bounds } = data.layouts.constellation;
      /** The left edge of the view, in map units. */
      const left = () => Number(svg().getAttribute("viewBox")?.split(" ")[0]);
      fireEvent.click(node("LangGraph"));
      flush();
      // LangGraph is centred: the view reaches past the map's edge.
      const open = left();
      fireEvent.click(within(card()).getByRole("button", { name: "Close" }));
      // The ease back in has started but not run: a drag now must not snap inside the box.
      const surface = screen.getByTestId("skill-map-surface");
      const press = { pointerId: 9, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      fireEvent.pointerDown(surface, press);
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 110, clientY: 100 });
      const scale = 340 / viewWidth();
      expect((open - left()) * scale).toBeCloseTo(10, 0);
      fireEvent.pointerUp(surface, { ...press, clientX: 110, clientY: 100 });
      flush();
      // Released: it eases the rest of the way inside the box.
      expect(left()).not.toBeCloseTo(open - 10 / scale, 0);
      if (viewWidth() < bounds.width) expect(left()).toBeGreaterThanOrEqual(bounds.x - 0.01);
    });

    it("opens the skill an Unlocks chip names, with focus in its card", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("LLM APIs"));
      await user.click(within(card()).getByRole("button", { name: "LangGraph" }));
      expect(node("LangGraph")).toHaveAttribute("data-selected", "true");
      expect(card()).toHaveAccessibleName("LangGraph");
      expect(card()).toHaveFocus();
      expect(card()).toHaveTextContent("Builds on LLM APIs");
      // Closing returns focus to the skill the card is for now.
      await user.keyboard("{Escape}");
      expect(node("LangGraph")).toHaveFocus();
    });

    it("lists a hub's skills and the start node's branches", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(screen.getByRole("button", { name: "Front end branch, 3 skills" }));
      expect(card()).toHaveAccessibleName("Front end");
      expect(card()).toHaveTextContent("3 skills in this branch.");
      expect(
        within(within(card()).getByRole("list", { name: "Front end skills" }))
          .getAllByRole("button")
          .map((chip) => chip.textContent),
      ).toEqual(["TypeScript", "React", "Tailwind CSS"]);

      await user.click(screen.getByRole("button", { name: "Start, 2 branches" }));
      expect(card()).toHaveAccessibleName("Ada");
      expect(card()).toHaveTextContent("Full-stack. Every branch starts here.");
      const branches = within(card()).getByRole("list", { name: "Branches" });
      await user.click(within(branches).getByRole("button", { name: "AI dev" }));
      expect(screen.getByRole("button", { name: "AI dev branch, 2 skills" })).toHaveAttribute(
        "data-selected",
        "true",
      );
      expect(card()).toHaveAccessibleName("AI dev");
    });
  });

  describe("path highlighting", () => {
    it("previews the path back to the start node on mouse hover only", () => {
      render(<Map />);
      fireEvent.pointerEnter(node("React"), { pointerType: "mouse" });
      expect(node("React")).toHaveAttribute("data-on-path", "true");
      expect(node("TypeScript")).toHaveAttribute("data-on-path", "true");
      expect(node("Tailwind CSS")).toHaveAttribute("data-on-path", "false");
      expect(screen.getByRole("button", { name: /^Front end branch/ })).toHaveAttribute(
        "data-on-path",
        "true",
      );
      expect(screen.getByRole("button", { name: /^Start/ })).toHaveAttribute(
        "data-on-path",
        "true",
      );
      const lit = screen
        .getAllByTestId("skill-edge")
        .filter((edge) => edge.dataset.lit === "true")
        .map((edge) => `${edge.dataset.from}>${edge.dataset.to}`);
      expect(lit).toEqual(["@start>@hub-frontend", "@hub-frontend>typescript", "typescript>react"]);
      // The flowing dash and the power-up only run when motion is allowed.
      for (const flow of screen.getAllByTestId("skill-flow")) {
        expect(flow.getAttribute("class")).toContain("motion-safe:animate-skill-flow");
      }
      expect(screen.getByTestId("skill-path").getAttribute("class")).toBe(
        "motion-safe:animate-path-charge",
      );

      fireEvent.pointerLeave(node("React"), { pointerType: "mouse" });
      expect(node("React")).toHaveAttribute("data-on-path", "false");
      expect(screen.queryByTestId("skill-path")).toBeNull();

      // A touch "hover" does nothing: the tap that follows selects instead.
      fireEvent.pointerEnter(node("React"), { pointerType: "touch" });
      expect(node("React")).toHaveAttribute("data-on-path", "false");
    });
  });

  describe("keyboard", () => {
    it("is one Tab stop with arrow-key roving focus that lights the path without opening", async () => {
      const user = userEvent.setup();
      render(<Map />);
      const start = screen.getByRole("button", { name: /^Start/ });
      expect(start).toHaveAttribute("tabindex", "0");
      expect(node("React")).toHaveAttribute("tabindex", "-1");
      // Past the two layout buttons, the two zoom buttons and the two view buttons, Tab lands
      // on the start node.
      for (let i = 0; i < 7; i++) await user.tab();
      expect(start).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(screen.getByRole("button", { name: /^Front end branch/ })).toHaveFocus();
      await user.keyboard("{ArrowRight}{ArrowRight}");
      expect(node("React")).toHaveFocus();
      expect(node("React")).toHaveAttribute("data-on-path", "true");
      expect(node("React")).toHaveAttribute("data-selected", "false");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("React")).toHaveAttribute("tabindex", "0");
      await user.keyboard("{End}");
      expect(node("LangGraph")).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(start).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(node("LangGraph")).toHaveFocus();
    });

    it("zooms with + and −, and 0 returns to the start view, while the map has focus", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const initial = viewWidth();
      node("React").focus();
      await user.keyboard("+");
      expect(viewWidth()).toBeLessThan(initial);
      await user.keyboard("-");
      await user.keyboard("-");
      expect(viewWidth()).toBeGreaterThan(initial);
      await user.keyboard("0");
      expect(viewWidth()).toBeCloseTo(initial, 1);
    });
  });

  describe("pan and zoom", () => {
    it("opens zoomed to a readable scale on a phone-sized frame", () => {
      mockBrowser();
      render(<Map />);
      const { width } = data.layouts.constellation.bounds;
      expect(viewWidth()).toBeLessThan(width);
      // 340 px wide frame at 10.5 / 13 px per unit.
      expect(viewWidth()).toBeCloseTo(340 / (10.5 / 13), 0);
    });

    it("pans on drag without selecting, and a press without movement selects", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const before = svg().getAttribute("viewBox");
      const target = node("React");
      fireEvent.pointerDown(target, {
        pointerId: 1,
        pointerType: "mouse",
        button: 0,
        clientX: 100,
        clientY: 100,
      });
      fireEvent.pointerMove(surface, {
        pointerId: 1,
        pointerType: "mouse",
        buttons: 1,
        clientX: 140,
        clientY: 130,
      });
      expect(surface).toHaveAttribute("data-dragging", "true");
      fireEvent.pointerUp(surface, {
        pointerId: 1,
        pointerType: "mouse",
        clientX: 140,
        clientY: 130,
      });
      fireEvent.click(target);
      expect(svg().getAttribute("viewBox")).not.toBe(before);
      expect(target).toHaveAttribute("data-selected", "false");
      expect(surface).toHaveAttribute("data-dragging", "false");

      // A press that moves less than the threshold is a click.
      fireEvent.pointerDown(target, {
        pointerId: 2,
        pointerType: "mouse",
        button: 0,
        clientX: 100,
        clientY: 100,
      });
      fireEvent.pointerMove(surface, {
        pointerId: 2,
        pointerType: "mouse",
        buttons: 1,
        clientX: 102,
        clientY: 101,
      });
      fireEvent.pointerUp(target, {
        pointerId: 2,
        pointerType: "mouse",
        clientX: 102,
        clientY: 101,
      });
      fireEvent.click(target);
      expect(target).toHaveAttribute("data-selected", "true");
    });

    it("forgets a press released outside the map: a later hover does not pan", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const target = node("React");
      const press = { pointerId: 7, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      // Released over the page, outside the surface, before the drag threshold: the surface
      // never sees the pointerup.
      fireEvent.pointerDown(target, press);
      fireEvent.pointerUp(window, { ...press, buttons: 0 });
      const before = svg().getAttribute("viewBox");
      fireEvent.pointerMove(surface, { ...press, buttons: 0, clientX: 200, clientY: 160 });
      expect(svg().getAttribute("viewBox")).toBe(before);
      // The next real click still selects.
      fireEvent.pointerDown(target, { ...press, pointerId: 8 });
      fireEvent.pointerUp(target, { ...press, pointerId: 8 });
      fireEvent.click(target);
      expect(target).toHaveAttribute("data-selected", "true");
    });

    it("ignores a stale press even without the window release (no button down on move)", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const press = { pointerId: 3, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      fireEvent.pointerDown(surface, press);
      const before = svg().getAttribute("viewBox");
      fireEvent.pointerMove(surface, { ...press, buttons: 0, clientX: 220, clientY: 180 });
      expect(svg().getAttribute("viewBox")).toBe(before);
      expect(surface).toHaveAttribute("data-dragging", "false");
    });

    it("keeps panning when a child node loses its implicit capture to the surface", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const target = node("React");
      const finger = { pointerId: 21, pointerType: "touch", buttons: 1 };
      fireEvent.pointerDown(target, { ...finger, clientX: 100, clientY: 100 });
      fireEvent.pointerMove(surface, { ...finger, clientX: 130, clientY: 100 });
      // Chrome had captured the touch to the node; the surface taking it fires this on the node.
      fireEvent.lostPointerCapture(target, finger);
      const midway = Number(svg().getAttribute("viewBox")?.split(" ")[0]);
      fireEvent.pointerMove(surface, { ...finger, clientX: 190, clientY: 100 });
      const after = Number(svg().getAttribute("viewBox")?.split(" ")[0]);
      // Another 60 px of finger travel moves the view another 60 px worth of map units.
      const scale = 340 / viewWidth();
      expect((midway - after) * scale).toBeCloseTo(60, 0);
      expect(surface).toHaveAttribute("data-dragging", "true");
      fireEvent.pointerUp(surface, { ...finger, clientX: 190, clientY: 100 });
    });

    it("lets a touch drag after a lost capture pan instead of pinching", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const finger = { pointerType: "touch", clientX: 100, clientY: 100 };
      fireEvent.pointerDown(surface, { ...finger, pointerId: 11 });
      fireEvent.lostPointerCapture(surface, { ...finger, pointerId: 11 });
      const before = viewWidth();
      fireEvent.pointerDown(surface, { ...finger, pointerId: 12 });
      fireEvent.pointerMove(surface, { ...finger, pointerId: 12, clientX: 160, clientY: 140 });
      fireEvent.pointerUp(surface, { ...finger, pointerId: 12, clientX: 160, clientY: 140 });
      // A pan keeps the scale; a pinch with a stale finger would have changed it.
      expect(viewWidth()).toBeCloseTo(before, 3);
      expect(svg().getAttribute("viewBox")).not.toBeNull();
    });

    it("zooms with the buttons and Full view fits the whole map", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const initial = viewWidth();
      await user.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(viewWidth()).toBeLessThan(initial);
      await user.click(screen.getByRole("button", { name: "Full view" }));
      const { width } = data.layouts.constellation.bounds;
      expect(viewWidth()).toBeCloseTo(width, 0);
      await user.click(screen.getByRole("button", { name: "Centre" }));
      expect(viewWidth()).toBeCloseTo(initial, 1);
    });

    it("zooms with Ctrl + wheel but lets a plain wheel scroll the page", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const initial = viewWidth();
      const plain = new WheelEvent("wheel", { deltaY: -100, cancelable: true, bubbles: true });
      act(() => {
        surface.dispatchEvent(plain);
      });
      expect(plain.defaultPrevented).toBe(false);
      expect(viewWidth()).toBe(initial);
      const zoom = new WheelEvent("wheel", {
        deltaY: -100,
        ctrlKey: true,
        cancelable: true,
        bubbles: true,
      });
      act(() => {
        surface.dispatchEvent(zoom);
      });
      expect(zoom.defaultPrevented).toBe(true);
      expect(viewWidth()).toBeLessThan(initial);
    });

    it("returns to the start view on a double tap on empty space", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const initial = viewWidth();
      act(() => {
        screen.getByRole("button", { name: "Zoom in" }).click();
      });
      expect(viewWidth()).toBeLessThan(initial);
      for (const pointerId of [1, 2]) {
        fireEvent.pointerDown(surface, {
          pointerId,
          pointerType: "touch",
          clientX: 20,
          clientY: 20,
        });
        fireEvent.pointerUp(surface, { pointerId, pointerType: "touch", clientX: 20, clientY: 20 });
      }
      expect(viewWidth()).toBeCloseTo(initial, 1);
    });
  });
});
