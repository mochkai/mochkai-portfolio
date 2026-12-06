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
  /** Messages allowed in one short window. */
  shortLimit: number;
  /** Length of the short window in ms. */
  shortWindowMs: number;
  /** Messages allowed per UTC day. */
  dailyLimit: number;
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

/** The decision for one request. */
export type ChatRateLimitDecision =
  { allowed: true } | { allowed: false; limit: ChatRateLimitScope; retryAfterSeconds: number };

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
 * Decides whether one more message is allowed and returns the updated counters.
 *
 * A refused request is not counted, so retrying while limited does not push the reset later.
 * When both limits are reached, the daily cap wins (it has the later reset).
 *
 * @param current - The visitor's record for today, or `undefined` for their first message.
 * @param now - Time in ms since the epoch.
 * @param config - The limits to apply.
 * @returns The decision, and the record to save when the request is allowed.
 */
export function applyChatRateLimit(
  current: ChatRateLimitRecord | undefined,
  now: number,
  config: ChatRateLimitConfig,
): ChatRateLimitOutcome {
  const windowStart = now - (now % config.shortWindowMs);
  const shortCount = current?.windowStart === windowStart ? current.shortCount : 0;
  const dailyCount = current?.dailyCount ?? 0;

  if (dailyCount >= config.dailyLimit) {
    return { decision: refuse("daily", msUntilNextUtcDay(now)), next: undefined };
  }
  if (shortCount >= config.shortLimit) {
    return {
      decision: refuse("short", windowStart + config.shortWindowMs - now),
      next: undefined,
    };
  }
  return {
    decision: { allowed: true },
    next: { windowStart, shortCount: shortCount + 1, dailyCount: dailyCount + 1 },
  };
}

/**
 * Builds a refusal with a whole number of seconds to wait (at least 1, as `Retry-After` needs).
 *
 * @param limit - The limit that was reached.
 * @param waitMs - Time until it resets.
 * @returns The refusal decision.
 */
function refuse(limit: ChatRateLimitScope, waitMs: number): ChatRateLimitDecision {
  return { allowed: false, limit, retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)) };
}
