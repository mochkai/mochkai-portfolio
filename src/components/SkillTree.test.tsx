import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Activity } from "react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SCALE, fitArea, startScale } from "@/lib/map-view";
import { LAYOUT_STORAGE_KEY, layoutStore } from "@/lib/skill-map-layout";
import {
  START_ID,
  TREE_CARD_OVERHANG,
  buildSkillMap,
  haloRadius,
  labelBox,
  reachFromStart,
  type SkillTreeBranchInput,
} from "@/lib/skill-tree";
import { isEscapeClaimed } from "@/lib/toast-focus";
import { makeExperience, makeProject } from "../../tests/fixtures";
import { CHAT_AVATAR_SRC } from "./ChatAvatar";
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

const data = buildSkillMap(
  tree,
  [makeProject({ tech: ["React", "Tailwind CSS"] }), makeProject({ tech: ["React"] })],
  // React at one company, TypeScript at three; nothing else.
  [
    makeExperience({ id: "a", tech: ["React", "TypeScript"] }),
    makeExperience({ id: "b", tech: ["TypeScript"] }),
    makeExperience({ id: "c", tech: [" typescript "] }),
  ],
);

/** The component under test with fixed start-node text. */
function Map() {
  return <SkillTree data={data} startTitle="Ada" startSubtitle="Full-stack" />;
}

/** The node button for a skill name. */
function node(name: string) {
  return screen.getByRole("button", { name: new RegExp(`^${name},`) });
}

/** The hub button of a branch. */
function hub(name: string) {
  return screen.getByRole("button", { name: new RegExp(`^${name} branch`) });
}

/** The map's SVG. */
function svg() {
  return screen.getByTestId("skill-map");
}

/** Width of the current viewBox (smaller means zoomed in). */
function viewWidth() {
  return Number(svg().getAttribute("viewBox")?.split(" ")[2]);
}

