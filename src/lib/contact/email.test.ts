import { describe, expect, it } from "vitest";
import { buildContactEmail } from "./email";

describe("buildContactEmail", () => {
  it("builds the subject, a plain-text body and the Reply-To", () => {
    const email = buildContactEmail({
      name: "Ada Lovelace",
      email: "ada@example.com",
      reason: "job",
      message: "Hello there,\nlet's talk.",
    });
    expect(email.subject).toBe("Portfolio contact: Ada Lovelace");
    expect(email.replyTo).toBe("ada@example.com");
    expect(email.text).toBe(
      [
        "New message from the portfolio contact form.",
        "",
        "Name: Ada Lovelace",
        "Email: ada@example.com",
        "Reason: Job opportunity",
        "",
        "Message:",
        "Hello there,",
        "let's talk.",
        "",
      ].join("\n"),
    );
    expect(email).not.toHaveProperty("html");
  });

  it("says when no reason was given and keeps markup as literal text", () => {
    const email = buildContactEmail({
      name: "<b>Eve</b>",
      email: "eve@example.com",
      reason: undefined,
      message: "<script>alert('x')</script> & more",
    });
    expect(email.text).toContain("Reason: Not given");
    expect(email.text).toContain("<script>alert('x')</script> & more");
    expect(email.subject).toBe("Portfolio contact: <b>Eve</b>");
  });
});
