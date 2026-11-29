import { describe, expect, it } from "vitest";
import { HONEYPOT_FIELD } from "./schema";
import { isHoneypotFilled } from "./spam";

/** Form data with the given entries. */
function form(entries: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("isHoneypotFilled", () => {
  it("uses a meaningless field name that autofill leaves alone", () => {
    expect(HONEYPOT_FIELD).toBe("hp_extra");
    expect(HONEYPOT_FIELD).not.toMatch(/name|mail|url|web|site|phone|address|company/i);
  });

  it("is false when the honeypot is missing or blank", () => {
    expect(isHoneypotFilled(form({}))).toBe(false);
    expect(isHoneypotFilled(form({ [HONEYPOT_FIELD]: "" }))).toBe(false);
    expect(isHoneypotFilled(form({ [HONEYPOT_FIELD]: "   " }))).toBe(false);
  });

  it("is true when a bot fills it", () => {
    expect(isHoneypotFilled(form({ [HONEYPOT_FIELD]: "https://spam.example" }))).toBe(true);
  });
});
