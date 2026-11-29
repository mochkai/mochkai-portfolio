import { describe, expect, it } from "vitest";
import {
  CONTACT_LIMITS,
  EMPTY_VALUES,
  cleanText,
  readContactValues,
  validateContact,
  type ContactValues,
} from "./schema";

/** Valid values with optional overrides. */
function values(overrides: Partial<ContactValues> = {}): ContactValues {
  return {
    name: "Ada Lovelace",
    email: "ada@example.com",
    reason: "",
    message: "I would love to talk about a role on our team.",
    ...overrides,
  };
}

describe("validateContact", () => {
  it("accepts a valid message, trims it and drops an empty reason", () => {
    const result = validateContact(values({ name: "  Ada  ", email: " ada@example.com " }));
    expect(result).toEqual({
      success: true,
      data: {
        name: "Ada",
        email: "ada@example.com",
        reason: undefined,
        message: "I would love to talk about a role on our team.",
      },
    });
  });

  it("accepts a known reason", () => {
    const result = validateContact(values({ reason: "job" }));
    expect(result.success && result.data.reason).toBe("job");
  });

  it("requires name, email and message, with one message per field", () => {
    const result = validateContact(EMPTY_VALUES);
    expect(result).toEqual({
      success: false,
      fieldErrors: {
        name: "Enter your name.",
        email: "Enter your email address.",
        message: "Enter a message.",
      },
    });
  });

  it("treats whitespace-only fields as empty", () => {
    const result = validateContact(values({ name: "   ", message: " \n\t " }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.fieldErrors.name).toBe("Enter your name.");
      expect(result.fieldErrors.message).toBe("Enter a message.");
    }
  });

  it.each(["ada", "ada@", "@example.com", "ada@example", "a b@example.com"])(
    "rejects the invalid email %j",
    (email) => {
      const result = validateContact(values({ email }));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.fieldErrors).toEqual({
          email: "Enter an email address like name@example.com.",
        });
      }
    },
  );

  it("enforces the message length limits", () => {
    const short = validateContact(values({ message: "x".repeat(CONTACT_LIMITS.messageMin - 1) }));
    expect(short.success === false && short.fieldErrors.message).toBe(
      `Write at least ${CONTACT_LIMITS.messageMin} characters.`,
    );
    const long = validateContact(values({ message: "x".repeat(CONTACT_LIMITS.messageMax + 1) }));
    expect(long.success === false && long.fieldErrors.message).toBe(
      "Keep it under 2,000 characters.",
    );
    expect(
      validateContact(values({ message: "x".repeat(CONTACT_LIMITS.messageMax) })).success,
    ).toBe(true);
  });

  it("limits the name length", () => {
    const result = validateContact(values({ name: "a".repeat(CONTACT_LIMITS.nameMax + 1) }));
    expect(result.success === false && result.fieldErrors.name).toBe(
      `Use ${CONTACT_LIMITS.nameMax} characters or fewer.`,
    );
  });

  it("rejects an unknown reason", () => {
    const result = validateContact(values({ reason: "spam" }));
    expect(result.success === false && result.fieldErrors.reason).toBe(
      "Choose a reason from the list.",
    );
  });

  it("flattens newlines and control characters out of the name (no header or subject breaks)", () => {
    const result = validateContact(values({ name: "Ada\r\nBcc: evil@example.com\u0000" }));
    expect(result.success && result.data.name).toBe("Ada Bcc: evil@example.com");
  });
});

describe("cleanText", () => {
  it("keeps newlines and tabs in multiline text, normalising CRLF and dropping control characters", () => {
    expect(cleanText("  Hi\r\nthere\r\tok\u0007  ", true)).toBe("Hi\nthere\n\tok");
  });

  it("strips C1 control characters too", () => {
    expect(cleanText("a\u0085b\u009bc\u0080", true)).toBe("abc");
    expect(cleanText("Ada\u0085Lovelace")).toBe("Ada Lovelace");
  });

  it("keeps markup as plain text", () => {
    expect(cleanText("<script>alert(1)</script>", true)).toBe("<script>alert(1)</script>");
  });
});

describe("readContactValues", () => {
  it("reads every visible field and turns missing or file entries into empty strings", () => {
    const form = new FormData();
    form.set("name", "Ada");
    form.set("message", new Blob(["x"]));
    expect(readContactValues(form)).toEqual({ name: "Ada", email: "", reason: "", message: "" });
  });
});
