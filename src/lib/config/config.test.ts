import { afterEach, describe, expect, it, vi } from "vitest";
import { getContactMailConfig, isValidSender, parseServerConfig } from "./server";

describe("parseServerConfig", () => {
  it("applies defaults for an empty environment", () => {
    expect(parseServerConfig({})).toEqual({
      DATA_SOURCE: "json",
      CORS_ALLOWED_ORIGINS: [],
      CONTACT_TRUSTED_PROXY_HOPS: 1,
      CHAT_RATE_LIMIT_STORE: "auto",
    });
  });

  it("treats empty strings as unset", () => {
    const config = parseServerConfig({
      DATA_SOURCE: "",
      CORS_ALLOWED_ORIGINS: "",
      CONTENT_API_URL: "",
      CONTENT_API_TOKEN: "",
    });
    expect(config).toEqual({
      DATA_SOURCE: "json",
      CORS_ALLOWED_ORIGINS: [],
      CONTACT_TRUSTED_PROXY_HOPS: 1,
      CHAT_RATE_LIMIT_STORE: "auto",
    });
  });

  it("ignores undefined values and unrelated variables", () => {
    const config = parseServerConfig({ DATA_SOURCE: undefined, PATH: "/usr/bin", HOME: "/root" });
    expect(config).not.toHaveProperty("PATH");
    expect(config.DATA_SOURCE).toBe("json");
  });

  it("splits, trims and drops empty CORS origins", () => {
    const config = parseServerConfig({
      CORS_ALLOWED_ORIGINS: " https://a.example , ,https://b.example,, ",
    });
    expect(config.CORS_ALLOWED_ORIGINS).toEqual(["https://a.example", "https://b.example"]);
  });

  it("keeps a wildcard origin", () => {
    expect(parseServerConfig({ CORS_ALLOWED_ORIGINS: "*" }).CORS_ALLOWED_ORIGINS).toEqual(["*"]);
  });

  it("reads valid explicit values", () => {
    const config = parseServerConfig({
      DATA_SOURCE: "json",
      CONTENT_API_URL: "https://cms.example.com/api",
      CONTENT_API_TOKEN: "secret",
    });
    expect(config).toMatchObject({
      CONTENT_API_URL: "https://cms.example.com/api",
      CONTENT_API_TOKEN: "secret",
    });
  });

  it.each([
    ["DATA_SOURCE", "cms"],
    ["CONTENT_API_URL", "not-a-url"],
  ])("throws a readable error naming %s=%s", (key, value) => {
    expect(() => parseServerConfig({ [key]: value })).toThrow(
      new RegExp(`Invalid server environment variables[\\s\\S]*${key}`),
    );
  });

  it("ignores NODE_ENV, so non-standard values like staging do not fail parsing", () => {
    // Next.js and Node own NODE_ENV; the app config neither validates nor exposes it.
    const config = parseServerConfig({ NODE_ENV: "staging" });
    expect(config).not.toHaveProperty("NODE_ENV");
    expect(config.DATA_SOURCE).toBe("json");
  });

  it("lists every invalid variable in one error", () => {
    let message = "";
    try {
      parseServerConfig({ DATA_SOURCE: "cms", CONTENT_API_URL: "nope" });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("DATA_SOURCE");
    expect(message).toContain("CONTENT_API_URL");
  });

  it("accepts an http(s) CHAT_AGENT_URL and rejects anything else", () => {
    const config = parseServerConfig({
      CHAT_AGENT_URL: "https://agent.example/v1/chat",
      CHAT_AGENT_KEY: "k",
    });
    expect(config.CHAT_AGENT_URL).toBe("https://agent.example/v1/chat");
    expect(config.CHAT_AGENT_KEY).toBe("k");
    for (const bad of ["not a url", "ftp://agent.example/chat"]) {
      expect(() => parseServerConfig({ CHAT_AGENT_URL: bad }), bad).toThrow(/CHAT_AGENT_URL/);
    }
  });

  it("accepts the chat rate limit settings and rejects a short salt or unknown store", () => {
    const config = parseServerConfig({
      CHAT_RATE_LIMIT_SALT: "s".repeat(16),
      CHAT_RATE_LIMIT_STORE: "blobs",
    });
    expect(config.CHAT_RATE_LIMIT_SALT).toBe("s".repeat(16));
    expect(config.CHAT_RATE_LIMIT_STORE).toBe("blobs");
    expect(() => parseServerConfig({ CHAT_RATE_LIMIT_SALT: "short" })).toThrow(
      /CHAT_RATE_LIMIT_SALT/,
    );
    expect(() => parseServerConfig({ CHAT_RATE_LIMIT_STORE: "redis" })).toThrow(
      /CHAT_RATE_LIMIT_STORE/,
    );
  });
});

describe("contact mail config", () => {
  it("leaves the contact variables unset by default and reports all three as missing", () => {
    const config = parseServerConfig({ RESEND_API_KEY: "", CONTACT_TO_EMAIL: "" });
    expect(config).not.toHaveProperty("RESEND_API_KEY");
    expect(getContactMailConfig(config)).toEqual({
      configured: false,
      missing: ["RESEND_API_KEY", "CONTACT_TO_EMAIL", "CONTACT_FROM_EMAIL"],
    });
  });

  it("reports only the missing names, never the values that are set", () => {
    const result = getContactMailConfig(parseServerConfig({ RESEND_API_KEY: "re_secret" }));
    expect(result).toEqual({
      configured: false,
      missing: ["CONTACT_TO_EMAIL", "CONTACT_FROM_EMAIL"],
    });
    expect(JSON.stringify(result)).not.toContain("re_secret");
  });

  it("is configured when all three are set", () => {
    const config = parseServerConfig({
      RESEND_API_KEY: "re_secret",
      CONTACT_TO_EMAIL: "owner@example.com",
      CONTACT_FROM_EMAIL: "Portfolio <hello@example.com>",
    });
    expect(getContactMailConfig(config)).toEqual({
      configured: true,
      apiKey: "re_secret",
      to: "owner@example.com",
      from: "Portfolio <hello@example.com>",
    });
  });

  it.each([
    ["CONTACT_TO_EMAIL", "not-an-email"],
    ["CONTACT_FROM_EMAIL", "Portfolio <nope>"],
    ["CONTACT_FROM_EMAIL", "two words"],
  ])("throws a readable error naming %s=%s", (key, value) => {
    expect(() => parseServerConfig({ [key]: value })).toThrow(
      new RegExp(`Invalid server environment variables[\\s\\S]*${key}`),
    );
  });

  it("reads CONTACT_TRUSTED_PROXY_HOPS as a whole number from 1 to 10", () => {
    expect(parseServerConfig({ CONTACT_TRUSTED_PROXY_HOPS: "2" }).CONTACT_TRUSTED_PROXY_HOPS).toBe(
      2,
    );
    for (const bad of ["0", "11", "1.5", "two"]) {
      expect(() => parseServerConfig({ CONTACT_TRUSTED_PROXY_HOPS: bad }), bad).toThrow(
        /CONTACT_TRUSTED_PROXY_HOPS/,
      );
    }
  });

  it.each([
    ["hello@example.com", true],
    ["Portfolio <hello@example.com>", true],
    ["<hello@example.com>", true],
    ["Portfolio hello@example.com", false],
    ["Portfolio <hello@example.com", false],
    ["", false],
  ])("isValidSender(%j) is %s", (value, expected) => {
    expect(isValidSender(value)).toBe(expected);
  });
});

describe("getServerConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses process.env once and caches the result", async () => {
    vi.resetModules();
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "https://first.example");
    const { getServerConfig: fresh } = await import("./server");
    const first = fresh();
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "https://second.example");
    expect(fresh()).toBe(first);
    expect(fresh().CORS_ALLOWED_ORIGINS).toEqual(["https://first.example"]);
  });
});

describe("publicConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  /** Imports a fresh copy of the public config module so it re-reads `process.env`. */
  async function loadPublicConfig() {
    vi.resetModules();
    return (await import("./public")).publicConfig;
  }

  it("defaults the site URL and leaves the chatbot URL unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", undefined);
    vi.stubEnv("NEXT_PUBLIC_CHATBOT_URL", undefined);
    expect(await loadPublicConfig()).toEqual({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000" });
  });

  it("treats empty strings as unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_CHATBOT_URL", "");
    const config = await loadPublicConfig();
    expect(config.NEXT_PUBLIC_SITE_URL).toBe("http://localhost:3000");
    expect(config.NEXT_PUBLIC_CHATBOT_URL).toBeUndefined();
  });

  it("reads valid values", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://me.example.com");
    vi.stubEnv("NEXT_PUBLIC_CHATBOT_URL", "https://chat.example.com");
    expect(await loadPublicConfig()).toEqual({
      NEXT_PUBLIC_SITE_URL: "https://me.example.com",
      NEXT_PUBLIC_CHATBOT_URL: "https://chat.example.com",
    });
  });

  it("throws on an invalid URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "not a url");
    await expect(loadPublicConfig()).rejects.toThrow();
  });
});
