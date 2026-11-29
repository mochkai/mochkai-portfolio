import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resend = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("resend", () => ({
  Resend: class {
    emails = { send: resend.send };
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }),
}));

/** A valid submission without a form token (as a no-JavaScript post sends it). */
function form(): FormData {
  const data = new FormData();
  data.set("name", "Ada");
  data.set("email", "ada@example.com");
  data.set("message", "Hello, I would like to discuss a role.");
  data.set("hp_extra", "");
  return data;
}

/** Imports a fresh action module so the cached server config re-reads the stubbed env. */
async function loadAction() {
  vi.resetModules();
  return (await import("./actions")).sendContactMessage;
}

describe("sendContactMessage", () => {
  beforeEach(() => {
    resend.send.mockReset();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reports not-configured and never calls Resend when the env is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("CONTACT_TO_EMAIL", "");
    vi.stubEnv("CONTACT_FROM_EMAIL", "");
    const action = await loadAction();
    const { INITIAL_CONTACT_STATE } = await import("@/lib/contact/schema");
    const state = await action(INITIAL_CONTACT_STATE, form());
    expect(state.status).toBe("not-configured");
    expect(resend.send).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("missing RESEND_API_KEY, CONTACT_TO_EMAIL, CONTACT_FROM_EMAIL"),
    );
  });

  it("sends through Resend (mocked) to the server-only recipient when configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("CONTACT_TO_EMAIL", "owner@example.com");
    vi.stubEnv("CONTACT_FROM_EMAIL", "Portfolio <hello@example.com>");
    resend.send.mockResolvedValue({ data: { id: "email_1" }, error: null });
    const action = await loadAction();
    const { INITIAL_CONTACT_STATE } = await import("@/lib/contact/schema");
    const state = await action(INITIAL_CONTACT_STATE, form());
    expect(state.status).toBe("sent");
    expect(resend.send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "owner@example.com",
        from: "Portfolio <hello@example.com>",
        replyTo: "ada@example.com",
        subject: "Portfolio contact: Ada",
      }),
    );
    // The recipient never comes back to the client.
    expect(JSON.stringify(state)).not.toContain("owner@example.com");
  });

  it("issues a verifiable signed token only when mail is configured", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.resetModules();
    const unconfigured = await import("./actions");
    expect(await unconfigured.issueContactFormToken()).toBeNull();

    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("CONTACT_TO_EMAIL", "owner@example.com");
    vi.stubEnv("CONTACT_FROM_EMAIL", "hello@example.com");
    vi.resetModules();
    const { issueContactFormToken } = await import("./actions");
    const { deriveTokenKey, verifyFormToken, MIN_SUBMIT_MS } =
      await import("@/lib/contact/form-token");
    const token = await issueContactFormToken();
    expect(token).toMatch(/^v1\.\d+\./);
    const key = deriveTokenKey("re_test");
    expect(verifyFormToken(token!, key, Date.now())).toBe("too-fast");
    expect(verifyFormToken(token!, key, Date.now() + MIN_SUBMIT_MS + 10)).toBe("valid");
  });
});
