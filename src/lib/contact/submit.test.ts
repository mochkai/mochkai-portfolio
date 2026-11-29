import { describe, expect, it, vi } from "vitest";
import type { ContactMailConfig } from "@/lib/config/server";
import { MAX_TOKEN_AGE_MS, deriveTokenKey, signFormToken } from "./form-token";
import type { ContactLimiters } from "./limiter";
import { createRateLimiter } from "./rate-limit";
import type { ContactEmailSender } from "./resend-sender";
import { EMPTY_VALUES, HONEYPOT_FIELD, STATUS_MESSAGES, TOKEN_FIELD } from "./schema";
import { submitContactMessage, type SubmitContactDeps } from "./submit";

const NOW = 1_800_000_000_000;
const CONFIGURED: ContactMailConfig = {
  configured: true,
  apiKey: "re_test",
  to: "owner@example.com",
  from: "Portfolio <hello@example.com>",
};
const KEY = deriveTokenKey("re_test");
const VALUES = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  reason: "project",
  message: "I have a project I would like to discuss with you.",
};

/** A valid token for a form rendered `ageMs` ago. */
function token(ageMs = 10_000): string {
  return signFormToken(NOW - ageMs, KEY);
}

/**
 * A valid submission with a 10 s old token, with optional overrides. Pass `null` for a field
 * to leave it out (for example the token, as a no-JavaScript post would).
 */
function form(overrides: Record<string, string | null> = {}): FormData {
  const data = new FormData();
  const entries = { ...VALUES, [HONEYPOT_FIELD]: "", [TOKEN_FIELD]: token(), ...overrides };
  for (const [key, value] of Object.entries(entries)) if (value !== null) data.set(key, value);
  return data;
}

/** Fresh limiters with small limits so tests can reach them. */
function limiters(): ContactLimiters {
  return {
    perIp: createRateLimiter({ limit: 3, windowMs: 60_000 }),
    noToken: createRateLimiter({ limit: 1, windowMs: 60_000 }),
    global: createRateLimiter({ limit: 5, windowMs: 60_000 }),
  };
}

/** Dependencies with a mocked sender and logger. */
function deps(overrides: Partial<SubmitContactDeps> = {}) {
  const send = vi.fn<ContactEmailSender>().mockResolvedValue({ ok: true, id: "email_1" });
  const createSender = vi.fn(() => send);
  const logger = { warn: vi.fn(), error: vi.fn() };
  const all: SubmitContactDeps = {
    mail: CONFIGURED,
    createSender,
    limiters: limiters(),
    clientKey: "203.0.113.7",
    now: NOW,
    logger,
    ...overrides,
  };
  return { all, send, createSender, logger };
}

