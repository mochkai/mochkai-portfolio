import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { JoinTheParty } from "./JoinTheParty";

const SOCIALS = [
  { label: "GitHub", url: "https://github.com/ada" },
  { label: "LinkedIn", url: "https://www.linkedin.com/in/ada" },
];

describe("JoinTheParty (page panel on /contact)", () => {
  it("is a section labelled by its heading, with one line of copy", () => {
    render(<JoinTheParty email="ada@example.com" socials={SOCIALS} />);
    const section = screen.getByRole("region", { name: "Reach me directly" });
    expect(section.tagName).toBe("SECTION");
    expect(section).toHaveAttribute("id", "contact-direct");
    expect(screen.getByRole("heading", { level: 2, name: "Reach me directly" })).toHaveAttribute(
      "id",
      "contact-direct-heading",
    );
    expect(within(section).getByText("Player 2 wanted")).toBeVisible();
  });

  it("renders a secondary mailto link and the socials as external secondary buttons", () => {
    render(<JoinTheParty email="ada@example.com" socials={SOCIALS} />);
    const email = screen.getByRole("link", { name: "Email me" });
    expect(email).toHaveAttribute("href", "mailto:ada@example.com");
    // The form's "Send message" is the page's one primary action.
    expect(email).toHaveClass("border-neon/50");
    expect(email).not.toHaveClass("bg-neon/15");
    for (const social of SOCIALS) {
      const link = screen.getByRole("link", {
        name: new RegExp(`^${social.label}\\b.*opens in a new tab`),
      });
      expect(link).toHaveAttribute("href", social.url);
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    const list = screen.getByRole("list", { name: "Ways to get in touch" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.queryByRole("link", { name: "Send a message" })).toBeNull();
  });

  it("shows the address as selectable text with a Copy email button", () => {
    render(<JoinTheParty email="ada@example.com" socials={SOCIALS} />);
    expect(screen.getByText("ada@example.com")).toHaveClass("select-all", "break-all");
    expect(screen.getByRole("button", { name: "Copy email" })).toBeInTheDocument();
  });

  it("renders no mail button, address or copy button when the email is absent", () => {
    const { container } = render(<JoinTheParty socials={SOCIALS} />);
    expect(screen.queryByRole("link", { name: "Email me" })).toBeNull();
    expect(container.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy email" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(SOCIALS.length);
  });

  it("renders nothing when there is no email and no social link", () => {
    const { container } = render(<JoinTheParty socials={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("JoinTheParty (Home band)", () => {
  it("leads with a primary Send a message CTA to /contact", () => {
    render(<JoinTheParty email="ada@example.com" socials={SOCIALS} variant="band" />);
    const band = screen.getByRole("region", { name: "Join the party" });
    const cta = within(band).getByRole("link", { name: "Send a message" });
    expect(cta).toHaveAttribute("href", "/contact");
    expect(cta).toHaveClass("bg-neon/15");
    expect(within(band).getByRole("link", { name: "Email me" })).toHaveAttribute(
      "href",
      "mailto:ada@example.com",
    );
    expect(within(band).getByText("Hiring or building something? Let's talk.")).toBeVisible();
  });

  it("pulses the CTA glow on hover and focus under motion-safe only", () => {
    render(<JoinTheParty email="ada@example.com" socials={SOCIALS} variant="band" />);
    const cta = screen.getByRole("link", { name: "Send a message" });
    expect(cta).toHaveClass(
      "motion-safe:hover:animate-party-pulse",
      "motion-safe:focus-visible:animate-party-pulse",
    );
    // No unconditional animation that a motion-reduce: variant would have to override.
    for (const name of cta.className.split(/\s+/)) {
      if (name.includes("animate-")) expect(name.startsWith("motion-safe:")).toBe(true);
    }
  });

  it("gives the band its own ids (Home stays mounted after navigation)", () => {
    const { container } = render(
      <JoinTheParty email="ada@example.com" socials={SOCIALS} variant="band" />,
    );
    const band = screen.getByRole("region", { name: "Join the party" });
    expect(band).toHaveAttribute("id", "contact-band");
    expect(band).toHaveAttribute("aria-labelledby", "contact-band-heading");
    expect(screen.getByRole("heading", { level: 2 })).toHaveAttribute("id", "contact-band-heading");
    expect(container.querySelector("#contact-direct, #contact")).toBeNull();
  });

  it("still links to /contact when there is no email and no social link", () => {
    render(<JoinTheParty socials={[]} variant="band" />);
    expect(screen.getByRole("link", { name: "Send a message" })).toHaveAttribute(
      "href",
      "/contact",
    );
  });

  it("lays the band out as a compact row from md up", () => {
    render(<JoinTheParty email="ada@example.com" socials={SOCIALS} variant="band" />);
    const heading = screen.getByRole("heading", { level: 2, name: "Join the party" });
    expect(heading).toHaveClass("text-2xl");
    expect(heading.closest(".grid")).toHaveClass("md:grid-cols-[minmax(0,1fr)_auto]");
  });
});
