import { describe, expect, it } from "vitest";
import projects from "@/data/projects.json";
import {
  lucidEmbedUrlSchema,
  lucidLinkSchema,
  mediaImageSrcSchema,
  projectSchema,
} from "@/lib/schemas";

/**
 * Tester-added adversarial cases for the #43 media schema: URL tricks that a naive allow-list
 * might let through, and a check that the shipped data parses.
 */

const DOC = "b5ca0cb0-a879-4c4e-862a-c267f6217b30";

describe("lucidEmbedUrlSchema (adversarial)", () => {
  it.each([
    `https://lucid.app/documents/embedded/${DOC}\n`,
    `https://lucid.app/documents/embedded/${DOC}/`,
    `https://lucid.app/documents/embedded/${DOC}/../../x`,
    `https://lucid.app/documents/embedded/${DOC}#x`,
    `https://lucid.app/documents/embedded/${DOC}?x=1`,
    `https://LUCID.APP/documents/embedded/${DOC}`,
    `https://lucid.app./documents/embedded/${DOC}`,
    `https://www.lucid.app/documents/embedded/${DOC}`,
    `https://lucid.app/documents/embedded/not-a-uuid`,
    ` https://lucid.app/documents/embedded/${DOC}`,
    `HTTPS://lucid.app/documents/embedded/${DOC}`,
    `https://lucidXapp/documents/embedded/${DOC}`,
  ])("rejects %j", (value) => {
    expect(lucidEmbedUrlSchema.safeParse(value).success).toBe(false);
  });
});

describe("lucidLinkSchema (adversarial)", () => {
  it.each([
    "http://lucid.app/x",
    "https://lucidXapp/x",
    "https://lucid.app.evil.example/x",
    "https://lucid.app/ x",
    "javascript://lucid.app/%0aalert(1)",
    "https://lucid.app\\@evil.example/",
  ])("rejects %j", (value) => {
    expect(lucidLinkSchema.safeParse(value).success).toBe(false);
  });
});

describe("mediaImageSrcSchema (adversarial)", () => {
  it.each([
    "/images/%2e%2e/api/profile",
    "/images/.%2e/api/profile",
    "/images/a.png#x",
    "/images/a.png\n",
    "/images/./../x.png",
    "/images/a\\..\\..\\x.png",
    "/imagesx/a.png",
    "/IMAGES/a.png",
    "javascript:alert(1)",
    "/images/a b.png",
  ])("rejects %j", (value) => {
    expect(mediaImageSrcSchema.safeParse(value).success).toBe(false);
  });

  it.each(["/images/projects/a-b/c_d.v2.png", "/images/x.svg"])("accepts %j", (value) => {
    expect(mediaImageSrcSchema.safeParse(value).success).toBe(true);
  });
});

describe("shipped project data", () => {
  it("parses, and only the two expected projects carry media", () => {
    const withMedia = projects
      .map((p) => projectSchema.parse(p))
      .filter((p) => p.media)
      .map((p) => p.slug)
      .sort();
    expect(withMedia).toEqual(["ai-integration-builder", "serverless-integration-platform"]);
  });
});
