import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeSseEvent, type ChatStreamEvent } from "@/lib/chat/sse";

/** The pathname `usePathname` returns; tests change it to simulate navigation. */
let pathname = "/projects";

vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

/** A 200 SSE response streaming `events`. */
function sseResponse(events: ChatStreamEvent[]): Response {
  return new Response(events.map(encodeSseEvent).join(""), {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

/** Renders the widget and Home's panel with a fresh shared conversation store. */
async function renderWidget(path = "/projects") {
  pathname = path;
  vi.resetModules();
  const { ChatWidget } = await import("./ChatWidget");
  const { ChatPanel } = await import("./ChatPanel");
  const view = render(<ChatWidget ownerName="Ada" />);
  return {
    ...view,
    /** Re-renders as if the visitor navigated to `path`. */
    navigate(path: string) {
      pathname = path;
      view.rerender(<ChatWidget ownerName="Ada" />);
    },
    /** Renders Home's inline panel next to the widget (same store). */
    renderHomePanel() {
      return render(<ChatPanel idPrefix="home-chat" ownerName="Ada" />);
    },
  };
}

/** Makes `matchMedia` report a screen from the `sm` breakpoint up. */
function stubWideScreen() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("min-width"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

/** The bubble, by its accessible name. */
function bubble(name: string | RegExp = /Ask mochk\.ai|Close chat/) {
  return screen.getByRole("button", { name });
}

describe("ChatWidget", () => {
  const fetch = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    fetch.mockReset();
    vi.stubGlobal("fetch", fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("is hidden on Home, which has its own panel", async () => {
    await renderWidget("/");
    expect(screen.getByTestId("chat-widget")).not.toBeVisible();
    expect(screen.queryByRole("button", { name: "Ask mochk.ai" })).not.toBeInTheDocument();
  });

  it("shows a closed bubble on other pages that controls the panel", async () => {
    await renderWidget();
    const button = bubble("Ask mochk.ai");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "widget-chat-panel");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Closed, the bubble is the avatar on its own.
    expect(within(button).getByTestId("chat-avatar")).toBeInTheDocument();
  });

  it("on phones opens a full sheet with focus in the field, a Close button and no bubble", async () => {
    // jsdom has no matchMedia: the widget treats the screen as narrow.
    const user = userEvent.setup();
    const outside = document.createElement("main");
    document.body.append(outside);
    await renderWidget();
    await user.click(bubble("Ask mochk.ai"));

    const dialog = screen.getByRole("dialog", { name: "Ask mochk.ai" });
    expect(dialog).toBeVisible();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByTestId("chat-widget")).toHaveAttribute("data-layout", "sheet");
    expect(within(dialog).getByRole("textbox", { name: "Your question" })).toHaveFocus();
    expect(within(dialog).getByText("AI assistant")).toBeInTheDocument();
    // The rest of the page is inert while the sheet covers it.
    expect(outside.inert).toBe(true);
    expect(screen.getByTestId("chat-widget-bubble")).not.toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Close chat" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bubble("Ask mochk.ai")).toHaveFocus();
    expect(outside.inert).toBe(false);
    outside.remove();
  });

  it("from sm up docks the panel above the bubble, which closes it", async () => {
    stubWideScreen();
    const user = userEvent.setup();
    await renderWidget();
    await user.click(bubble("Ask mochk.ai"));

    const dialog = screen.getByRole("dialog", { name: "Ask mochk.ai" });
    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(screen.getByTestId("chat-widget")).toHaveAttribute("data-layout", "dock");
    expect(within(dialog).getByRole("textbox", { name: "Your question" })).toHaveFocus();
    expect(within(dialog).queryByRole("button", { name: "Close chat" })).not.toBeInTheDocument();
    expect(bubble("Close chat")).toHaveAttribute("aria-expanded", "true");

    await user.click(bubble("Close chat"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bubble("Ask mochk.ai")).toHaveFocus();
  });

  it("in the sheet, a link to the same page closes it and focuses the bubble", async () => {
    const user = userEvent.setup();
    fetch.mockResolvedValue(
      sseResponse([
        { type: "chunk", text: "See the list." },
        {
          type: "sources",
          sources: [{ kind: "source", title: "All projects", href: "/projects" }],
        },
        { type: "done" },
      ]),
    );
    await renderWidget("/projects");
    await user.click(bubble("Ask mochk.ai"));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "Projects?{Enter}");
    const link = await within(dialog).findByRole("link", { name: /All projects/ });
    link.addEventListener("click", (event) => event.preventDefault());
    await user.click(link);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bubble("Ask mochk.ai")).toHaveFocus();
  });

  it("when a navigation hides the focused sheet, focus goes to the bubble, not the body", async () => {
    const user = userEvent.setup();
    const view = await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    expect(screen.getByRole("textbox", { name: "Your question" })).toHaveFocus();
    view.navigate("/about");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bubble("Ask mochk.ai")).toHaveFocus();
  });

  it("Escape closes the panel and returns focus to the bubble", async () => {
    const user = userEvent.setup();
    await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(bubble("Ask mochk.ai")).toHaveFocus();
  });

  it("claims Escape, so other listeners (toasts, the skill card) leave theirs open", async () => {
    const user = userEvent.setup();
    await renderWidget();
    const seen: boolean[] = [];
    const listener = (event: KeyboardEvent) => seen.push(event.defaultPrevented);
    document.addEventListener("keydown", listener);
    await user.click(bubble("Ask mochk.ai"));
    await user.keyboard("{Escape}");
    document.removeEventListener("keydown", listener);
    expect(seen).toEqual([true]);
  });

  it("leaves Escape alone when focus is outside the widget", async () => {
    const user = userEvent.setup();
    const outside = document.createElement("button");
    document.body.append(outside);
    await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    act(() => outside.focus());
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeVisible();
    outside.remove();
  });

  // A modal dialog keeping its own Escape (the command palette, the image viewer) needs `:modal`,
  // which jsdom lacks: covered in e2e/chat-widget.spec.ts.

  it("keeps the conversation and draft while closed, and shares it with Home's panel", async () => {
    const user = userEvent.setup();
    fetch.mockResolvedValue(
      sseResponse([{ type: "chunk", text: "Here is what he built." }, { type: "done" }]),
    );
    const view = await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    const dialog = screen.getByRole("dialog");
    await user.type(within(dialog).getByRole("textbox"), "What did he build?{Enter}");
    expect(await within(dialog).findByText("Here is what he built.")).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox"), "half a draft");

    await user.click(bubble("Close chat"));
    await user.click(bubble("Ask mochk.ai"));
    const reopened = screen.getByRole("dialog");
    expect(within(reopened).getByText("What did he build?")).toBeInTheDocument();
    expect(within(reopened).getByRole("textbox")).toHaveValue("half a draft");

    const home = view.renderHomePanel();
    expect(within(home.container).getByText("Here is what he built.")).toBeInTheDocument();
  });

  it("closes when the visitor goes to Home, and comes back closed", async () => {
    const user = userEvent.setup();
    const view = await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    view.navigate("/");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    view.navigate("/about");
    expect(bubble("Ask mochk.ai")).toHaveAttribute("aria-expanded", "false");
  });

  it("closes on navigation on phones, where it covers the page", async () => {
    // jsdom has no matchMedia: the widget treats the screen as narrow.
    const user = userEvent.setup();
    const view = await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    view.navigate("/about");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("stays open on navigation from the sm breakpoint up", async () => {
    stubWideScreen();
    const user = userEvent.setup();
    const view = await renderWidget();
    await user.click(bubble("Ask mochk.ai"));
    view.navigate("/about");
    expect(screen.getByRole("dialog", { name: "Ask mochk.ai" })).toBeVisible();
  });
});