/** The scale the Constellation opens at in a frame: below the default on a narrow one. */
function homeScale(width: number, height: number) {
  const { map, layouts } = data;
  const reach = (depth: number) => reachFromStart(map, layouts.constellation, depth);
  // The toolbars' edge bands are 64 px each.
  return startScale(fitArea({ width, height }, 64), { near: reach(0), far: reach(1) });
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
      // The centre shows the chat avatar's file (one source with ChatAvatar), with no rim of
      // its own around the avatar's ring.
      const start = container.querySelector('[data-testid="skill-start"]')!;
      const emblem = start.querySelector('[data-testid="skill-map-logo"]');
      expect(emblem).toHaveAttribute("aria-hidden", "true");
      expect(emblem?.querySelector("image")).toHaveAttribute("href", CHAT_AVATAR_SRC);
      expect(start.querySelector('[data-testid="node-disc"]')).toHaveClass("stroke-none");
      // The layout button offers the World tree; no card, so no emblem layer.
      expect(
        container.querySelector('button[aria-label="Switch to world tree layout"]'),
      ).not.toBeNull();
      expect(container.querySelector('[data-testid="skill-map-emblem"]')).toBeNull();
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
    it("is one icon button that offers the other layout, and remembers the choice", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const toggle = screen.getByTestId("skill-map-layout-toggle");
      // On the Constellation it offers (and pictures) the World tree.
      expect(toggle).toHaveAccessibleName("Switch to world tree layout");
      expect(toggle).toHaveAttribute("title", "Switch to world tree layout");
      expect(toggle).not.toHaveAttribute("aria-pressed");
      expect(toggle.querySelector("svg")).toHaveAttribute("data-icon", "tree");
      expect(toggle).toHaveTextContent("");
      await user.click(toggle);
      expect(svg()).toHaveAttribute("data-layout", "tree");
      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe("tree");
      // Now it offers the Constellation, with its icon.
      expect(toggle).toHaveAccessibleName("Switch to constellation layout");
      expect(toggle).toHaveAttribute("title", "Switch to constellation layout");
      expect(toggle.querySelector("svg")).toHaveAttribute("data-icon", "constellation");
      await user.click(screen.getByRole("button", { name: "Switch to constellation layout" }));
      expect(svg()).toHaveAttribute("data-layout", "constellation");
      expect(localStorage.getItem(LAYOUT_STORAGE_KEY)).toBe("constellation");
    });

    it("shows Full view and Centre as titled icon buttons", () => {
      render(<Map />);
      for (const [name, icon] of [
        ["Full view", "full-view"],
        ["Centre", "centre"],
      ]) {
        const button = screen.getByRole("button", { name });
        expect(button).toHaveAttribute("title", name);
        expect(button).toHaveTextContent("");
        expect(button.querySelector("svg")).toHaveAttribute("data-icon", icon);
        expect(button.getAttribute("class")).toContain("size-11");
      }
    });

    it("closes an open card when the layout is switched (a click outside the card)", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("React"));
      expect(screen.getByRole("dialog", { name: "React" })).toBeVisible();
      await user.click(screen.getByRole("button", { name: "Switch to world tree layout" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(node("React")).toHaveAttribute("data-selected", "false");
    });
  });

  describe("opening a skill from the URL (?skill=, #41)", () => {
    afterEach(() => {
      window.history.replaceState(null, "", "/");
    });

    it("opens that skill's card once the map is measured, with focus in the card", async () => {
      window.history.replaceState(null, "", "/about?skill=react#skills");
      mockBrowser();
      render(<Map />);
      const card = await screen.findByRole("dialog", { name: "React" });
      expect(card).toBeVisible();
      expect(card).toContainElement(document.activeElement as HTMLElement);
      expect(node("React")).toHaveAttribute("data-selected", "true");
    });

    it("ignores an unknown skill id and a missing param", () => {
      mockBrowser();
      window.history.replaceState(null, "", "/about?skill=cobol#skills");
      const { unmount } = render(<Map />);
      expect(screen.queryByRole("dialog")).toBeNull();
      unmount();
      window.history.replaceState(null, "", "/about#skills");
      render(<Map />);
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("renders no card on the server whatever the URL", () => {
      window.history.replaceState(null, "", "/about?skill=react#skills");
      expect(renderToString(<Map />)).not.toContain('role="dialog"');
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
      expect(details).toHaveTextContent("No projects yet");
      // Only the company line links: TypeScript is used at three companies.
      expect(within(details).getAllByRole("link")).toHaveLength(1);
      expect(
        within(details).getByRole("link", { name: "Used in 3 companies (TypeScript)" }),
      ).toHaveAttribute("href", "/experience?tech=TypeScript");
      expect(screen.queryByTestId("skill-details-status")).toBeNull();
      expect(document.querySelector("[aria-live]")).toBeNull();

      // Another skill swaps the card.
      await user.click(node("React"));
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      expect(card()).toHaveAccessibleName("React");
      expect(card()).toHaveTextContent("Builds on TypeScript");
      expect(node("TypeScript")).toHaveAttribute("data-selected", "false");
      const link = within(card()).getByRole("link", { name: "Used in 2 projects (React)" });
      expect(link).toHaveAttribute("href", "/projects?tech=React");
      expect(
        within(card()).getByRole("link", { name: "Used in 1 company (React)" }),
      ).toHaveAttribute("href", "/experience?tech=React");

      // Neither count links when nothing uses the skill.
      await user.click(node("LLM APIs"));
      expect(card()).toHaveTextContent("No projects yet");
      expect(card()).toHaveTextContent("No companies yet");
      expect(within(card()).queryByRole("link")).toBeNull();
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

    it("closes an open card on any zoom or view button and does the action at once", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const { bounds } = data.layouts.constellation;
      const scale = () => 340 / viewWidth();
      for (const [name, check] of [
        ["Zoom in", () => expect(scale()).toBeGreaterThan(DEFAULT_SCALE * 1.2)],
        ["Zoom out", () => expect(scale()).toBeLessThan(DEFAULT_SCALE / 1.2)],
        ["Full view", () => expect(viewWidth()).toBeCloseTo(bounds.width, 0)],
        ["Centre", () => expect(scale()).toBeCloseTo(homeScale(340, 560), 5)],
      ] as const) {
        // Back to the start, then to the default scale with a card open.
        await user.click(screen.getByRole("button", { name: "Centre" }));
        await user.click(node("React"));
        expect(card()).toHaveAccessibleName("React");
        expect(scale()).toBeCloseTo(DEFAULT_SCALE, 5);
        const button = screen.getByRole("button", { name });
        expect(button).not.toHaveAttribute("aria-disabled");
        await user.click(button);
        // One press: the card is gone and the action is done.
        expect(screen.queryByRole("dialog"), name).toBeNull();
        check();
        // Focus stays on the pressed control.
        expect(button).toHaveFocus();
      }
    });

    it("closes an open card on Ctrl + wheel and zooms in the same event", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("React"));
      const before = viewWidth();
      const wheel = new WheelEvent("wheel", {
        deltaY: -100,
        ctrlKey: true,
        cancelable: true,
        bubbles: true,
      });
      act(() => {
        // Over the open node's emblem: the frame handles it.
        node("React").dispatchEvent(wheel);
      });
      expect(wheel.defaultPrevented).toBe(true);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(viewWidth()).toBeLessThan(before);
    });

    for (const [width, height] of [
      [340, 560],
      [1280, 768],
    ]) {
      it(`Centre closes an open card and returns to the start node (${width} px frame)`, async () => {
        mockBrowser({ width, height });
        const user = userEvent.setup();
        render(<Map />);
        const { positions } = data.layouts.constellation;
        const start = positions[START_ID];
        await user.click(node("LangGraph"));
        expect(card()).toHaveAccessibleName("LangGraph");
        const centre = screen.getByRole("button", { name: "Centre" });
        expect(centre).not.toHaveAttribute("aria-disabled");
        await user.click(centre);
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(node("LangGraph")).toHaveAttribute("data-selected", "false");
        // Focus stays on the button that was pressed.
        expect(centre).toHaveFocus();
        // Reduced motion: at the start view at once, the start node in the middle.
        const [x, y, w, h] = (svg().getAttribute("viewBox") ?? "").split(" ").map(Number);
        expect(x + w / 2).toBeCloseTo(start.x, 1);
        expect(y + h / 2).toBeCloseTo(start.y, 1);
        expect(width / w).toBeCloseTo(homeScale(width, height), 5);
      });
    }

    it("draws the open node above the card as its emblem, with no icon in the card", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("React"));
      const emblem = screen.getByTestId("skill-map-emblem");
      // The node moved out of the map SVG into the layer above the card, in the same place.
      expect(emblem).toContainElement(node("React"));
      expect(svg()).not.toContainElement(node("React"));
      expect(emblem).toHaveAttribute("viewBox", svg().getAttribute("viewBox"));
      expect(emblem.compareDocumentPosition(card()) & Node.DOCUMENT_POSITION_PRECEDING).toBe(
        Node.DOCUMENT_POSITION_PRECEDING,
      );
      expect(emblem.getAttribute("class")).toContain("z-30");
      expect(emblem.getAttribute("class")).toContain("pointer-events-none");
      // Only the node: no click target under its label, which lies over the card.
      expect(node("React").querySelector("rect")).toBeNull();
      // The card draws no icon of its own; its content starts below the emblem.
      const heading = within(card()).getByRole("heading", { name: "React" });
      expect(heading.parentElement?.querySelector("svg")).toBeNull();
      expect(parseFloat(card().style.paddingTop)).toBeGreaterThan(23);
      // Every node is still drawn exactly once.
      expect(screen.getAllByTestId("skill-node")).toHaveLength(5);
      // Swapping moves the new node up and the old one back into the map.
      await user.click(within(card()).getByRole("button", { name: "Close" }));
      expect(screen.queryByTestId("skill-map-emblem")).toBeNull();
      expect(svg()).toContainElement(node("React"));
      expect(node("React")).toHaveFocus();
      await user.click(screen.getByRole("button", { name: "Start, 2 branches" }));
      expect(screen.getByTestId("skill-map-emblem")).toContainElement(
        screen.getByRole("button", { name: "Start, 2 branches" }),
      );
      expect(within(card()).queryByTestId("skill-map-logo")).toBeNull();
    });

    it("hides the open node's label, keeps the emblem under the toolbars, zooms no page", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const labels = () => screen.getAllByTestId("skill-name").map((label) => label.textContent);
      expect(labels()).toContain("React");
      await user.click(node("React"));
      // The card names it; the node keeps its accessible name.
      expect(labels()).not.toContain("React");
      expect(labels()).toHaveLength(4);
      expect(node("React")).toHaveAccessibleName("React, Mastered, requires TypeScript");
      // Toolbars (z-40) sit above the emblem (z-30), which sits above the card (z-20).
      const toolbar = screen.getByRole("group", { name: "Map view" }).parentElement!.parentElement!;
      expect(toolbar.getAttribute("class")).toContain("z-40");
      expect(screen.getByTestId("skill-map-emblem").getAttribute("class")).toContain("z-30");
      expect(card().getAttribute("class")).toContain("z-20");
      // Ctrl + wheel over the emblem is kept from the browser (the frame listens).
      const wheel = new WheelEvent("wheel", {
        deltaY: -100,
        ctrlKey: true,
        cancelable: true,
        bubbles: true,
      });
      act(() => {
        node("React").dispatchEvent(wheel);
      });
      expect(wheel.defaultPrevented).toBe(true);
      await user.keyboard("{Escape}");
      expect(labels()).toContain("React");
    });

    it("does not leave a moved node's path lit after an outside close", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(
        <>
          <Map />
          <button type="button">Elsewhere</button>
        </>,
      );
      // Keyboard focus on React lights its path; Enter opens it (the node moves to the emblem
      // layer without a blur).
      act(() => node("React").focus());
      expect(node("TypeScript")).toHaveAttribute("data-on-path", "true");
      await user.keyboard("{Enter}");
      // Focus leaves the card for something outside, then a click there closes the card.
      const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
      act(() => elsewhere.focus());
      await user.click(elsewhere);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(elsewhere).toHaveFocus();
      expect(node("React")).toHaveAttribute("data-on-path", "false");
      expect(node("TypeScript")).toHaveAttribute("data-on-path", "false");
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

    it("closes the card once a drag crosses the threshold, and pans in the same gesture", () => {
      mockBrowser();
      render(<Map />);
      fireEvent.click(node("React"));
      const surface = screen.getByTestId("skill-map-surface");
      /** The left edge of the view, in map units. */
      const left = () => Number(svg().getAttribute("viewBox")?.split(" ")[0]);
      const before = left();
      const press = { pointerId: 5, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      fireEvent.pointerDown(surface, press);
      // Under the threshold: still a press, the card stays.
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 103, clientY: 100 });
      expect(card()).toHaveAccessibleName("React");
      // Past it: the card closes and the map follows the pointer from where the press began.
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 160, clientY: 100 });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect((before - left()) * (340 / viewWidth())).toBeCloseTo(60, 0);
      fireEvent.pointerUp(surface, { ...press, clientX: 160, clientY: 100 });
      fireEvent.click(surface);
      // Nothing is selected by the drag's click. Focus was in the card: it went back to the
      // node rather than to the page, without a reveal pan fighting the drag.
      expect(node("React")).toHaveAttribute("data-selected", "false");
      expect(document.activeElement).not.toBe(document.body);
      expect(node("React")).toHaveFocus();
      expect((before - left()) * (340 / viewWidth())).toBeCloseTo(60, 0);
    });

    it("closes the card when a second finger lands, and pinches in the same gesture", () => {
      mockBrowser();
      render(<Map />);
      fireEvent.click(node("React"));
      const surface = screen.getByTestId("skill-map-surface");
      const before = viewWidth();
      const finger = (pointerId: number, clientX: number) => ({
        pointerId,
        pointerType: "touch",
        buttons: 1,
        clientX,
        clientY: 200,
      });
      fireEvent.pointerDown(surface, finger(1, 150));
      expect(card()).toHaveAccessibleName("React");
      fireEvent.pointerDown(surface, finger(2, 190));
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.pointerMove(surface, finger(2, 270));
      expect(viewWidth()).toBeLessThan(before);
      fireEvent.pointerUp(surface, finger(2, 270));
      fireEvent.pointerUp(surface, finger(1, 150));
    });

    it("centres the node, even one at the map's edge, and leaves the view alone on close", () => {
      mockBrowser({ width: 340, height: 560 });
      render(<Map />);
      const { positions } = data.layouts.constellation;
      /** The view's centre, in map units. */
      const centre = () => {
        const [x, y, width, height] = (svg().getAttribute("viewBox") ?? "").split(" ").map(Number);
        return { x: x + width / 2, y: y + height / 2 };
      };
      for (const [id, name] of [
        ["langgraph", "LangGraph"],
        ["tailwind-css", "Tailwind CSS"],
      ]) {
        fireEvent.click(node(name));
        // jsdom has no layout, so the card is 0 px tall: the block centred between the bands is
        // the emblem's 37 px above the node, so the node sits (560 + 37) / 2 px down.
        const reach = haloRadius("skill");
        expect(centre().x).toBeCloseTo(positions[id].x, 1);
        expect(centre().y).toBeCloseTo(positions[id].y - ((560 + reach) / 2 - 280), 1);
        expect(card().style.left).toBe("170px");
        expect(card().style.top).toBe(`${(560 + reach) / 2}px`);
      }
      const open = svg().getAttribute("viewBox");
      fireEvent.click(within(card()).getByRole("button", { name: "Close" }));
      // Nothing eases or snaps back into the map's box.
      expect(svg().getAttribute("viewBox")).toBe(open);
    });

    /** Stubs animation frames so they run only when flushed, at a chosen time. */
    function manualFrames() {
      let frames: FrameRequestCallback[] = [];
      vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
        frames.push(callback);
        return frames.length;
      });
      vi.stubGlobal("cancelAnimationFrame", () => {
        frames = [];
      });
      return {
        /** Runs the queued frames `ms` after now (a big `ms` finishes any animation). */
        run(ms: number) {
          for (let i = 0; i < 5 && frames.length > 0; i++) {
            const queued = frames;
            frames = [];
            act(() => queued.forEach((callback) => callback(performance.now() + ms)));
          }
        },
        /** Runs one frame `ms` after now, leaving the animation part way. */
        step(ms: number) {
          const queued = frames;
          frames = [];
          act(() => queued.forEach((callback) => callback(performance.now() + ms)));
        },
      };
    }

    it("never clamps a drag: the map may be dragged right out of view, and stays there", () => {
      // Reduced motion: no glide, and any ease back would be instant, so it would show at once.
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const { bounds } = data.layouts.constellation;
      /** The left edge of the view, in map units. */
      const left = () => Number(svg().getAttribute("viewBox")?.split(" ")[0]);
      const before = left();
      const press = { pointerId: 9, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      fireEvent.pointerDown(surface, press);
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 1600, clientY: 100 });
      fireEvent.pointerUp(surface, { ...press, clientX: 1600, clientY: 100 });
      // 1500 px at the start scale: the whole map is off to the right of the view.
      expect(before - left()).toBeCloseTo(1500 / homeScale(340, 560), 0);
      expect(left() + viewWidth()).toBeLessThan(bounds.x);
      fireEvent.click(surface);
      // Opening and closing a card does not pull it back either.
      fireEvent.click(node("React"));
      const open = left();
      fireEvent.click(within(card()).getByRole("button", { name: "Close" }));
      expect(left()).toBe(open);
      // Centre brings the start node back.
      fireEvent.click(screen.getByRole("button", { name: "Centre" }));
      expect(left()).toBeCloseTo(before, 1);
    });

    it("a drag during the open ease closes the card and pans on from the frame on screen", () => {
      mockBrowser({ reducedMotion: false });
      const frames = manualFrames();
      render(<Map />);
      const scale = () => 340 / viewWidth();
      const left = () => Number(svg().getAttribute("viewBox")?.split(" ")[0]);
      // Zoomed out to the full view, then a card opens and eases towards the default scale.
      fireEvent.click(screen.getByRole("button", { name: "Full view" }));
      frames.run(10_000);
      fireEvent.click(node("React"));
      frames.step(100);
      const midScale = scale();
      expect(midScale).not.toBeCloseTo(DEFAULT_SCALE, 3);
      const midLeft = left();
      // A press and drag mid-ease: no snap to the ease's end; the pan starts from this frame.
      const surface = screen.getByTestId("skill-map-surface");
      const press = { pointerId: 4, pointerType: "mouse", button: 0, clientX: 20, clientY: 20 };
      fireEvent.pointerDown(surface, press);
      expect(scale()).toBeCloseTo(midScale, 5);
      expect(left()).toBeCloseTo(midLeft, 5);
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 80, clientY: 20 });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(scale()).toBeCloseTo(midScale, 5);
      expect((midLeft - left()) * midScale).toBeCloseTo(60, 0);
      fireEvent.pointerUp(surface, { ...press, clientX: 80, clientY: 20 });
      fireEvent.click(surface);
      frames.run(10_000);
      // The cancelled ease never resumes.
      expect(scale()).toBeCloseTo(midScale, 5);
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

    it("lists the start node's branches; a chip goes to that hub and expands it", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(hub("AI dev"));
      expect(hub("AI dev")).toHaveAttribute("aria-expanded", "false");
      await user.click(screen.getByRole("button", { name: "Start, 2 branches" }));
      expect(card()).toHaveAccessibleName("Ada");
      expect(card()).toHaveTextContent("Full-stack. Every branch starts here.");
      const branches = within(card()).getByRole("list", { name: "Branches" });
      await user.click(within(branches).getByRole("button", { name: "AI dev" }));
      // No card: the hub is focused, in the middle of the frame, with its skills showing.
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(hub("AI dev")).toHaveFocus();
      expect(hub("AI dev")).toHaveAttribute("aria-expanded", "true");
      expect(node("LangGraph")).toBeVisible();
      const at = data.layouts.constellation.positions["@hub-ai-dev"];
      const [x, y, w, h] = (svg().getAttribute("viewBox") ?? "").split(" ").map(Number);
      expect(x + w / 2).toBeCloseTo(at.x, 1);
      expect(y + h / 2).toBeCloseTo(at.y, 1);
      expect(340 / w).toBeCloseTo(DEFAULT_SCALE, 5);
    });
  });

  describe("collapsing a branch", () => {
    /** The names of the visible skills. */
    const visibleSkills = () =>
      screen
        .getAllByRole("button")
        .filter((button) => button.dataset.skillId !== undefined)
        .map((button) => button.dataset.skillId);

    it("folds a branch into its hub on a click and back on the next, without a card", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const before = svg().getAttribute("viewBox");
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "true");
      expect(hub("Front end")).not.toHaveAttribute("aria-haspopup");
      expect(node("React")).toHaveAttribute("aria-haspopup", "dialog");
      expect(screen.queryByTestId("hub-count")).toBeNull();

      const react = node("React");
      await user.click(hub("Front end"));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "false");
      expect(hub("Front end")).toHaveAccessibleName("Front end branch, 3 skills");
      expect(within(hub("Front end")).getByTestId("hub-count")).toHaveTextContent("+3");
      // Its skills, names and connectors are hidden; the rest of the map stays put.
      expect(react).not.toBeVisible();
      expect(visibleSkills()).toEqual(["llm-apis", "langgraph"]);
      expect(screen.getByText("React")).not.toBeVisible();
      const edges = screen.getAllByTestId("skill-edge");
      const shown = edges.filter((edge) => edge.style.visibility !== "hidden");
      expect(shown.map((edge) => edge.dataset.to)).toEqual([
        "@hub-frontend",
        "@hub-ai-dev",
        "llm-apis",
        "langgraph",
      ]);
      expect(svg().getAttribute("viewBox")).toBe(before);

      await user.click(hub("Front end"));
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "true");
      expect(screen.queryByTestId("hub-count")).toBeNull();
      expect(react).toBeVisible();
      expect(svg().getAttribute("viewBox")).toBe(before);
    });

    it("toggles with Enter and Space, and keeps the state across layouts", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      act(() => hub("Front end").focus());
      await user.keyboard("{Enter}");
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "false");
      await user.keyboard(" ");
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "true");
      await user.keyboard(" ");
      expect(screen.queryByRole("dialog")).toBeNull();
      await user.click(screen.getByRole("button", { name: "Switch to world tree layout" }));
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "false");
      expect(hub("AI dev")).toHaveAttribute("aria-expanded", "true");
      expect(visibleSkills()).toEqual(["llm-apis", "langgraph"]);
    });

    it("skips hidden skills with the arrows, Home and End, in both layouts", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const start = screen.getByRole("button", { name: /^Start/ });
      await user.click(hub("AI dev"));
      await user.click(hub("Front end"));
      // The hub is the Tab stop now; a press with the mouse shows no focus ring.
      expect(hub("Front end")).toHaveAttribute("tabindex", "0");
      expect(hub("Front end")).not.toHaveFocus();
      act(() => hub("Front end").focus());
      await user.keyboard("{ArrowDown}");
      expect(hub("AI dev")).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(start).toHaveFocus();
      await user.keyboard("{End}");
      expect(hub("AI dev")).toHaveFocus();
      await user.keyboard("{Home}");
      expect(start).toHaveFocus();

      await user.click(screen.getByRole("button", { name: "Switch to world tree layout" }));
      act(() => hub("Front end").focus());
      await user.keyboard("{ArrowDown}");
      expect(hub("Front end")).toHaveFocus();
      await user.keyboard("{ArrowRight}");
      expect(hub("AI dev")).toHaveFocus();
      await user.keyboard("{ArrowUp}");
      expect(start).toHaveFocus();
    });

    it("closes the card of a skill that hides and moves focus to the hub", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(node("React"));
      expect(screen.getByRole("dialog")).toHaveFocus();
      await user.click(hub("Front end"));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(hub("Front end")).toHaveFocus();
      expect(visibleSkills()).toEqual(["llm-apis", "langgraph"]);
    });

    it("moves focus from a skill that hides to the hub", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      act(() => node("React").focus());
      await user.click(hub("AI dev"));
      expect(node("React")).toHaveFocus();
      await user.click(hub("Front end"));
      expect(hub("Front end")).toHaveFocus();
    });

    it("does not toggle when a drag starts on the hub", () => {
      mockBrowser();
      render(<Map />);
      const surface = screen.getByTestId("skill-map-surface");
      const before = svg().getAttribute("viewBox");
      const press = { pointerId: 3, pointerType: "mouse", button: 0, clientX: 100, clientY: 100 };
      fireEvent.pointerDown(hub("Front end"), press);
      fireEvent.pointerMove(surface, { ...press, buttons: 1, clientX: 160 });
      fireEvent.pointerUp(surface, { ...press, clientX: 160 });
      fireEvent.click(hub("Front end"));
      expect(svg().getAttribute("viewBox")).not.toBe(before);
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "true");
    });

    describe("with the Collapse all button", () => {
      /** The button, by its fixed test id: its name changes. */
      const foldAll = () => screen.getByTestId("skill-map-fold-all");

      it("folds every branch, then offers to expand them, in both layouts", async () => {
        mockBrowser();
        const user = userEvent.setup();
        render(<Map />);
        const before = svg().getAttribute("viewBox");
        for (const [name, icon] of [
          ["Collapse all", "collapse-all"],
          ["Expand all", "expand-all"],
        ]) {
          expect(foldAll()).toHaveAccessibleName(name);
          expect(foldAll()).toHaveAttribute("title", name);
          expect(foldAll().querySelector("svg")).toHaveAttribute("data-icon", icon);
          await user.click(foldAll());
        }
        expect(foldAll()).toHaveAccessibleName("Collapse all");
        expect(visibleSkills()).toHaveLength(5);
        expect(svg().getAttribute("viewBox")).toBe(before);
        await user.click(foldAll());
        expect(visibleSkills()).toEqual([]);
        expect(svg().getAttribute("viewBox")).toBe(before);
        // Shared with the World tree.
        await user.click(screen.getByRole("button", { name: "Switch to world tree layout" }));
        expect(foldAll()).toHaveAccessibleName("Expand all");
        expect(visibleSkills()).toEqual([]);
        await user.click(foldAll());
        expect(visibleSkills()).toHaveLength(5);
      });

      it("follows single hubs and the start card's chips", async () => {
        mockBrowser();
        const user = userEvent.setup();
        render(<Map />);
        await user.click(hub("Front end"));
        // One branch is still open.
        expect(foldAll()).toHaveAccessibleName("Collapse all");
        await user.click(hub("AI dev"));
        expect(foldAll()).toHaveAccessibleName("Expand all");
        await user.click(screen.getByRole("button", { name: /^Start/ }));
        await user.click(
          within(screen.getByRole("dialog")).getByRole("button", { name: "AI dev" }),
        );
        expect(foldAll()).toHaveAccessibleName("Collapse all");
        // Collapses the rest: the branch that was folded stays so.
        await user.click(foldAll());
        expect(hub("Front end")).toHaveAttribute("aria-expanded", "false");
        expect(hub("AI dev")).toHaveAttribute("aria-expanded", "false");
      });

      it("keeps focus on the button and the Tab stop on a visible node", async () => {
        mockBrowser();
        const user = userEvent.setup();
        render(<Map />);
        act(() => node("React").focus());
        expect(node("React")).toHaveAttribute("tabindex", "0");
        act(() => foldAll().focus());
        await user.keyboard("{Enter}");
        expect(foldAll()).toHaveFocus();
        expect(hub("Front end")).toHaveAttribute("tabindex", "0");
        await user.keyboard(" ");
        expect(foldAll()).toHaveFocus();
        expect(visibleSkills()).toHaveLength(5);
      });

      it("closes an open card, with focus on the button", async () => {
        mockBrowser();
        const user = userEvent.setup();
        render(<Map />);
        for (const [name, tabStop] of [
          ["React", "@hub-frontend"],
          ["Start", "@start"],
        ] as const) {
          await user.click(node(name));
          expect(screen.getByRole("dialog")).toHaveFocus();
          await user.click(foldAll());
          expect(screen.queryByRole("dialog")).toBeNull();
          expect(foldAll()).toHaveFocus();
          const stops = svg().querySelectorAll('[data-node-id][tabindex="0"]');
          expect([...stops].map((stop) => stop.getAttribute("data-node-id"))).toEqual([tabStop]);
          await user.click(foldAll());
        }
      });

      it("never leaves focus on a hidden skill where a press does not focus buttons", async () => {
        mockBrowser();
        const user = userEvent.setup();
        render(<Map />);
        // fireEvent: a click without the focus change, as in Safari.
        act(() => node("React").focus());
        fireEvent.click(foldAll());
        expect(hub("Front end")).toHaveFocus();
        fireEvent.click(foldAll());
        await user.click(node("LangGraph"));
        fireEvent.click(foldAll());
        expect(screen.queryByRole("dialog")).toBeNull();
        expect(hub("AI dev")).toHaveFocus();
        expect(hub("AI dev")).toHaveAttribute("tabindex", "0");
      });
    });

    it("expands a collapsed branch when the page is shown again with a ?skill= link", async () => {
      mockBrowser();
      const user = userEvent.setup();
      const { rerender } = render(
        <Activity mode="visible">
          <Map />
        </Activity>,
      );
      const foldAll = screen.getByTestId("skill-map-fold-all");
      await user.click(foldAll);
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "false");
      expect(foldAll).toHaveAccessibleName("Expand all");
      rerender(
        <Activity mode="hidden">
          <Map />
        </Activity>,
      );
      window.history.replaceState(null, "", "/about?skill=react#skills");
      rerender(
        <Activity mode="visible">
          <Map />
        </Activity>,
      );
      expect(await screen.findByRole("dialog", { name: "React" })).toBeVisible();
      expect(hub("Front end")).toHaveAttribute("aria-expanded", "true");
      // Only the linked skill's branch opens, and the button follows.
      expect(hub("AI dev")).toHaveAttribute("aria-expanded", "false");
      expect(foldAll).toHaveAccessibleName("Collapse all");
      window.history.replaceState(null, "", "/");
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
      // Past the layout and Collapse all buttons, the two zoom buttons and the two view buttons, Tab lands on
      // the start node.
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

    it("opens and recentres the World tree with its start node near the top", async () => {
      mockBrowser({ width: 340, height: 560 });
      const user = userEvent.setup();
      render(<Map />);
      await user.click(screen.getByRole("button", { name: "Switch to world tree layout" }));
      const start = data.layouts.tree.positions[START_ID];
      /** The start node's position in the frame, in px. */
      const startInFrame = () => {
        const [x, y, w] = (svg().getAttribute("viewBox") ?? "").split(" ").map(Number);
        const scale = 340 / w;
        return { x: (start.x - x) * scale, y: (start.y - y) * scale };
      };
      expect(startInFrame().x).toBeCloseTo(170, 1);
      // Just below the top toolbar band, its label clear of it: the tree fills the frame below.
      const label = labelBox("start", start, "Start");
      expect(startInFrame().y - (start.y - label.y)).toBeCloseTo(64 + 12, 1);
      expect(startInFrame().y).toBeLessThan(560 / 3);
      // Centre comes back to the same place after a pan.
      const before = startInFrame();
      await user.click(screen.getByRole("button", { name: "Zoom in" }));
      await user.click(screen.getByRole("button", { name: "Centre" }));
      expect(startInFrame().x).toBeCloseTo(before.x, 1);
      expect(startInFrame().y).toBeCloseTo(before.y, 1);
    });

    it("follows the picture with the arrows in the World tree", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      await user.click(screen.getByRole("button", { name: "Switch to world tree layout" }));
      expect(svg()).toHaveAttribute("data-layout", "tree");
      const start = screen.getByRole("button", { name: /^Start/ });
      act(() => start.focus());
      // Down from the start node at the top, down the trunk, right to a child and back.
      const hub = screen.getByRole("button", { name: /^Front end branch/ });
      await user.keyboard("{ArrowDown}");
      expect(hub).toHaveFocus();
      await user.keyboard("{ArrowDown}");
      expect(node("TypeScript")).toHaveFocus();
      await user.keyboard("{ArrowRight}");
      expect(node("React")).toHaveFocus();
      await user.keyboard("{ArrowLeft}{ArrowDown}");
      expect(node("Tailwind CSS")).toHaveFocus();
      await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
      expect(start).toHaveFocus();
    });

    it("hangs a World tree card to the left of its node, and centres it on a phone", async () => {
      const user = userEvent.setup();
      for (const [width, translate, side] of [
        [1200, `calc(-100% + ${TREE_CARD_OVERHANG}px)`, "left-2"],
        [340, "-50%", "right-2"],
      ] as const) {
        mockBrowser({ width });
        act(() => layoutStore.set("tree"));
        const { unmount } = render(<Map />);
        await user.click(node("TypeScript"));
        const details = screen.getByRole("dialog");
        expect(details.style.translate).toBe(translate);
        expect(within(details).getByRole("button", { name: "Close" })).toHaveClass(side);
        unmount();
      }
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
    it("opens on the start node at the default scale, zoomed out on a phone only", () => {
      expect(homeScale(340, 560)).toBeLessThan(0.5);
      for (const [width, height, scale] of [
        [340, 560, homeScale(340, 560)],
        [768, 560, DEFAULT_SCALE],
        [1200, 700, DEFAULT_SCALE],
      ]) {
        mockBrowser({ width, height });
        const { unmount } = render(<Map />);
        expect(width / viewWidth()).toBeCloseTo(scale, 5);
        unmount();
      }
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
      // The open node moves into the emblem layer: look it up again.
      expect(node("React")).toHaveAttribute("data-selected", "true");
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
      expect(node("React")).toHaveAttribute("data-selected", "true");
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

    it("zooms with the buttons; Full view fits the whole map and Centre differs", async () => {
      mockBrowser();
      const user = userEvent.setup();
      render(<Map />);
      const initial = viewWidth();
      await user.click(screen.getByRole("button", { name: "Zoom in" }));
      expect(viewWidth()).toBeLessThan(initial);
      await user.click(screen.getByRole("button", { name: "Full view" }));
      const { width } = data.layouts.constellation.bounds;
      expect(viewWidth()).toBeCloseTo(width, 0);
      expect(viewWidth()).toBeGreaterThan(initial);
      await user.click(screen.getByRole("button", { name: "Centre" }));
      expect(viewWidth()).toBeCloseTo(initial, 1);
      expect(340 / viewWidth()).toBeCloseTo(homeScale(340, 560), 5);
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
