import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Signed form tokens for the contact form's time-to-submit check (#32).
 *
 * A token is `v1.<issuedAt>.<signature>`: the time the form was rendered (ms since the epoch)
 * and an HMAC-SHA256 of it. The key is derived from `RESEND_API_KEY` (an HMAC of a fixed label),
 * so there is no extra secret to configure; without that key the form cannot send anyway. A
 * visitor cannot forge an old timestamp to skip the minimum wait.
 */

/** A person needs at least this long (ms) between the form rendering and submitting it. */
export const MIN_SUBMIT_MS = 3000;

/** A token older than this (ms) is expired: the form fetches a new one and the visitor sends again. */
export const MAX_TOKEN_AGE_MS = 2 * 60 * 60 * 1000;

/** Clock skew allowed for a token issued slightly "in the future" (ms). */
const FUTURE_SKEW_MS = 5000;

/** Fixed label the signing key is derived from. */
const KEY_LABEL = "contact-form-token";

/** Token format version prefix. */
const VERSION = "v1";

/**
 * Derives the token signing key from the Resend API key.
 *
 * @param apiKey - `RESEND_API_KEY`.
 */
export function deriveTokenKey(apiKey: string): Buffer {
  return createHmac("sha256", apiKey).update(KEY_LABEL).digest();
}

/**
 * HMAC-SHA256 of the token payload, base64url encoded.
 *
 * @param payload - `v1.<issuedAt>`.
 * @param key - From {@link deriveTokenKey}.
 */
function sign(payload: string, key: Buffer): string {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/**
 * Creates a token for a form rendered at `issuedAt`.
 *
 * @param issuedAt - Render time in ms since the epoch.
 * @param key - From {@link deriveTokenKey}.
 */
export function signFormToken(issuedAt: number, key: Buffer): string {
  const payload = `${VERSION}.${Math.floor(issuedAt)}`;
  return `${payload}.${sign(payload, key)}`;
}

/** What {@link verifyFormToken} found. */
export type TokenCheck = "valid" | "too-fast" | "expired" | "invalid";

/**
 * Checks a submitted token: its signature (timing-safe compare), then its age.
 *
 * @param token - The submitted token.
 * @param key - From {@link deriveTokenKey}.
 * @param now - Current time in ms since the epoch.
 * @returns `invalid` for a malformed, forged or future token; `too-fast` under
 * {@link MIN_SUBMIT_MS}; `expired` over {@link MAX_TOKEN_AGE_MS}; otherwise `valid`.
 */
export function verifyFormToken(token: string, key: Buffer, now: number): TokenCheck {
  const match = /^v1\.(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return "invalid";
  const expected = Buffer.from(sign(`${VERSION}.${match[1]}`, key));
  const actual = Buffer.from(match[2]);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return "invalid";
  const issuedAt = Number(match[1]);
  if (issuedAt > now + FUTURE_SKEW_MS) return "invalid";
  if (now - issuedAt < MIN_SUBMIT_MS) return "too-fast";
  if (now - issuedAt > MAX_TOKEN_AGE_MS) return "expired";
  return "valid";
}
