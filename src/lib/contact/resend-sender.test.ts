import { beforeEach, describe, expect, it, vi } from "vitest";

const resend = vi.hoisted(() => ({ send: vi.fn(), apiKey: "" }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resend.send };
    constructor(apiKey: string) {
      resend.apiKey = apiKey;
    }
  },
}));

import { createResendSender } from "./resend-sender";

const OPTIONS = { apiKey: "re_test", to: "owner@example.com", from: "hello@example.com" };
const EMAIL = { subject: "Portfolio contact: Ada", text: "Hi", replyTo: "ada@example.com" };

describe("createResendSender", () => {
  beforeEach(() => {
    resend.send.mockReset();
  });

  it("sends a plain-text email to the owner with Reply-To set to the visitor", async () => {
    resend.send.mockResolvedValue({ data: { id: "email_1" }, error: null });
    await expect(createResendSender(OPTIONS)(EMAIL)).resolves.toEqual({ ok: true, id: "email_1" });
    expect(resend.apiKey).toBe("re_test");
    expect(resend.send).toHaveBeenCalledWith({
      from: "hello@example.com",
      to: "owner@example.com",
      replyTo: "ada@example.com",
      subject: "Portfolio contact: Ada",
      text: "Hi",
    });
    expect(resend.send.mock.calls[0][0]).not.toHaveProperty("html");
  });

  it("reports a Resend error by name", async () => {
    resend.send.mockResolvedValue({
      data: null,
      error: { name: "rate_limit_exceeded", message: "Too many requests", statusCode: 429 },
    });
    await expect(createResendSender(OPTIONS)(EMAIL)).resolves.toEqual({
      ok: false,
      reason: "rate_limit_exceeded",
    });
  });

  it("reports a thrown error (network, timeout) instead of throwing", async () => {
    resend.send.mockRejectedValue(new TypeError("fetch failed"));
    await expect(createResendSender(OPTIONS)(EMAIL)).resolves.toEqual({
      ok: false,
      reason: "TypeError",
    });
  });
});
