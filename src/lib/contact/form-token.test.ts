import { describe, expect, it } from "vitest";
import {
  MAX_TOKEN_AGE_MS,
  MIN_SUBMIT_MS,
  deriveTokenKey,
  signFormToken,
  verifyFormToken,
} from "./form-token";

const NOW = 1_800_000_000_000;
const KEY = deriveTokenKey("re_test_key");

describe("form tokens", () => {
  it("derives a stable key from the API key, different per API key", () => {
    expect(deriveTokenKey("re_test_key").equals(KEY)).toBe(true);
    expect(deriveTokenKey("re_other").equals(KEY)).toBe(false);
    expect(KEY.toString("hex")).not.toContain("re_test_key");
  });

  it("signs the render time as v1.<issuedAt>.<signature>", () => {
    expect(signFormToken(NOW, KEY)).toMatch(/^v1\.1800000000000\.[A-Za-z0-9_-]{43}$/);
  });

  it("accepts a valid token after the minimum time and before the maximum age", () => {
    expect(verifyFormToken(signFormToken(NOW - MIN_SUBMIT_MS, KEY), KEY, NOW)).toBe("valid");
    expect(verifyFormToken(signFormToken(NOW - MAX_TOKEN_AGE_MS, KEY), KEY, NOW)).toBe("valid");
  });

  it("flags a valid token submitted too fast", () => {
    expect(verifyFormToken(signFormToken(NOW - MIN_SUBMIT_MS + 1, KEY), KEY, NOW)).toBe("too-fast");
  });

  it("flags an expired token", () => {
    expect(verifyFormToken(signFormToken(NOW - MAX_TOKEN_AGE_MS - 1, KEY), KEY, NOW)).toBe(
      "expired",
    );
  });

  it("rejects a forged timestamp (an old time with a copied signature)", () => {
    const real = signFormToken(NOW - 1000, KEY);
    const signature = real.split(".")[2];
    expect(verifyFormToken(`v1.${NOW - 60_000}.${signature}`, KEY, NOW)).toBe("invalid");
  });

  it("rejects a token signed with another key", () => {
    const other = signFormToken(NOW - 60_000, deriveTokenKey("re_attacker"));
    expect(verifyFormToken(other, KEY, NOW)).toBe("invalid");
  });

  it.each([
    "",
    "garbage",
    `v2.${NOW}.${"a".repeat(43)}`,
    `v1.${NOW}.short`,
    `v1.-5.${"a".repeat(43)}`,
    `v1.${NOW}.${"a".repeat(43)}.extra`,
  ])("rejects the malformed token %j", (token) => {
    expect(verifyFormToken(token, KEY, NOW)).toBe("invalid");
  });

  it("rejects a token issued in the future", () => {
    expect(verifyFormToken(signFormToken(NOW + 60_000, KEY), KEY, NOW)).toBe("invalid");
  });
});