describe("submitContactMessage", () => {
  it("sends a valid message with a valid token and clears the form", async () => {
    const { all, send, createSender } = deps();
    const state = await submitContactMessage(form(), all);
    expect(state).toEqual({
      status: "sent",
      message: STATUS_MESSAGES.sent,
      fieldErrors: {},
      values: EMPTY_VALUES,
    });
    expect(createSender).toHaveBeenCalledWith(CONFIGURED);
    expect(send).toHaveBeenCalledWith({
      subject: "Portfolio contact: Ada Lovelace",
      replyTo: "ada@example.com",
      text: expect.stringContaining("Reason: Freelance or project work"),
    });
  });

  it("does not send when mail is not configured, logs only the missing names, and keeps the text", async () => {
    const { all, send, logger } = deps({
      mail: { configured: false, missing: ["RESEND_API_KEY", "CONTACT_TO_EMAIL"] },
    });
    const state = await submitContactMessage(form({ [TOKEN_FIELD]: null }), all);
    expect(state.status).toBe("not-configured");
    expect(state.message).toMatch(/Messages aren't set up yet/);
    expect(state.message).not.toMatch(/message sent/i);
    expect(state.values).toEqual(VALUES);
    expect(send).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    const notice = String(logger.warn.mock.calls[0][0]);
    expect(notice).toContain("RESEND_API_KEY, CONTACT_TO_EMAIL");
    // Redacted: no visitor data in the log.
    for (const value of Object.values(VALUES)) expect(notice).not.toContain(value);
  });

  it("reports a provider error as failed, logging only the error name", async () => {
    const { all, send, logger } = deps();
    send.mockResolvedValue({ ok: false, reason: "validation_error" });
    const state = await submitContactMessage(form(), all);
    expect(state.status).toBe("failed");
    expect(state.values).toEqual(VALUES);
    expect(String(logger.error.mock.calls[0][0])).toContain("validation_error");
    expect(String(logger.error.mock.calls[0][0])).not.toContain(VALUES.email);
  });

  it("gives a filled honeypot a fake success and sends nothing", async () => {
    const { all, send } = deps();
    const state = await submitContactMessage(form({ [HONEYPOT_FIELD]: "x" }), all);
    expect(state.status).toBe("sent");
    expect(send).not.toHaveBeenCalled();
  });

  it("returns per-field errors for invalid input and sends nothing", async () => {
    const { all, send } = deps();
    const state = await submitContactMessage(form({ email: "nope", message: "short" }), all);
    expect(state.status).toBe("invalid");
    expect(state.fieldErrors).toEqual({
      email: "Enter an email address like name@example.com.",
      message: "Write at least 20 characters.",
    });
    expect(state.values.email).toBe("nope");
    expect(send).not.toHaveBeenCalled();
  });

  describe("form token", () => {
    it("refuses a valid token submitted too fast", async () => {
      const { all, send } = deps();
      const state = await submitContactMessage(form({ [TOKEN_FIELD]: token(500) }), all);
      expect(state.status).toBe("too-fast");
      expect(state.values).toEqual(VALUES);
      expect(send).not.toHaveBeenCalled();
    });

    it("reports an expired token and asks the visitor to send again", async () => {
      const { all, send } = deps();
      const old = token(MAX_TOKEN_AGE_MS + 1);
      const state = await submitContactMessage(form({ [TOKEN_FIELD]: old }), all);
      expect(state.status).toBe("expired");
      expect(state.message).toMatch(/send it again/);
      expect(send).not.toHaveBeenCalled();
    });

    it("gives a forged token a real error (not a fake success) and logs a redacted reason", async () => {
      const { all, send, logger } = deps();
      const signature = token().split(".")[2];
      const forged = `v1.${NOW - 60_000}.${signature}`;
      const state = await submitContactMessage(form({ [TOKEN_FIELD]: forged }), all);
      expect(state.status).toBe("invalid-token");
      expect(state.message).toMatch(/couldn't be verified.*send it again/);
      expect(send).not.toHaveBeenCalled();
      const notice = String(logger.warn.mock.calls[0][0]);
      expect(notice).toContain("form token failed verification");
      expect(notice).not.toContain(forged);
      expect(notice).not.toContain(VALUES.email);
    });

    it("rejects a token signed with another key", async () => {
      const { all } = deps();
      const other = signFormToken(NOW - 60_000, deriveTokenKey("re_attacker"));
      const state = await submitContactMessage(form({ [TOKEN_FIELD]: other }), all);
      expect(state.status).toBe("invalid-token");
    });

    it("treats a missing token as a no-JavaScript post: sent, under the stricter limit", async () => {
      const { all, send } = deps();
      const first = await submitContactMessage(form({ [TOKEN_FIELD]: null }), all);
      expect(first.status).toBe("sent");
      expect(send).toHaveBeenCalledTimes(1);
      // The no-token limit (1 here) is reached; a tokened submit still has its own budget.
      const second = await submitContactMessage(form({ [TOKEN_FIELD]: "" }), all);
      expect(second.status).toBe("rate-limited");
      const tokened = await submitContactMessage(form(), all);
      expect(tokened.status).toBe("sent");
    });

    it("still applies the honeypot to a submission without a token", async () => {
      const { all, send } = deps();
      const state = await submitContactMessage(
        form({ [TOKEN_FIELD]: null, [HONEYPOT_FIELD]: "bot" }),
        all,
      );
      expect(state.status).toBe("sent");
      expect(send).not.toHaveBeenCalled();
    });
  });

  describe("rate limits", () => {
    it("limits real send attempts per client", async () => {
      const { all, send } = deps();
      for (let i = 0; i < 3; i++) await submitContactMessage(form(), all);
      const fourth = await submitContactMessage(form(), all);
      expect(fourth.status).toBe("rate-limited");
      expect(send).toHaveBeenCalledTimes(3);
      // Another client still has its own budget.
      const other = await submitContactMessage(form(), { ...all, clientKey: "198.51.100.2" });
      expect(other.status).toBe("sent");
    });

    it("caps sends globally across every client", async () => {
      const { all, send, logger } = deps();
      for (let i = 0; i < 5; i++) {
        const state = await submitContactMessage(form(), { ...all, clientKey: `10.0.0.${i}` });
        expect(state.status).toBe("sent");
      }
      const sixth = await submitContactMessage(form(), { ...all, clientKey: "10.0.0.99" });
      expect(sixth.status).toBe("rate-limited");
      expect(send).toHaveBeenCalledTimes(5);
      expect(String(logger.warn.mock.calls.at(-1)?.[0])).toContain("global hourly send cap");
    });

    it("does not spend a limit on invalid, unconfigured or bad-token submissions", async () => {
      const { all } = deps();
      const unconfigured: SubmitContactDeps = { ...all, mail: { configured: false, missing: [] } };
      for (let i = 0; i < 5; i++) {
        await submitContactMessage(form(), unconfigured);
        await submitContactMessage(form({ email: "bad" }), all);
        await submitContactMessage(form({ [TOKEN_FIELD]: "garbage" }), all);
        await submitContactMessage(form({ [TOKEN_FIELD]: token(100) }), all);
      }
      expect((await submitContactMessage(form(), all)).status).toBe("sent");
    });
  });
});
