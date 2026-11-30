import { afterEach, describe, expect, it, vi } from "vitest";
import { questAnchorFromHash, revealQuest } from "./quest-reveal";

/** The flat log: an open main role, a collapsed earlier role and a role with no disclosure. */
function mountLog() {
  document.body.innerHTML = `
    <ol data-quest-log>
      <li id="quest-role-main"><details open><summary>Main</summary><p>Body</p></details></li>
      <li id="quest-role-old"><details><summary>Old</summary><p>Body</p></details></li>
      <li id="quest-role-plain" tabindex="-1"><div>Plain</div></li>
    </ol>`;
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  return scrollIntoView;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("revealQuest", () => {
  it("opens a collapsed earlier role, scrolls and focuses its summary", () => {
    const scroll = mountLog();
    expect(revealQuest(document, "quest-role-old", { smooth: true, focus: true })).toBe(true);
    const role = document.querySelector<HTMLDetailsElement>("#quest-role-old details");
    expect(role?.open).toBe(true);
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    expect(document.activeElement).toBe(role?.querySelector("summary"));
  });

  it("scrolls instantly by default and leaves focus alone", () => {
    const scroll = mountLog();
    const before = document.activeElement;
    revealQuest(document, "quest-role-main");
    expect(scroll).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
    expect(document.activeElement).toBe(before);
    expect(document.querySelector<HTMLDetailsElement>("#quest-role-old details")?.open).toBe(false);
  });

  it("focuses a role without a disclosure itself", () => {
    mountLog();
    expect(revealQuest(document, "quest-role-plain", { focus: true })).toBe(true);
    expect(document.activeElement?.id).toBe("quest-role-plain");
  });

  it("returns false for an unknown anchor", () => {
    mountLog();
    expect(revealQuest(document, "quest-role-nope")).toBe(false);
  });

  it("ignores an element with the id outside the quest log", () => {
    mountLog();
    document.body.insertAdjacentHTML(
      "afterbegin",
      '<li id="quest-role-stray"><details></details></li>',
    );
    expect(revealQuest(document, "quest-role-stray")).toBe(false);
    expect(document.querySelector<HTMLDetailsElement>("#quest-role-stray details")?.open).toBe(
      false,
    );
  });
});

describe("questAnchorFromHash", () => {
  it("accepts role anchors only", () => {
    expect(questAnchorFromHash("#quest-role-bigpanda")).toBe("quest-role-bigpanda");
    expect(questAnchorFromHash("#quest-role-")).toBeNull();
    expect(questAnchorFromHash("#quest-log")).toBeNull();
    expect(questAnchorFromHash("#skills")).toBeNull();
    expect(questAnchorFromHash("")).toBeNull();
    expect(questAnchorFromHash("#%E0%A4%A")).toBeNull();
  });
});
