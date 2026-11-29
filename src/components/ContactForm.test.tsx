import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  EMPTY_VALUES,
  STATUS_MESSAGES,
  type ContactFormState,
  type ContactStatus,
} from "@/lib/contact/schema";
import { ContactForm, type ContactAction } from "./ContactForm";

const TOKEN = "v1.1800000000000.signature";
/** Stand-in for the `issueContactFormToken` server action. */
const issueToken = () => Promise.resolve(TOKEN);
const TYPED = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  reason: "",
  message: "I would like to talk about a role on our team.",
};

/** A server result for `status`, keeping the typed values unless it was sent. */
function result(status: Exclude<ContactStatus, "idle">, extra: Partial<ContactFormState> = {}) {
  return {
    status,
    message: STATUS_MESSAGES[status],
    fieldErrors: {},
    values: status === "sent" ? EMPTY_VALUES : TYPED,
    ...extra,
  } satisfies ContactFormState;
}

/** Renders the form with a mocked action and returns it with a user-event instance. */
function setup(action: ContactAction = vi.fn<ContactAction>()) {
  const user = userEvent.setup();
  render(<ContactForm action={action} issueToken={issueToken} />);
  return { user, action };
}

/** Fills every required field with valid values. */
async function fillValid(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("Name"), TYPED.name);
  await user.type(screen.getByLabelText("Email"), TYPED.email);
  await user.type(screen.getByLabelText(/^Message/), TYPED.message);
}

