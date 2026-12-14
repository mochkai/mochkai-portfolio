// @vitest-environment node
import { describe, expect, it } from "vitest";
import nextConfig from "../../next.config";

/** The security headers `next.config.ts` sends on every route, as a name → value map. */
async function securityHeaders(): Promise<Record<string, string>> {
  const rules = (await nextConfig.headers?.()) ?? [];
  const all = rules.find((rule) => rule.source === "/:path*");
  return Object.fromEntries((all?.headers ?? []).map(({ key, value }) => [key, value]));
}

describe("next.config security headers", () => {
  it("keeps frame-ancestors 'none' and allows frames from Lucid only", async () => {
    const csp = (await securityHeaders())["Content-Security-Policy"];
    const directives = csp.split(";").map((d) => d.trim());
    expect(directives).toEqual(["frame-ancestors 'none'", "frame-src https://lucid.app"]);
    // No default-src: frame-src stands alone, so nothing else becomes restricted.
    expect(csp).not.toMatch(/default-src|script-src|child-src/);
  });

  it("still forbids being framed in older browsers", async () => {
    expect((await securityHeaders())["X-Frame-Options"]).toBe("DENY");
  });
});

describe("next.config redirects", () => {
  it("sends the retired configuration framework page to the platform page (#87)", async () => {
    const rules = (await nextConfig.redirects?.()) ?? [];
    expect(rules).toContainEqual({
      source: "/projects/integration-config-framework",
      destination: "/projects/serverless-integration-platform",
      permanent: true,
    });
  });
});
