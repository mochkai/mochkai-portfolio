// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import projects from "../../src/data/projects.json";
import { projectListSchema } from "../../src/lib/schemas";

/** The `public/` file behind a site path. */
function publicFile(path: string): string {
  return fileURLToPath(new URL(`../../public${path}`, import.meta.url));
}

/** A PNG's pixel size, from its IHDR chunk. */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString("ascii")).toBe("PNG");
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("bundled project media", () => {
  const images = projectListSchema
    .parse(projects)
    .flatMap((project) => project.media ?? [])
    .filter((item) => item.type === "image");

  it("has images", () => {
    expect(images.length).toBeGreaterThan(0);
  });

  it.each(images.map((item) => [item.src, item] as const))(
    "%s exists and its width and height match the file",
    (src, item) => {
      const bytes = readFileSync(publicFile(src));
      if (src.endsWith(".png"))
        expect(pngSize(bytes)).toEqual({ width: item.width, height: item.height });
    },
  );
});
