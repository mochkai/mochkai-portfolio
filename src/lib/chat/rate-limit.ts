/**
 * Pure rate-limit arithmetic for `/api/chat` (#50): no I/O, no clock, no visitor data. The
 * limiter (`rate-limiter.ts`) feeds it the stored counters and the current time; the store
 * (`rate-limit-store.ts`) persists whatever record it returns.
 *
 * Counting uses fixed windows: a short window aligned to the clock (for example each whole
 * minute) and the UTC day. A record is kept per visitor per day, so a new day starts fresh.
 */

import type { ChatRateLimitScope } from "./limits";

/** The limits applied to each visitor. See `CHAT_RATE_LIMITS` for the values in use. */
export interface ChatRateLimitConfig {
  /** Messages in one short window answered by the agent (the soft limit). */
  shortLimit: number;
  /** Messages in one short window before requests are refused (the hard ceiling). */
  shortCeiling: number;
  /** Length of the short window in ms. */
  shortWindowMs: number;
  /** Messages per UTC day answered by the agent (the soft limit). */
  dailyLimit: number;
  /** Messages per UTC day before requests are refused (the hard ceiling). */
  dailyCeiling: number;
}

/** What the store keeps for one visitor on one UTC day. Holds counters only. */
export interface ChatRateLimitRecord {
  /** Start (ms since the epoch) of the short window that {@link shortCount} belongs to. */
  windowStart: number;
  /** Messages counted in that short window. */
  shortCount: number;
  /** Messages counted so far this UTC day. */
  dailyCount: number;
}

/**
 * The decision for one request:
 * - `allowed`: under both soft limits; the agent may answer.
 * - `limited`: over a soft limit but under the hard ceilings; counted, and answered by the static
 *   chatbot so the agent is not called (#59).
 * - `blocked`: at a hard ceiling; not counted, refused with `429`.
 */
export type ChatRateLimitDecision =
  | { status: "allowed" }
  | { status: "limited"; limit: ChatRateLimitScope }
  | { status: "blocked"; limit: ChatRateLimitScope; retryAfterSeconds: number };

/** The decision plus the record to save (`undefined` when nothing changes). */
export interface ChatRateLimitOutcome {
  decision: ChatRateLimitDecision;
  next: ChatRateLimitRecord | undefined;
}

/** One day in ms. */
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The UTC day `now` falls on, as `YYYY-MM-DD`. Used in store keys and in the visitor hash, so
 * each day's records and hashes are separate.
 *
 * @param now - Time in ms since the epoch.
 * @returns The date part of the ISO timestamp.
 */
export function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Milliseconds from `now` until the next UTC midnight, when the daily cap resets.
 *
 * @param now - Time in ms since the epoch.
 * @returns A value in `(0, DAY_MS]`.
 */
export function msUntilNextUtcDay(now: number): number {
  return DAY_MS - (((now % DAY_MS) + DAY_MS) % DAY_MS);
}

/**
 * True when `value` has the shape of a {@link ChatRateLimitRecord}. Stored data is checked
 * before use, so a corrupted or outdated record is treated as missing instead of crashing.
 *
 * @param value - Data read from the store.
 * @returns Whether every counter is a finite, non-negative number.
 */
export function isChatRateLimitRecord(value: unknown): value is ChatRateLimitRecord {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return (["windowStart", "shortCount", "dailyCount"] as const).every(
    (field) =>
      typeof record[field] === "number" && Number.isFinite(record[field]) && record[field] >= 0,
  );
}

/**
 * Decides how one more message is handled and returns the updated counters.
 *
 * A message at a hard ceiling is refused (`blocked`) and not counted, so retrying while blocked
 * does not push the reset later. Any other message is counted; it is `limited` when a soft limit
 * was already reached, otherwise `allowed`. Counting `limited` messages is what lets the hard
 * ceilings work, and it never delays a reset because the windows are fixed. When both limits
 * apply, the daily one wins (it has the later reset).
 *
 * @param current - The visitor's record for today, or `undefined` for their first message.
 * @param now - Time in ms since the epoch.
 * @param config - The limits to apply.
 * @returns The decision, and the record to save unless the request is blocked.
 */
export function applyChatRateLimit(
  current: ChatRateLimitRecord | undefined,
  now: number,
  config: ChatRateLimitConfig,
): ChatRateLimitOutcome {
  const windowStart = now - (now % config.shortWindowMs);
  const shortCount = current?.windowStart === windowStart ? current.shortCount : 0;
  const dailyCount = current?.dailyCount ?? 0;
  const shortResetMs = windowStart + config.shortWindowMs - now;

  if (dailyCount >= config.dailyCeiling) {
    return { decision: block("daily", msUntilNextUtcDay(now)), next: undefined };
  }
  if (shortCount >= config.shortCeiling) {
    return { decision: block("short", shortResetMs), next: undefined };
  }

  const next = { windowStart, shortCount: shortCount + 1, dailyCount: dailyCount + 1 };
  if (dailyCount >= config.dailyLimit) {
    return { decision: { status: "limited", limit: "daily" }, next };
  }
  if (shortCount >= config.shortLimit) {
    return { decision: { status: "limited", limit: "short" }, next };
  }
  return { decision: { status: "allowed" }, next };
}

/**
 * Builds a refusal with a whole number of seconds to wait (at least 1, as `Retry-After` needs).
 *
 * @param limit - The limit whose hard ceiling was reached.
 * @param waitMs - Time until it resets.
 * @returns The `blocked` decision.
 */
function block(limit: ChatRateLimitScope, waitMs: number): ChatRateLimitDecision {
  return { status: "blocked", limit, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}
