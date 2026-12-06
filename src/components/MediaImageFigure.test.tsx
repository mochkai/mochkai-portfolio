import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { MediaImage } from "@/lib/schemas";
import { INLINE_IMAGE_MAX_HEIGHT, MediaImageFigure } from "./MediaImageFigure";

const ITEM: MediaImage = {
  type: "image",
  src: "/images/projects/diagrams/fixture.png",
  alt: "A flowchart with three steps",
  width: 2000,
  height: 1000,
  caption: "Fixture flow",
};

beforeAll(() => {
  // jsdom has no modal dialogs: emulate showModal / close and the `close` event.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

/**
 * Stubs `matchMedia` (reduced motion on, so zooms are instant) and a `ResizeObserver` that
 * reports a 1000 × 500 frame, so the viewer's viewport goes live as in a browser.
 */
beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("reduce"),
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
          [{ contentRect: { width: 1000, height: 500 } } as ResizeObserverEntry],
          this as unknown as ResizeObserver,
        );
      }
      disconnect() {}
      unobserve() {}
    },
  );
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.style.overflow = "";
  document.body.style.overflow = "";
});

/** Renders the figure with a caption block that carries the caption id, as `MediaFigure` does. */
function renderFigure() {
  return render(
    <MediaImageFigure item={ITEM} captionId="cap-1">
      <p id="cap-1">{ITEM.caption}</p>
    </MediaImageFigure>,
  );
}

/** The current viewer scale. */
function scale(): number {
  return Number(screen.getByTestId("image-viewer-surface").dataset.scale);
}

