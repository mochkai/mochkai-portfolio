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

  it("names itself mochk.ai, the owner's AI assistant that only knows what is on the site", async () => {
    await renderPanel();
    expect(screen.getByText("AI assistant")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Ask mochk.ai" })).toHaveAttribute(
      "id",
      "test-chat-heading",
    );
    expect(
      screen.getByText("Ada's AI assistant. It only knows what is on this site and can be wrong."),
    ).toBeInTheDocument();
    const log = screen.getByRole("log", { name: "Conversation with mochk.ai" });
    expect(log).toHaveAttribute("aria-live", "polite");
    expect(log).toHaveAccessibleDescription(/only knows what is on this site/);
    const greeting = within(log).getByTestId("chat-line");
    expect(greeting).toHaveAttribute("data-role", "assistant");
    expect(greeting).toHaveTextContent(
      "Hi, I'm mochk.ai, Ada's AI assistant. Ask me about his work, skills and projects on this site.",
    );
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
    // No hard cap: an over-long message is refused with a reason instead of cut off silently.
    expect(field).not.toHaveAttribute("maxLength");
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
    expect(within(lines[2]!).getByText("mochk.ai")).toBeInTheDocument();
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

  it("stops a streaming reply, keeps its words and lets the visitor ask again", async () => {
    let push: (event: ChatStreamEvent) => void = () => {};
    fetch.mockImplementation(async (_url, init) => {
      if (fetch.mock.calls.length > 1) {
        return sseResponse([{ type: "chunk", text: "Next answer." }, { type: "done" }]);
      }
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          push = (event) => controller.enqueue(new TextEncoder().encode(encodeSseEvent(event)));
          init.signal?.addEventListener("abort", () =>
            controller.error(new DOMException("", "AbortError")),
          );
        },
      });
      return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
    });
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();

    await user.type(field, "Tell me{Enter}");
    push({ type: "chunk", text: "Half a " });
    expect(await screen.findByText("Half a")).toBeInTheDocument();
    const stop = screen.getByRole("button", { name: "Stop" });
    expect(stop).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute("aria-disabled", "true");

    await user.click(stop);
    const reply = screen.getAllByTestId("chat-line").at(-1)!;
    expect(reply).toHaveAttribute("data-status", "complete");
    expect(reply).toHaveTextContent("Half a");
    expect(within(reply).getByText("You stopped this reply.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).not.toHaveAttribute("aria-disabled");
    // Stop was focused and is gone: focus moves to the field, ready for the next question.
    expect(field).toHaveFocus();

    await user.type(field, "Another{Enter}");
    expect(await screen.findByText("Next answer.")).toBeInTheDocument();
  });

  it("offers Try again after a failure and replaces the failed reply", async () => {
    fetch
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        sseResponse([{ type: "chunk", text: "Here it is." }, { type: "done" }]),
      );
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "Hello{Enter}");

    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.getByText(/Couldn't reach the assistant/)).toBeInTheDocument();
    await user.click(retry);

    expect(await screen.findByText("Here it is.")).toBeInTheDocument();
    expect(screen.queryByText(/Couldn't reach the assistant/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Hello")).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(field).toHaveFocus();
  });

  it("offers Try again only on the newest reply", async () => {
    fetch.mockImplementation(async () => Response.json({ error: "Nope." }, { status: 429 }));
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.type(field, "One{Enter}");
    await screen.findByRole("button", { name: "Try again" });
    await user.type(field, "Two{Enter}");
    await vi.waitFor(() => expect(screen.getAllByText("Nope.")).toHaveLength(2));
    expect(screen.getAllByRole("button", { name: "Try again" })).toHaveLength(1);
    const last = screen.getAllByTestId("chat-line").at(-1)!;
    expect(within(last).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("shows a counter near the length limit and refuses an over-long message", async () => {
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    const send = screen.getByRole("button", { name: "Send" });

    await user.click(field);
    await user.paste("a".repeat(799));
    expect(screen.queryByTestId("chat-counter")).not.toBeInTheDocument();

    await user.type(field, "a");
    expect(screen.getByTestId("chat-counter")).toHaveTextContent("200 characters left");
    expect(field).toHaveAccessibleDescription(/200 characters left/);
    expect(field).not.toHaveAttribute("aria-invalid");

    await user.paste("b".repeat(212));
    const counter = screen.getByTestId("chat-counter");
    expect(counter).toHaveTextContent(
      "12 characters too many. Messages can be up to 1000 characters, so shorten this one to send it.",
    );
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(send).toHaveAttribute("aria-disabled", "true");

    await user.type(field, "{Enter}");
    await user.click(send);
    expect(fetch).not.toHaveBeenCalled();
    expect(field).toHaveValue("a".repeat(800) + "b".repeat(212));
  });

  it("announces the counter politely once typing pauses", async () => {
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    await user.click(field);
    await user.paste("a".repeat(1005));
    const status = screen.getByTestId("chat-counter-status");
    expect(status).toHaveAttribute("aria-live", "polite");
    await vi.waitFor(() => expect(status).toHaveTextContent(/^5 characters too many\./), {
      timeout: 2000,
    });
  });

  it("uses icon-only Send, Stop and Try again buttons with tooltips and the same names", async () => {
    let fail: () => void = () => {};
    fetch.mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          fail = () => reject(new TypeError("Failed to fetch"));
          init.signal?.addEventListener("abort", () => reject(new DOMException("", "AbortError")));
        }),
    );
    const user = userEvent.setup();
    await renderPanel();
    const send = screen.getByRole("button", { name: "Send" });
    expect(send.querySelector("svg[data-icon='send']")).toHaveAttribute("aria-hidden", "true");
    const sendTip = within(send).getByTestId("chat-tooltip");
    expect(sendTip).toHaveTextContent("Send");
    expect(sendTip).toHaveAttribute("aria-hidden", "true");

    await user.type(screen.getByRole("textbox", { name: "Your question" }), "Hi{Enter}");
    const stop = screen.getByRole("button", { name: "Stop" });
    expect(stop.querySelector("svg[data-icon='stop']")).toBeInTheDocument();
    expect(within(stop).getByTestId("chat-tooltip")).toHaveTextContent("Stop");

    fail();
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(retry.querySelector("svg[data-icon='retry']")).toBeInTheDocument();
    expect(within(retry).getByTestId("chat-tooltip")).toHaveTextContent("Try again");
  });

  it("hides a tooltip with Escape until focus leaves", async () => {
    const user = userEvent.setup();
    await renderPanel();
    const send = screen.getByRole("button", { name: "Send" });
    const tip = within(send).getByTestId("chat-tooltip");
    send.focus();
    await user.keyboard("{Escape}");
    expect(tip).toHaveAttribute("data-dismissed", "true");
    await user.tab({ shift: true });
    expect(tip).not.toHaveAttribute("data-dismissed");
  });

  it("hides a hovered tooltip with Escape while focus is in the field", async () => {
    const user = userEvent.setup();
    await renderPanel();
    const field = screen.getByRole("textbox", { name: "Your question" });
    const send = screen.getByRole("button", { name: "Send" });
    const tip = within(send).getByTestId("chat-tooltip");
    await user.click(field);
    await user.hover(send);
    await user.keyboard("{Escape}");
    expect(tip).toHaveAttribute("data-dismissed", "true");
    expect(field).toHaveFocus();
    await user.unhover(send);
    expect(tip).not.toHaveAttribute("data-dismissed");
  });
});
