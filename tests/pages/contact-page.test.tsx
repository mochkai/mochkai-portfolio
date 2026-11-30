import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ContactPage, { metadata } from "@/app/contact/page";
import profileData from "@/data/profile.json";

vi.mock("@/app/contact/actions", () => ({
  sendContactMessage: vi.fn(),
  issueContactFormToken: vi.fn(() => Promise.resolve(null)),
}));

describe("ContactPage", () => {
  it("has one h1, the message form and the social links, with no email address", async () => {
    render(await ContactPage());
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual([
      "Contact",
    ]);
    expect(screen.getByText("Join the party")).toHaveClass("font-mono");
    const form = screen.getByRole("region", { name: "Send a message" });
    expect(within(form).getByLabelText("Name")).toBeInTheDocument();
    expect(within(form).getByRole("button", { name: "Send message" })).toBeInTheDocument();

    const direct = screen.getByRole("region", { name: "Find me elsewhere" });
    // The form is the only direct contact route: no address, mailto: link or copy button (#37).
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(screen.queryByRole("button", { name: /copy/i })).toBeNull();
    for (const social of profileData.socials) {
      expect(
        within(direct).getByRole("link", { name: new RegExp(`^${social.label}\\b`) }),
      ).toHaveAttribute("href", social.url);
    }
    // One primary action on the page: the form's submit button.
    expect(document.querySelectorAll("a.bg-neon\\/15, button.bg-neon\\/15")).toHaveLength(1);
  });

  it("never renders a configured recipient address", async () => {
    vi.stubEnv("CONTACT_TO_EMAIL", "secret-inbox@example.com");
    const { container } = render(await ContactPage());
    expect(container.innerHTML).not.toContain("secret-inbox@example.com");
    vi.unstubAllEnvs();
  });

  it("has page metadata", () => {
    expect(metadata.title).toBe("Contact");
  });
});
