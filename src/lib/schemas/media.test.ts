import { describe, expect, it } from "vitest";
import { makeProject } from "../../../tests/fixtures";
import {
  lucidEmbedUrlSchema,
  lucidLinkSchema,
  mediaImageSrcSchema,
  mediaItemSchema,
  projectSchema,
} from "./index";

const DOC = "b5ca0cb0-a879-4c4e-862a-c267f6217b30";
const EMBED = `https://lucid.app/documents/embedded/${DOC}`;
const OPEN = `https://lucid.app/lucidchart/${DOC}/view`;

/** A valid embed item, with any field overridden. */
function embed(overrides: Record<string, unknown> = {}) {
  return {
    type: "embed",
    provider: "lucid",
    src: EMBED,
    openUrl: OPEN,
    title: "Architecture diagram",
    caption: "Reference architecture",
    ...overrides,
  };
}

/** A valid image item, with any field overridden. */
function image(overrides: Record<string, unknown> = {}) {
  return {
    type: "image",
    src: "/images/projects/x/screen.png",
    alt: "The builder's canvas with three connected steps",
    width: 1600,
    height: 900,
    caption: "The visual workflow editor",
    ...overrides,
  };
}

const HOSTILE = [
  "javascript:alert(1)",
  "JAVASCRIPT:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "file:///etc/passwd",
];

describe("lucidEmbedUrlSchema", () => {
  it("accepts Lucid's embedded viewer for one document", () => {
    expect(lucidEmbedUrlSchema.safeParse(EMBED).success).toBe(true);
  });

  it.each([
    ...HOSTILE,
    `http://lucid.app/documents/embedded/${DOC}`,
    `https://evil.example/documents/embedded/${DOC}`,
    `https://lucid.app.evil.example/documents/embedded/${DOC}`,
    `https://www.lucid.app/documents/embedded/${DOC}`,
    `https://lucid.app@evil.example/documents/embedded/${DOC}`,
    `https://lucid.app:8443/documents/embedded/${DOC}`,
    `//lucid.app/documents/embedded/${DOC}`,
    `https://lucid.app/lucidchart/${DOC}/view`,
    `https://lucid.app/documents/embedded/${DOC}?x=1`,
    `https://lucid.app/documents/embedded/${DOC}#x`,
    `https://lucid.app/documents/embedded/not-a-uuid`,
    ` ${EMBED}`,
  ])("rejects %s", (value) => {
    expect(lucidEmbedUrlSchema.safeParse(value).success).toBe(false);
  });
});

describe("lucidLinkSchema", () => {
  it.each([OPEN, "https://lucid.app/", `https://lucid.app/lucidchart/${DOC}/view?page=0`])(
    "accepts %s",
    (value) => {
      expect(lucidLinkSchema.safeParse(value).success).toBe(true);
    },
  );

  it.each([
    ...HOSTILE,
    `http://lucid.app/lucidchart/${DOC}/view`,
    "https://evil.example/",
    "https://lucid.app.evil.example/",
    "https://lucid.app@evil.example/",
    "https://user@lucid.app/",
    "https://lucid.app:8443/",
    "https://lucid.app",
    "//lucid.app/",
  ])("rejects %s", (value) => {
    expect(lucidLinkSchema.safeParse(value).success).toBe(false);
  });
});

describe("mediaImageSrcSchema", () => {
  it("accepts local /images paths", () => {
    expect(mediaImageSrcSchema.safeParse("/images/projects/a/b.png").success).toBe(true);
  });

  it.each([
    ...HOSTILE,
    "https://cdn.example.com/a.png",
    "http://localhost/images/a.png",
    "//evil.example/images/a.png",
    "/\\evil.example/a.png",
    "/api/profile",
    "/images/../api/profile",
    "/images/a/../../x.png",
    "/images/a.png?x=1",
    "images/a.png",
    "/images/",
  ])("rejects %s", (value) => {
    expect(mediaImageSrcSchema.safeParse(value).success).toBe(false);
  });
});

describe("mediaItemSchema", () => {
  it("accepts an embed and an image", () => {
    expect(mediaItemSchema.safeParse(embed()).success).toBe(true);
    expect(mediaItemSchema.safeParse(image()).success).toBe(true);
  });

  it.each([
    [
      "an embed from another host",
      embed({ src: `https://evil.example/documents/embedded/${DOC}` }),
    ],
    ["an embed with a javascript: src", embed({ src: "javascript:alert(1)" })],
    ["an embed with an http src", embed({ src: `http://lucid.app/documents/embedded/${DOC}` })],
    ["an embed opening another host", embed({ openUrl: "https://evil.example/" })],
    ["an embed opening a javascript: URL", embed({ openUrl: "javascript:alert(1)" })],
    ["an embed from an unknown provider", embed({ provider: "figma" })],
    ["an embed with no title", embed({ title: " " })],
    ["an embed with no caption", embed({ caption: "" })],
    ["an image with no alt", image({ alt: undefined })],
    ["an image with blank alt", image({ alt: "  " })],
    ["an image with no caption", image({ caption: undefined })],
    ["a remote image", image({ src: "https://cdn.example.com/a.png" })],
    ["an image without a size", image({ width: undefined })],
    ["an image with a zero height", image({ height: 0 })],
    ["an unknown type", { ...image(), type: "video" }],
  ])("rejects %s", (_, value) => {
    expect(mediaItemSchema.safeParse(value).success).toBe(false);
  });
});

describe("project media", () => {
  it("is optional and, when set, a non-empty list", () => {
    expect(projectSchema.safeParse(makeProject()).success).toBe(true);
    expect(projectSchema.safeParse({ ...makeProject(), media: [embed(), image()] }).success).toBe(
      true,
    );
    expect(projectSchema.safeParse({ ...makeProject(), media: [] }).success).toBe(false);
    expect(
      projectSchema.safeParse({ ...makeProject(), media: [embed({ src: "https://x.example/" })] })
        .success,
    ).toBe(false);
  });
});

describe("media descriptions", () => {
  it("accepts plain-text paragraphs on images and embeds", () => {
    const description = ["What the diagram shows.", "How the pieces fit: A -> B, x < y."];
    expect(mediaItemSchema.safeParse(image({ description })).success).toBe(true);
    expect(mediaItemSchema.safeParse(embed({ description })).success).toBe(true);
  });

  it.each([
    ["an empty list", []],
    ["a blank paragraph", ["  "]],
    ["a paragraph that is not a string", [42]],
    ["a string instead of a list", "One paragraph"],
    ["an HTML tag", ["See <b>this</b>."]],
    ["a script tag", ["<script>alert(1)</script>"]],
    ["an HTML comment", ["<!-- hidden -->"]],
    ["a paragraph that is too long", ["x".repeat(1201)]],
    ["too many paragraphs", Array.from({ length: 9 }, () => "A paragraph.")],
  ])("rejects %s", (_, description) => {
    expect(mediaItemSchema.safeParse(image({ description })).success).toBe(false);
    expect(mediaItemSchema.safeParse(embed({ description })).success).toBe(false);
  });
});
