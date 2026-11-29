import "server-only";
import { createRateLimiter, type RateLimiter } from "./rate-limit";

/** The process-wide limiters for contact send attempts (in memory, per server instance). */
export interface ContactLimiters {
  /** Submissions with a valid form token: 5 per client IP in any 10 minutes. */
  perIp: RateLimiter;
  /**
   * Submissions without a token (JavaScript off, so no time-to-submit check): stricter, 2 per
   * client IP in any 10 minutes.
   */
  noToken: RateLimiter;
  /** Every send, whatever the IP: 20 per hour, a backstop for the inbox and Resend quota. */
  global: RateLimiter;
}

/** Key used for the {@link ContactLimiters.global} limiter. */
export const GLOBAL_KEY = "global";

/** The shared limiters. See `rate-limit.ts` for the per-instance limitation. */
export const contactLimiters: ContactLimiters = {
  perIp: createRateLimiter({ limit: 5, windowMs: 10 * 60 * 1000 }),
  noToken: createRateLimiter({ limit: 2, windowMs: 10 * 60 * 1000 }),
  global: createRateLimiter({ limit: 20, windowMs: 60 * 60 * 1000 }),
};
