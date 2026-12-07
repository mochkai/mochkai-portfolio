import { describe, expect, it } from "vitest";
import {
  chooseChatLayout,
  computeChatDockLayout,
  visibleArea,
  type ChatDockLayoutInput,
} from "./dock-layout";

/** A 375x667 phone at the top of a page, header 104 px tall, dock in the bottom-right corner. */
function phone(overrides: Partial<ChatDockLayoutInput> = {}): ChatDockLayoutInput {
  return {
    viewportHeight: 667,
    visualTop: 0,
    visualHeight: 667,
    headerBottom: 104,
    edge: 16,
    gap: 12,
    dock: { left: 303, right: 359 },
    obstacles: [],
    ...overrides,
  };
}

describe("computeChatDockLayout", () => {
  it("sits at the screen edge and stops short of the header", () => {
    expect(computeChatDockLayout(phone())).toEqual({ bottom: 16, maxHeight: 667 - 16 - 116 });
  });

  it("uses the whole height once the header has scrolled away", () => {
    expect(computeChatDockLayout(phone({ headerBottom: -40 }))).toEqual({
      bottom: 16,
      maxHeight: 667 - 16 - 16,
    });
  });

  it("rises above the on-screen keyboard (a shorter visual viewport)", () => {
    const layout = computeChatDockLayout(phone({ headerBottom: -40, visualHeight: 367 }));
    expect(layout).toEqual({ bottom: 300 + 16, maxHeight: 367 - 32 });
  });

  it("follows a visual viewport that the browser scrolled down", () => {
    const layout = computeChatDockLayout(
      phone({ headerBottom: -40, visualTop: 100, visualHeight: 367 }),
    );
    // Visible from y 100 to 467: the dock's bottom edge sits at 451, its top at 116 or lower.
    expect(layout).toEqual({ bottom: 667 - 451, maxHeight: 451 - 116 });
  });

  it("stacks above a toast in the bottom corner it would otherwise cover", () => {
    const toast = { top: 480, bottom: 651, left: 16, right: 359 };
    expect(computeChatDockLayout(phone({ obstacles: [toast] }))).toEqual({
      bottom: 667 - 468,
      maxHeight: 468 - 116,
    });
  });

  it("stays below a toast at the top of the screen", () => {
    const toast = { top: 16, bottom: 170, left: 16, right: 359 };
    const layout = computeChatDockLayout(phone({ headerBottom: -40, obstacles: [toast] }));
    expect(layout).toEqual({ bottom: 16, maxHeight: 651 - 182 });
  });

  it("ignores toasts that are not in its column, and empty boxes", () => {
    const left = { top: 480, bottom: 651, left: 24, right: 344 };
    const empty = { top: 0, bottom: 0, left: 0, right: 0 };
    const layout = computeChatDockLayout(
      phone({ dock: { left: 680, right: 744 }, obstacles: [left, empty] }),
    );
    expect(layout).toEqual({ bottom: 16, maxHeight: 667 - 16 - 116 });
  });

  it("never reports a negative height", () => {
    const layout = computeChatDockLayout(phone({ headerBottom: 660 }));
    expect(layout.maxHeight).toBe(0);
  });
});

describe("visibleArea", () => {
  it("uses the visual viewport, which shrinks under an on-screen keyboard", () => {
    expect(
      visibleArea({ viewportHeight: 667, visual: { offsetTop: 40, height: 377, scale: 1 } }),
    ).toEqual({
      top: 40,
      height: 377,
    });
  });

  it("uses the layout viewport while the page is pinch-zoomed or without the API", () => {
    const zoomed = { offsetTop: 120, height: 300, scale: 2 };
    expect(visibleArea({ viewportHeight: 667, visual: zoomed })).toEqual({ top: 0, height: 667 });
    expect(visibleArea({ viewportHeight: 667, visual: null })).toEqual({ top: 0, height: 667 });
  });
});

describe("chooseChatLayout", () => {
  it("docks from sm up when the panel has room, compact when the room is short", () => {
    expect(chooseChatLayout({ wide: true, dockMaxHeight: 707, sheetHeight: 800 })).toEqual({
      mode: "dock",
      compact: false,
    });
    expect(chooseChatLayout({ wide: true, dockMaxHeight: 480, sheetHeight: 600 })).toEqual({
      mode: "dock",
      compact: true,
    });
  });

  it("becomes a full sheet on phones and whenever the docked panel would be too short", () => {
    expect(chooseChatLayout({ wide: false, dockMaxHeight: 535, sheetHeight: 667 })).toEqual({
      mode: "sheet",
      compact: false,
    });
    // 667x375 with the achievement toast, or any short landscape screen.
    expect(chooseChatLayout({ wide: true, dockMaxHeight: 120, sheetHeight: 375 })).toEqual({
      mode: "sheet",
      compact: true,
    });
    // A phone with the keyboard up.
    expect(chooseChatLayout({ wide: false, dockMaxHeight: 300, sheetHeight: 377 }).compact).toBe(
      true,
    );
  });
});
