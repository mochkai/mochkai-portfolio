import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MediaEmbed } from "@/lib/schemas";
import { MediaEmbedFrame } from "./MediaEmbedFrame";

const ITEM: MediaEmbed = {
  type: "embed",
  provider: "lucid",
  src: "https://lucid.app/documents/embedded/b5ca0cb0-a879-4c4e-862a-c267f6217b30",
  openUrl: "https://lucid.app/lucidchart/b5ca0cb0-a879-4c4e-862a-c267f6217b30/view",
  title: "Reference architecture diagram",
  caption: "Reference architecture",
};

describe("MediaEmbedFrame", () => {
  it("server-renders the facade and no iframe", () => {
    const html = renderToString(<MediaEmbedFrame item={ITEM} />);
    expect(html).not.toContain("<iframe");
    expect(html).not.toContain("lucid.app");
    expect(html).toContain("Load interactive diagram");
  });

  it("shows a keyboard-operable load button that names the provider", () => {
    render(<MediaEmbedFrame item={ITEM} />);
    const button = screen.getByRole("button", { name: "Load interactive diagram" });
    expect(button).toHaveAttribute("type", "button");
    expect(button).toHaveClass("min-h-11");
    expect(button).toHaveAccessibleDescription("The diagram loads from Lucid only when you ask.");
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("loads the titled iframe only when the visitor presses the button, and focuses it", async () => {
    const user = userEvent.setup();
    render(<MediaEmbedFrame item={ITEM} />);
    await user.tab();
    expect(screen.getByRole("button", { name: "Load interactive diagram" })).toHaveFocus();
    await user.keyboard("{Enter}");

    const frame = screen.getByTitle(ITEM.title);
    expect(frame.tagName).toBe("IFRAME");
    expect(frame).toHaveAttribute("src", ITEM.src);
    expect(frame).toHaveAttribute("sandbox", expect.stringContaining("allow-scripts"));
    expect(frame).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Load interactive diagram" })).toBeNull();
  });

  it("gives each instance its own description id", () => {
    render(
      <>
        <MediaEmbedFrame item={ITEM} />
        <MediaEmbedFrame item={ITEM} />
      </>,
    );
    const ids = screen
      .getAllByRole("button", { name: "Load interactive diagram" })
      .map((button) => button.getAttribute("aria-describedby"));
    expect(new Set(ids).size).toBe(2);
  });

  it("keeps every transition under motion-safe", () => {
    render(<MediaEmbedFrame item={ITEM} />);
    const classes = screen.getByRole("button").getAttribute("class")?.split(/\s+/) ?? [];
    for (const name of classes.filter((c) => /transition|duration|animate|translate/.test(c))) {
      expect(name).toMatch(/^motion-(safe|reduce):/);
    }
  });
});
