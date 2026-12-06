import "server-only";
import { z } from "zod";

/**
 * Data sources the app knows how to read from. Only `json` is implemented today;
 * add e.g. `"cms"` or `"http"` here together with a matching case in `getRepository()`.
 */
export const DATA_SOURCES = ["json"] as const;

/**
 * True for `*` or an exact origin (`scheme://host[:port]`), i.e. a URL that equals its own
 * `origin`. Rejects paths, trailing slashes, bare hosts and non-normalized forms, because
 * browsers send the `Origin` header in exactly that form and matching is by string equality.
 */
export function isValidCorsOrigin(value: string): boolean {
  if (value === "*") return true;
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

/** Settings for `CHAT_RATE_LIMIT_STORE`: `auto` (the default), `memory` or `blobs`. */
export const CHAT_RATE_LIMIT_STORES = ["auto", "memory", "blobs"] as const;

const corsOriginSchema = z.string().refine(isValidCorsOrigin, {
  error: (issue) =>
    `Invalid origin ${JSON.stringify(issue.input)}: use "*" or an origin like ` +
    `https://example.com (scheme, host and optional port; no path or trailing slash)`,
});

/** Splits a comma-separated env value into trimmed, non-empty origins and validates each. */
const corsOriginList = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? "")
      .split(",")
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  )
  .pipe(z.array(corsOriginSchema));

/**
 * True for a plain address (`hi@example.com`) or a named sender (`Portfolio <hi@example.com>`),
 * the two `from` formats Resend accepts. The address part must be a valid email.
 */
export function isValidSender(value: string): boolean {
  const match = /^(?:[^<>]*<([^<>\s]+)>|([^<>\s]+))$/.exec(value.trim());
  const address = match?.[1] ?? match?.[2];
  return address !== undefined && z.email().safeParse(address).success;
}

const senderSchema = z.string().refine(isValidSender, {
  error: 'Use an address like hi@example.com or a named sender like "Portfolio <hi@example.com>"',
});

const serverEnvSchema = z.object({
  DATA_SOURCE: z.enum(DATA_SOURCES).default("json"),
  CORS_ALLOWED_ORIGINS: corsOriginList,
  // Placeholders for a future remote content source (headless CMS or content API).
  CONTENT_API_URL: z.url().optional(),
  CONTENT_API_TOKEN: z.string().min(1).optional(),
  // Contact form delivery (#32). All three are needed to send; without them the form says
  // "Messages aren't set up yet" and sends nothing. Never exposed to the client.
  RESEND_API_KEY: z.string().min(1).optional(),
  CONTACT_TO_EMAIL: z.email().optional(),
  CONTACT_FROM_EMAIL: senderSchema.optional(),
  // Proxies in front of the app that append to X-Forwarded-For; the rate limit keys on the
  // entry this many from the right (a client can spoof everything to the left of it).
  CONTACT_TRUSTED_PROXY_HOPS: z.coerce.number().int().min(1).max(10).default(1),
  // Chat agent (#49). Without a URL, /api/chat answers from the built-in mock agent. Both are
  // server-only: never logged, never sent to the browser.
  CHAT_AGENT_URL: z.url({ protocol: /^https?$/ }).optional(),
  CHAT_AGENT_KEY: z.string().min(1).optional(),
  // Chat rate limit (#50). The secret salt for the visitor hash (at least 16 characters); without
  // it each server instance makes up its own, so hashes are not shared between instances.
  CHAT_RATE_LIMIT_SALT: z.string().min(16).optional(),
  // Where the counters live: "auto" picks Netlify Blobs when running on Netlify, memory otherwise.
  CHAT_RATE_LIMIT_STORE: z.enum(CHAT_RATE_LIMIT_STORES).default("auto"),
});

export type ServerConfig = z.infer<typeof serverEnvSchema>;

/**
 * Parses server-side environment variables.
 * Throws with a readable message listing every invalid variable.
 */
export function parseServerConfig(env: Record<string, string | undefined>): ServerConfig {
  // Treat empty strings as unset so `FOO=` in an .env file falls back to defaults.
  const cleaned = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ""),
  );
  const result = serverEnvSchema.safeParse(cleaned);
  if (!result.success) {
    throw new Error(`Invalid server environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

let cached: ServerConfig | undefined;

/** Returns the validated server config, parsing `process.env` once per process. */
export function getServerConfig(): ServerConfig {
  cached ??= parseServerConfig(process.env);
  return cached;
}

/** The variables the contact form needs before it can send anything. */
export const CONTACT_MAIL_KEYS = [
  "RESEND_API_KEY",
  "CONTACT_TO_EMAIL",
  "CONTACT_FROM_EMAIL",
] as const;

/** Name of one of the {@link CONTACT_MAIL_KEYS}. */
export type ContactMailKey = (typeof CONTACT_MAIL_KEYS)[number];

/** Whether contact mail can be sent, with the settings when it can. Server-only values. */
export type ContactMailConfig =
  | { configured: true; apiKey: string; to: string; from: string }
  | { configured: false; missing: ContactMailKey[] };

/**
 * Picks the contact form's mail settings out of the validated server config.
 *
 * @param config - The parsed server config (see {@link getServerConfig}).
 * @returns The API key, recipient and sender when all three are set; otherwise the names (never
 * the values) of the missing variables, safe to log.
 */
export function getContactMailConfig(config: ServerConfig): ContactMailConfig {
  const { RESEND_API_KEY: apiKey, CONTACT_TO_EMAIL: to, CONTACT_FROM_EMAIL: from } = config;
  if (apiKey && to && from) return { configured: true, apiKey, to, from };
  return { configured: false, missing: CONTACT_MAIL_KEYS.filter((key) => !config[key]) };
}
