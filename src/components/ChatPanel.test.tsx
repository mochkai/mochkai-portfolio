import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encodeSseEvent, type ChatStreamEvent } from "@/lib/chat/sse";

/** A 200 SSE response streaming `events`. */
function sseResponse(events: ChatStreamEvent[]): Response {
  return new Response(events.map(encodeSseEvent).join(""), {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

/** Renders a fresh panel with a fresh conversation store (the store is per module). */
async function renderPanel() {
  vi.resetModules();
  const { ChatPanel } = await import("./ChatPanel");
  return render(<ChatPanel idPrefix="test-chat" ownerName="Ada" />);
}

describe("ChatPanel", () => {
  const fetch = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();

  beforeEach(() => {
    fetch.mockReset();
    vi.stubGlobal("fetch", fetch);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("names itself mochkai, an AI assistant that only knows what is on the site", async () => {
    await renderPanel();
    expect(screen.getByText("AI assistant")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Ask mochkai" })).toHaveAttribute(
      "id",
      "test-chat-heading",
    );
    expect(screen.getByText(/only knows what is on this site/)).toBeInTheDocument();
    const log = screen.getByRole("log", { name: "Conversation with mochkai" });
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(log).toHaveAccessibleDescription(/only knows what is on this site/);
    const greeting = within(log).getByTestId("chat-line");
    expect(greeting).toHaveAttribute("data-role", "assistant");
    expect(greeting).toHaveTextContent(/mochkai.*AI assistant for Ada's portfolio/);
  });

  it("has no shortcut buttons and no messages-left meter", async () => {
    await renderPanel();
    // Send is the panel's only button; nothing counts down the visitor's messages.
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      expect.stringContaining("Send"),
    ]);
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText(/messages left/i)).not.toBeInTheDocument();
  });

  it("has a labelled field with a hint and a Send button", async () => {
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(field).toHaveAccessibleDescription("Enter to send, Shift+Enter for a new line.");
    expect(field).toHaveAttribute("maxLength", "1000");
    expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute("type", "submit");
  });

  it("sends with Enter, clears the field and shows the streamed reply", async () => {
    fetch.mockResolvedValue(
      sseResponse([
        { type: "chunk", text: "Greetings, " },
        { type: "chunk", text: "traveller!" },
        { type: "done" },
      ]),
    );
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });

    await user.type(field, "What have you built?{Enter}");

    expect(field).toHaveValue("");
    expect(field).toHaveFocus();
    const log = screen.getByRole("log");
    expect(await within(log).findByText("traveller!")).toBeInTheDocument();
    expect(within(log).getByText("What have you built?")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it("puts replies on the left, the visitor on the right, with Related links", async () => {
    fetch.mockResolvedValue(
      sseResponse([
        { type: "chunk", text: "Two projects." },
        {
          type: "sources",
          sources: [
            { kind: "project", title: "Code Factory", href: "/projects/code-factory" },
            { kind: "experience", title: "Lead, Acme", href: "/experience#quest-role-acme" },
          ],
        },
        { type: "done" },
      ]),
    );
    const user = userEvent.setup();
    await renderPanel();
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Projects?{Enter}");

    const related = await screen.findByRole("list", { name: "Related" });
    const links = within(related).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/projects/code-factory",
      "/experience#quest-role-acme",
    ]);
    expect(links[0]).toHaveAccessibleName("project: Code Factory");
    expect(links[1]).toHaveAttribute("data-kind", "experience");

    const lines = screen.getAllByTestId("chat-line");
    expect(lines.map((line) => line.getAttribute("data-role"))).toEqual([
      "assistant",
      "user",
      "assistant",
    ]);
    expect(within(lines[1]!).getByText("you")).toBeInTheDocument();
    expect(within(lines[2]!).getByText("mochkai")).toBeInTheDocument();
    expect(within(lines[2]!).getByTestId("chat-avatar")).toHaveAttribute("aria-hidden", "true");
  });

  it("shows no Related strip for a reply without sources", async () => {
    fetch.mockResolvedValue(sseResponse([{ type: "chunk", text: "Hi." }, { type: "done" }]));
    const user = userEvent.setup();
    await renderPanel();
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Hello{Enter}");
    expect(await screen.findByText("Hi.")).toBeInTheDocument();
    expect(screen.queryByTestId("chat-related")).not.toBeInTheDocument();
  });

  it("adds a new line with Shift+Enter instead of sending", async () => {
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "one{Shift>}{Enter}{/Shift}two");
    expect(field).toHaveValue("one\ntwo");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends with the button and shows a failure without crashing", async () => {
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    const user = userEvent.setup();
    await renderPanel();
    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Hello");
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/Couldn't reach the assistant/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).not.toHaveAttribute("aria-disabled");
  });

  it("does not send an empty message", async () => {
    const user = userEvent.setup();
    await renderPanel();
    await user.click(screen.getByRole("button", { name: "Send" }));
    expect(fetch).not.toHaveBeenCalled();
  });
});