describe("MediaImageFigure", () => {
  it("server-renders the captioned image and a closed, empty viewer", () => {
    const html = renderToString(
      <MediaImageFigure item={ITEM} captionId="cap-1">
        <p id="cap-1">{ITEM.caption}</p>
      </MediaImageFigure>,
    );
    expect(html).toContain(`alt="${ITEM.alt}"`);
    expect(html).toContain("View full size");
    expect(html).not.toContain("image-viewer-surface");
  });

  it("opens the viewer from the button, focuses the surface and returns focus on close", async () => {
    const user = userEvent.setup();
    renderFigure();
    const button = screen.getByRole("button", { name: "View full size" });
    expect(button).toHaveAttribute("aria-haspopup", "dialog");
    await user.click(button);

    const dialog = screen.getByTestId("image-viewer");
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleName(ITEM.caption);
    expect(screen.getByTestId("image-viewer-surface")).toHaveFocus();
    expect(dialog.querySelector("svg")).toHaveAttribute("aria-label", ITEM.alt);

    await user.click(screen.getByRole("button", { name: "Close viewer", hidden: true }));
    expect(dialog).not.toHaveAttribute("open");
    expect(screen.queryByTestId("image-viewer-surface")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("opens from a click on the image and then returns focus to the button", async () => {
    const user = userEvent.setup();
    renderFigure();
    await user.click(screen.getByTestId("media-image-frame"));
    expect(screen.getByTestId("image-viewer")).toHaveAttribute("open");
    act(() => (screen.getByTestId("image-viewer") as HTMLDialogElement).close());
    expect(screen.getByRole("button", { name: "View full size" })).toHaveFocus();
  });

  it("opens fitted, zooms with the buttons and keys, and Fit goes back", async () => {
    const user = userEvent.setup();
    renderFigure();
    await user.click(screen.getByRole("button", { name: "View full size" }));
    // The padded 2080 × 1080 image in a 1000 × 500 frame: the height limits the fit.
    const fit = scale();
    expect(fit).toBeCloseTo(500 / 1080, 3);

    await user.click(screen.getByRole("button", { name: "Zoom in", hidden: true }));
    expect(scale()).toBeCloseTo(fit * 1.4, 3);
    await user.click(screen.getByRole("button", { name: "Zoom out", hidden: true }));
    expect(scale()).toBeCloseTo(fit, 3);

    const surface = screen.getByTestId("image-viewer-surface");
    surface.focus();
    await user.keyboard("+");
    expect(scale()).toBeGreaterThan(fit);
    await user.click(screen.getByRole("button", { name: "Fit", hidden: true }));
    expect(scale()).toBeCloseTo(fit, 3);
  });

  it("pans with the arrow keys and a drag", async () => {
    const user = userEvent.setup();
    renderFigure();
    await user.click(screen.getByRole("button", { name: "View full size" }));
    const surface = screen.getByTestId("image-viewer-surface");
    const before = surface.dataset.viewBox;
    surface.focus();
    await user.keyboard("{ArrowRight}");
    expect(surface.dataset.viewBox).not.toBe(before);

    const moved = surface.dataset.viewBox;
    fireEvent.pointerDown(surface, { pointerId: 1, button: 0, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(surface, { pointerId: 1, buttons: 1, clientX: 160, clientY: 130 });
    fireEvent.pointerUp(surface, { pointerId: 1, clientX: 160, clientY: 130 });
    expect(surface.dataset.viewBox).not.toBe(moved);
  });

  it("zooms in at a double tap, and back to fit at full zoom", async () => {
    const user = userEvent.setup();
    renderFigure();
    await user.click(screen.getByRole("button", { name: "View full size" }));
    const surface = screen.getByTestId("image-viewer-surface");
    const fit = scale();
    /** One tap at (500, 250); two in quick succession are a double tap. */
    const tap = () => {
      fireEvent.pointerDown(surface, {
        pointerId: 1,
        button: 0,
        clientX: 500,
        clientY: 250,
      });
      fireEvent.pointerUp(surface, { pointerId: 1, clientX: 500, clientY: 250 });
    };
    tap();
    tap();
    expect(scale()).toBeCloseTo(fit * 1.4 * 1.4, 3);
    // Zoomed all the way in, a double tap fits again.
    for (let i = 0; i < 12; i++)
      await user.click(screen.getByRole("button", { name: "Zoom in", hidden: true }));
    tap();
    tap();
    expect(scale()).toBeCloseTo(fit, 3);
  });

  it("gives every toolbar control a name and a 44 px target", async () => {
    const user = userEvent.setup();
    renderFigure();
    await user.click(screen.getByRole("button", { name: "View full size" }));
    for (const name of ["Zoom out", "Zoom in", "Fit", "Close viewer"]) {
      const control = screen.getByRole("button", { name, hidden: true });
      expect(control.className).toMatch(/\b(size-11|min-h-11)\b/);
    }
    const file = screen.getByRole("link", { name: /^Open file.*opens in a new tab/, hidden: true });
    expect(file).toHaveAttribute("href", ITEM.src);
  });
  it("caps the inline image height and fits it whole, top-aligned", () => {
    renderFigure();
    const img = screen.getByAltText(ITEM.alt);
    for (const name of [...INLINE_IMAGE_MAX_HEIGHT.split(" "), "object-contain", "object-top"]) {
      expect(img).toHaveClass(name);
    }
  });

  it("titles the viewer with its own caption id, never a duplicate of the inline one", async () => {
    const user = userEvent.setup();
    const { container } = renderFigure();
    await user.click(screen.getByRole("button", { name: "View full size" }));
    const dialog = screen.getByTestId("image-viewer");
    expect(dialog).toHaveAttribute("aria-labelledby", "cap-1-viewer");
    const title = screen.getByRole("heading", { name: ITEM.caption, hidden: true });
    expect(title).toHaveAttribute("id", "cap-1-viewer");
    expect(dialog).toContainElement(title);
    // Every id on the page is unique.
    const ids = [...container.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(container.querySelector("figure")).toHaveAttribute("aria-labelledby", "cap-1");
  });

  it("locks the page scroll while open and restores it on close", async () => {
    const user = userEvent.setup();
    document.body.style.overflow = "auto";
    renderFigure();
    const { documentElement: html, body } = document;
    await user.click(screen.getByRole("button", { name: "View full size" }));
    expect(html.style.overflow).toBe("hidden");
    expect(body.style.overflow).toBe("hidden");
    expect(screen.getByTestId("image-viewer")).toHaveClass("overscroll-contain");

    // Escape (and the back gesture) closes the native dialog, which fires `close`.
    act(() => (screen.getByTestId("image-viewer") as HTMLDialogElement).close());
    expect(html.style.overflow).toBe("");
    expect(body.style.overflow).toBe("auto");
  });

  it("restores the page scroll when unmounted while open", async () => {
    const user = userEvent.setup();
    const { unmount } = renderFigure();
    await user.click(screen.getByRole("button", { name: "View full size" }));
    expect(document.documentElement.style.overflow).toBe("hidden");
    unmount();
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.overflow).toBe("");
  });
});
