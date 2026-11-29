/**
 * A tiny in-memory, per-key sliding-window rate limiter for the contact form (#32).
 *
 * Limitation: the counts live in the memory of one server process. They reset on restart and
 * are not shared between instances, so on serverless or multi-instance hosting each instance
 * (or cold start) has its own budget. That is fine for a portfolio's low traffic; swap in a
 * shared store (for example Redis or Upstash) if it ever needs to be strict.
 */

/** Options for {@link createRateLimiter}. */
export interface RateLimiterOptions {
  /** Attempts allowed per key within one window. */
  limit: number;
  /** Window length in ms. */
  windowMs: number;
  /**
   * Hard cap on tracked keys. At the cap, expired keys are swept first; if it is still full,
   * the least recently used keys are evicted, so memory never grows past it.
   */
  maxKeys?: number;
}

/** Outcome of {@link RateLimiter.consume}. */
export interface RateLimitResult {
  /** True when the attempt is allowed (and was counted). */
  allowed: boolean;
  /** Attempts left in the current window after this one. */
  remaining: number;
  /** When the key may try again (ms since the epoch), for a refused attempt. */
  retryAt?: number;
}

/** A per-key limiter: each {@link RateLimiter.consume} call counts one attempt. */
export interface RateLimiter {
  /**
   * Counts one attempt for `key`, unless it is already over the limit.
   *
   * @param key - Usually the client IP.
   * @param now - Current time in ms since the epoch.
   */
  consume(key: string, now: number): RateLimitResult;
  /** How many keys are tracked (for tests and monitoring). */
  size(): number;
  /** Forgets every key (for tests). */
  reset(): void;
}

/**
 * Creates a sliding-window limiter: a key may make `limit` attempts in any `windowMs` span.
 *
 * @param options - Limit, window and memory bound.
 */
export function createRateLimiter({
  limit,
  windowMs,
  maxKeys = 5000,
}: RateLimiterOptions): RateLimiter {
  const hits = new Map<string, number[]>();

  /**
   * Makes room for one more key: drops every key whose attempts have all left the window, then,
   * if the map is still full, evicts the least recently used keys (the Map's insertion order,
   * since {@link store} re-inserts a key on every use).
   */
  function makeRoom(now: number) {
    for (const [key, times] of hits) {
      if (times.every((time) => now - time >= windowMs)) hits.delete(key);
    }
    for (const key of hits.keys()) {
      if (hits.size < maxKeys) break;
      hits.delete(key);
    }
  }

  /** Saves a key's attempts as the most recently used entry. */
  function store(key: string, times: number[]) {
    hits.delete(key);
    hits.set(key, times);
  }

  return {
    consume(key, now) {
      if (!hits.has(key) && hits.size >= maxKeys) makeRoom(now);
      const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
      if (recent.length >= limit) {
        store(key, recent);
        return { allowed: false, remaining: 0, retryAt: recent[0] + windowMs };
      }
      recent.push(now);
      store(key, recent);
      return { allowed: true, remaining: limit - recent.length };
    },
    size() {
      return hits.size;
    },
    reset() {
      hits.clear();
    },
  };
}

/** Minimal header reader, so this works with `Headers` and Next's `headers()` result alike. */
export interface HeaderReader {
  get(name: string): string | null;
}

/**
 * Client IP for rate limiting. Each proxy appends the address it received the request from to
 * `X-Forwarded-For`, so only the right-hand entries are trustworthy: a client can put anything
 * on the left. This takes the entry `trustedHops` from the right (1 = the address your one
 * proxy or platform, such as Vercel, saw), then falls back to `X-Real-IP`, then to `"unknown"`
 * (every such request shares one budget). With fewer entries than hops, the leftmost is used.
 *
 * @param headers - The request headers.
 * @param trustedHops - Proxies in front of the app that append to the header
 * (`CONTACT_TRUSTED_PROXY_HOPS`, default 1).
 */
export function clientIpFrom(headers: HeaderReader, trustedHops = 1): string {
  const entries = (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
  const forwarded = entries[Math.max(0, entries.length - Math.max(1, trustedHops))];
  if (forwarded) return forwarded.slice(0, 64);
  const real = headers.get("x-real-ip")?.trim();
  return real ? real.slice(0, 64) : "unknown";
}
