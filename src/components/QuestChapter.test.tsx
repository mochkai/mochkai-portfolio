import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { toPublicExperience } from "@/lib/experience";
import { makeExperience } from "../../tests/fixtures";
import { QuestChapter } from "./QuestChapter";

/** Renders one chapter inside the list it belongs to. */
function renderChapter(props: Parameters<typeof QuestChapter>[0]) {
  return render(
    <ol>
      <QuestChapter {...props} />
    </ol>,
  );
}

describe("QuestChapter", () => {
  const finished = makeExperience({ startDate: "2021-04", endDate: "2023-08" });

  it("shows no dates without showDates and stays closed by default", () => {
    const [entry] = toPublicExperience([finished]);
    renderChapter({ entry });
    const details = screen.getByTestId("quest-chapter") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.textContent).not.toMatch(/chapter/i);
    expect(document.body.textContent).not.toMatch(/2021|2023|Apr|Aug|present/i);
    expect(screen.queryByText("Current")).not.toBeInTheDocument();
  });

  it("shows the month range with showDates, and Present for an open role", () => {
    const [entry] = toPublicExperience([{ ...finished, showDates: true }]);
    renderChapter({ entry, defaultOpen: true });
    expect((screen.getByTestId("quest-chapter") as HTMLDetailsElement).open).toBe(true);
    for (const copy of screen.getAllByTestId("quest-dates")) {
      expect(copy).toHaveTextContent("Apr 2021 – Aug 2023");
      expect(copy).toHaveClass("font-mono", "text-xs", "text-muted");
    }
    const [open] = toPublicExperience([makeExperience({ showDates: true, startDate: "2024-03" })]);
    renderChapter({ entry: open });
    expect(screen.getAllByText(/Mar 2024 –/)[0].parentElement).toHaveTextContent(
      "Mar 2024 – Present",
    );
  });

  it("puts the role in the heading and the company and its description below", () => {
    const [entry] = toPublicExperience([
      makeExperience({ role: "Lead", company: "Acme", companyDescription: "A startup" }),
    ]);
    renderChapter({ entry });
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/^Lead$/);
    expect(screen.getByTestId("quest-company")).toHaveTextContent("Acme");
    expect(screen.getByTestId("quest-company")).toHaveClass("font-mono", "text-glow");
    expect(screen.getByTestId("company-description")).toHaveTextContent("A startup");
  });

  it("puts the role summary in the body as a muted paragraph above the bullets", () => {
    const [entry] = toPublicExperience([makeExperience({ summary: "Led the team." })]);
    renderChapter({ entry, defaultOpen: true });
    const summary = screen.getByTestId("quest-summary");
    expect(summary).toHaveClass("text-muted", "leading-relaxed");
    expect(summary).not.toHaveClass("text-xs");
    expect(screen.getByTestId("chapter-body")).toContainElement(summary);
    const highlight = screen.getByText("Shipped a fixture.");
    expect(
      summary.compareDocumentPosition(highlight) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows an earlier role's summary in its header, visible while collapsed", () => {
    const [entry] = toPublicExperience([
      makeExperience({ summary: "Built sites.", highlights: [] }),
    ]);
    renderChapter({ entry, variant: "earlier" });
    expect(screen.getByTestId("quest-summary")).toHaveTextContent("Built sites.");
    expect(screen.getByRole("heading", { level: 3 })).toBeInTheDocument();
    const details = screen.getByTestId("quest-chapter") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(details.querySelector("summary")).toContainElement(screen.getByTestId("quest-summary"));
    // A smaller node than a main role's.
    expect(screen.getByTestId("chapter-node")).toHaveClass("size-2");
  });

  it("renders extra highlights the owner adds to an older role", () => {
    const [entry] = toPublicExperience([
      makeExperience({ summary: "Built sites.", highlights: ["One.", "Two."] }),
    ]);
    renderChapter({ entry, variant: "earlier" });
    expect(screen.getByText("One.")).toBeInTheDocument();
    expect(screen.getByText("Two.")).toBeInTheDocument();
  });

  it("renders one date element, in the card header, muted and without accent", () => {
    for (const variant of ["main", "earlier"] as const) {
      const [entry] = toPublicExperience([{ ...finished, showDates: true }]);
      const { unmount } = renderChapter({ entry, variant });
      const copies = screen.getAllByTestId("quest-dates");
      expect(copies).toHaveLength(1);
      expect(screen.getByTestId("quest-chapter").querySelector("summary")).toContainElement(
        copies[0],
      );
      // Top right of the header from sm; on phones directly under the company line.
      expect(copies[0].parentElement).toHaveClass("sm:col-start-2", "sm:row-start-1");
      expect(screen.getByTestId("quest-company").nextElementSibling).toBe(copies[0].parentElement);
      expect(copies[0]).toHaveClass("text-muted");
      expect(copies[0].className).not.toMatch(/text-(neon|glow)|shadow/);
      unmount();
    }
  });

  it("tags an ongoing role as Current and fills its node, even when undated", () => {
    const [entry] = toPublicExperience([makeExperience({ endDate: null })]);
    renderChapter({ entry });
    expect(screen.getByText("Current")).toHaveClass("text-glow");
    expect(screen.getByTestId("chapter-node")).toHaveClass("bg-neon");
  });

  it("renders an earlier role with nothing to expand as a plain, focusable card", () => {
    const [entry] = toPublicExperience([
      makeExperience({ summary: "Led a team.", highlights: [], tech: [] }),
    ]);
    renderChapter({ entry, variant: "earlier" });
    expect(screen.queryByTestId("quest-chapter")).toBeNull();
    expect(screen.getByTestId("quest-card")).toHaveTextContent("Led a team.");
    expect(screen.getByTestId("quest-entry")).toHaveAttribute("tabindex", "-1");
  });

  it("uses the card surface with the interactive glow on the disclosure", () => {
    const [entry] = toPublicExperience([finished]);
    renderChapter({ entry });
    expect(screen.getByTestId("quest-chapter")).toHaveClass(
      "bg-surface",
      "border-line",
      "focus-within:shadow-glow",
      "group",
    );
  });
});
