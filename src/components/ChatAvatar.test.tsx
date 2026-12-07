import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ChatAvatar } from "./ChatAvatar";

/** The SVG source of a file in `public/images/`. */
function publicSvg(name: string): string {
  return readFileSync(join(process.cwd(), "public", "images", name), "utf8");
}

describe("ChatAvatar", () => {
  it("shows mochk.ai's own logo, not the main logo, with no badge around it", () => {
    render(<ChatAvatar size="md" />);
    const avatar = screen.getByTestId("chat-avatar");
    expect(avatar.tagName).toBe("IMG");
    expect(avatar.getAttribute("src")).toContain("chat-avatar.svg");
    expect(avatar).toHaveAttribute("aria-hidden", "true");
    expect(avatar).toHaveAttribute("alt", "");
    expect(avatar.className).toContain("size-9");
    expect(avatar.className).not.toMatch(/\b(?:border|rounded|shadow|bg-)/);
  });

  it("is drawn in black and the site's blues only, with nothing off the canvas", () => {
    const svg = publicSvg("chat-avatar.svg");
    const colors = new Set(svg.toLowerCase().match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/g));
    expect([...colors].sort()).toEqual(["#000000", "#0071bc", "#39a8ff"]);
    expect(svg).not.toMatch(/white|grey|gray|<rect/i);
    // The main logo is a different image (white face, grey bands).
    expect(publicSvg("logo.svg")).toMatch(/#feffff|#ffffff/i);
  });
});