describe("ContactForm", () => {
  it("renders visible labels, the optional reason, hints and the hidden spam fields", async () => {
    const { container } = render(<ContactForm action={vi.fn()} issueToken={issueToken} />);
    const name = screen.getByLabelText("Name");
    expect(name).toBeRequired();
    expect(name).toHaveAttribute("autocomplete", "name");
    expect(name).toHaveClass("min-h-11");
    expect(screen.getByLabelText("Email")).toHaveAttribute("type", "email");
    const reason = screen.getByRole("combobox", { name: "Reason (optional)" });
    expect(reason).not.toBeRequired();
    expect(within(reason).getAllByRole("option")).toHaveLength(5);
    const message = screen.getByLabelText(/^Message/);
    expect(message).toHaveAccessibleDescription("Between 20 and 2,000 characters.");
    // The honeypot is out of the tab order and hidden from assistive technology.
    const honeypot = container.querySelector<HTMLInputElement>('input[name="hp_extra"]');
    expect(honeypot).toHaveAttribute("tabindex", "-1");
    expect(honeypot?.closest('[aria-hidden="true"]')).not.toBeNull();
    await waitFor(() =>
      expect(container.querySelector('form input[name="formToken"]')).toHaveValue(TOKEN),
    );
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("button", { name: "Send message" })).toHaveAttribute("type", "submit");
  });

  it("renders no token on the server or in the first render, and survives a failed fetch", async () => {
    const failing = vi.fn(() => Promise.reject(new Error("offline")));
    const { container } = render(<ContactForm action={vi.fn()} issueToken={failing} />);
    expect(container.querySelector('input[name="formToken"]')).toBeNull();
    await waitFor(() => expect(failing).toHaveBeenCalledTimes(1));
    expect(container.querySelector('input[name="formToken"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Send message" })).toBeEnabled();
  });

  it("gives each instance unique ids", () => {
    render(
      <>
        <ContactForm action={vi.fn()} />
        <ContactForm action={vi.fn()} />
      </>,
    );
    const ids = Array.from(document.querySelectorAll("[id]"), (el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("is always enabled and posts without a token when none can be issued", async () => {
    const action = vi.fn<ContactAction>().mockResolvedValue(result("not-configured"));
    const user = userEvent.setup();
    const { container } = render(
      <ContactForm action={action} issueToken={() => Promise.resolve(null)} />,
    );
    expect(screen.getByRole("group", { name: "Your message" })).toBeEnabled();
    expect(container.querySelector('input[name="formToken"]')).toBeNull();
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(action.mock.calls[0][1].get("formToken")).toBeNull();
  });

  it("shows inline errors without submitting, and focuses the first invalid field", async () => {
    const { user, action } = setup();
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(action).not.toHaveBeenCalled();
    const name = screen.getByLabelText("Name");
    expect(name).toHaveFocus();
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name).toHaveAccessibleDescription("Enter your name.");
    expect(screen.getByLabelText("Email")).toHaveAccessibleDescription(
      "Enter an email address like name@example.com.",
    );
    expect(screen.getByLabelText(/^Message/)).toHaveAccessibleDescription(
      "Between 20 and 2,000 characters. Enter a message.",
    );
    expect(screen.getByLabelText("Reason (optional)")).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(STATUS_MESSAGES.invalid);
    // What was typed stays.
    expect(screen.getByLabelText("Email")).toHaveValue("not-an-email");
  });

  it("shows the pending state, then the success message, and clears the form", async () => {
    let resolve: (state: ContactFormState) => void = () => {};
    const action = vi.fn<ContactAction>(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { user } = setup(action);
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: "Send message" }));

    const button = await screen.findByRole("button", { name: "Sending…" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Sending your message…");
    const sent = action.mock.calls[0][1];
    expect(sent.get("name")).toBe(TYPED.name);
    expect(sent.get("formToken")).toBe(TOKEN);
    expect(sent.get("hp_extra")).toBe("");

    await act(async () => resolve(result("sent")));
    expect(await screen.findByText(STATUS_MESSAGES.sent)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveAttribute("data-status", "sent");
    await waitFor(() => expect(screen.getByLabelText("Name")).toHaveValue(""));
    expect(screen.getByLabelText(/^Message/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send message" })).not.toHaveAttribute(
      "aria-disabled",
    );
  });

  it("says messages aren't set up, never that it was sent, and keeps the text", async () => {
    const action = vi
      .fn<ContactAction>()
      .mockResolvedValue(result("not-configured", { values: { ...TYPED, reason: "job" } }));
    const { user } = setup(action);
    await fillValid(user);
    await user.selectOptions(screen.getByLabelText("Reason (optional)"), "job");
    await user.click(screen.getByRole("button", { name: "Send message" }));

    const status = screen.getByRole("status");
    await waitFor(() => expect(status).toHaveTextContent("Messages aren't set up yet"));
    expect(status).not.toHaveTextContent(/message sent/i);
    expect(status).toHaveAttribute("data-status", "not-configured");
    expect(screen.getByLabelText("Name")).toHaveValue(TYPED.name);
    expect(screen.getByLabelText(/^Message/)).toHaveValue(TYPED.message);
    // The select keeps the chosen reason too (it is remounted with the echoed value).
    await waitFor(() => expect(screen.getByLabelText("Reason (optional)")).toHaveValue("job"));
  });

  it.each(["expired", "invalid-token"] as const)(
    "fetches a fresh token after an %s result, keeps the text, and the next send uses it",
    async (status) => {
      const issue = vi
        .fn<() => Promise<string | null>>()
        .mockResolvedValueOnce("v1.first")
        .mockResolvedValueOnce("v1.second");
      const action = vi
        .fn<ContactAction>()
        .mockResolvedValueOnce(result(status))
        .mockResolvedValueOnce(result("sent"));
      const user = userEvent.setup();
      const { container } = render(<ContactForm action={action} issueToken={issue} />);
      const tokenField = () => container.querySelector('input[name="formToken"]');
      await waitFor(() => expect(tokenField()).toHaveValue("v1.first"));
      await fillValid(user);
      await user.click(screen.getByRole("button", { name: "Send message" }));

      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent(STATUS_MESSAGES[status]),
      );
      expect(screen.getByRole("status")).toHaveTextContent(/send it again/);
      expect(screen.getByRole("status")).not.toHaveTextContent(/reload/i);
      expect(screen.getByLabelText(/^Message/)).toHaveValue(TYPED.message);
      await waitFor(() => expect(tokenField()).toHaveValue("v1.second"));
      expect(issue).toHaveBeenCalledTimes(2);

      await user.click(screen.getByRole("button", { name: "Send message" }));
      await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
      expect(action.mock.calls[0][1].get("formToken")).toBe("v1.first");
      expect(action.mock.calls[1][1].get("formToken")).toBe("v1.second");
    },
  );

  it("shows a provider failure with what to do next", async () => {
    const action = vi.fn<ContactAction>().mockResolvedValue(result("failed"));
    const { user } = setup(action);
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(STATUS_MESSAGES.failed),
    );
    expect(screen.getByLabelText("Email")).toHaveValue(TYPED.email);
  });

  it("shows server-side field errors inline and focuses the first one", async () => {
    const action = vi.fn<ContactAction>().mockResolvedValue(
      result("invalid", {
        fieldErrors: { email: "Enter an email address like name@example.com." },
      }),
    );
    const { user } = setup(action);
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: "Send message" }));
    const email = screen.getByLabelText("Email");
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription("Enter an email address like name@example.com.");
  });

  it("clears browser-side errors once a valid submit goes to the server", async () => {
    const action = vi.fn<ContactAction>().mockResolvedValue(result("too-fast"));
    const { user } = setup(action);
    await user.click(screen.getByRole("button", { name: "Send message" }));
    expect(screen.getByLabelText("Name")).toHaveAttribute("aria-invalid", "true");
    await fillValid(user);
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(STATUS_MESSAGES["too-fast"]),
    );
    expect(screen.getByLabelText("Name")).not.toHaveAttribute("aria-invalid");
  });
});
