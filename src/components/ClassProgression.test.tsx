import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClassProgression } from "./ClassProgression";

const steps = [
  { id: "new", role: "Lead Engineer", current: true },
  { id: "old", role: "Junior Developer", current: false },
];

/** The page around the nav: the flat log, a main role and a collapsed earlier role. */
function Page() {
  return (
    <>
      <ClassProgression steps={steps} />
      <ol data-quest-log="">
        <li id="quest-role-new">
          <details open>
            <summary>Lead Engineer</summary>
          </details>
        </li>
        <li id="quest-role-old">
          <details data-testid="old">
            <summary>Junior Developer</summary>
          </details>
        </li>
      </ol>
    </>
  );
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe("ClassProgression", () => {
  it("is a labelled nav of role titles linking to their anchors, newest first", () => {
    render(<Page />);
    const nav = screen.getByRole("navigation", { name: "Class progression" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Lead Engineer", "Junior Developer"]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#quest-role-new",
      "#quest-role-old",
    ]);
    for (const link of links) expect(link).toHaveClass("min-h-11");
  });

  it("opens a collapsed earlier role on click, focuses it and records the hash", async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(screen.getByRole("link", { name: "Junior Developer" }));
    const old = screen.getByTestId("old") as HTMLDetailsElement;
    expect(old.open).toBe(true);
    expect(document.activeElement).toBe(old.querySelector("summary"));
    expect(window.location.hash).toBe("#quest-role-old");
    // Reduced motion is on in this stub: the jump is instant.
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({
      behavior: "auto",
      block: "start",
    });
  });

  it("opens the role named in the hash on load, without moving focus", () => {
    window.history.replaceState(null, "", "/experience#quest-role-old");
    render(<Page />);
    expect((screen.getByTestId("old") as HTMLDetailsElement).open).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });

  it("renders nothing without steps", () => {
    const { container } = render(<ClassProgression steps={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
