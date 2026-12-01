import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { MediaItem } from "@/lib/schemas";
import { ProjectMedia } from "./ProjectMedia";

const EMBED: MediaItem = {
  type: "embed",
  provider: "lucid",
  src: "https://lucid.app/documents/embedded/b5ca0cb0-a879-4c4e-862a-c267f6217b30",
  openUrl: "https://lucid.app/lucidchart/b5ca0cb0-a879-4c4e-862a-c267f6217b30/view",
  title: "Reference architecture diagram",
  caption: "Reference architecture, my redesign",
};

const IMAGE: MediaItem = {
  type: "image",
  src: "/images/projects/fixture/screen.png",
  alt: "The workflow editor with three connected steps",
  width: 1600,
  height: 900,
  caption: "The visual workflow editor",
};

describe("ProjectMedia", () => {
  it("renders nothing for an empty list", () => {
    const { container } = render(<ProjectMedia slug="x" items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is a section labelled by a heading whose id is unique to the project", () => {
    render(<ProjectMedia slug="alpha" items={[IMAGE]} />);
    const section = screen.getByRole("region", { name: "Media" });
    expect(screen.getByRole("heading", { level: 2, name: "Media" })).toHaveAttribute(
      "id",
      "project-media-alpha",
    );
    expect(within(section).getAllByRole("listitem")).toHaveLength(1);
  });

  it("captions an image, gives it alt text and links to the full-size file", () => {
    render(<ProjectMedia slug="alpha" items={[IMAGE]} />);
    const figure = screen.getByRole("figure", { name: IMAGE.caption });
    expect(within(figure).getByRole("img", { name: IMAGE.alt })).toBeInTheDocument();
    const link = within(figure).getByRole("link", { name: /^View full size.*opens in a new tab/ });
    expect(link).toHaveAttribute("href", IMAGE.src);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("captions an embed, says it comes from Lucid and links to the full viewer", () => {
    render(<ProjectMedia slug="alpha" items={[EMBED]} />);
    const figure = screen.getByRole("figure", { name: EMBED.caption });
    expect(within(figure).getByText("Interactive viewer provided by Lucid.")).toBeInTheDocument();
    expect(
      within(figure).getByRole("button", { name: "Load interactive diagram" }),
    ).toBeInTheDocument();
    const link = within(figure).getByRole("link", { name: /^Open in Lucid.*opens in a new tab/ });
    expect(link).toHaveAttribute("href", EMBED.openUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(figure.querySelector("iframe")).toBeNull();
  });

  it("keeps the items in order", () => {
    render(<ProjectMedia slug="alpha" items={[IMAGE, EMBED]} />);
    expect(screen.getAllByTestId("project-media-item").map((el) => el.dataset.mediaType)).toEqual([
      "image",
      "embed",
    ]);
  });

  it("gives every caption and heading an id unique across two mounted project pages", () => {
    render(
      <>
        <ProjectMedia slug="alpha" items={[IMAGE, EMBED]} />
        <ProjectMedia slug="beta" items={[IMAGE, EMBED]} />
      </>,
    );
    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    const figures = screen.getAllByTestId("project-media-item");
    expect(figures.map((figure) => figure.getAttribute("aria-labelledby"))).toEqual([
      "project-media-alpha-0-caption",
      "project-media-alpha-1-caption",
      "project-media-beta-0-caption",
      "project-media-beta-1-caption",
    ]);
    for (const figure of figures) {
      expect(document.getElementById(figure.getAttribute("aria-labelledby")!)).toBeInTheDocument();
    }
  });
});
