import { describe, expect, it } from "vitest";
import { clientIpFrom, createRateLimiter } from "./rate-limit";

describe("createRateLimiter", () => {
  it("allows up to the limit per key, then refuses until the window slides", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect(limiter.consume("a", 0)).toEqual({ allowed: true, remaining: 1 });
    expect(limiter.consume("a", 100)).toEqual({ allowed: true, remaining: 0 });
    expect(limiter.consume("a", 200)).toEqual({ allowed: false, remaining: 0, retryAt: 1000 });
    // The first attempt leaves the window at 1000 ms.
    expect(limiter.consume("a", 1000).allowed).toBe(true);
    expect(limiter.consume("a", 1050).allowed).toBe(false);
  });

  it("counts each key separately", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    expect(limiter.consume("a", 0).allowed).toBe(true);
    expect(limiter.consume("b", 0).allowed).toBe(true);
    expect(limiter.consume("a", 1).allowed).toBe(false);
  });

  it("does not count refused attempts", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.consume("a", 0);
    for (let t = 1; t < 1000; t += 100) limiter.consume("a", t);
    expect(limiter.consume("a", 1000).allowed).toBe(true);
  });

  it("sweeps expired keys once it tracks too many, so memory stays bounded", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });
    limiter.consume("a", 0);
    limiter.consume("b", 0);
    // "a" and "b" have expired by 5000, so tracking "c" sweeps them.
    expect(limiter.consume("c", 5000).allowed).toBe(true);
    expect(limiter.consume("a", 5000).allowed).toBe(true);
  });

  it("never tracks more than maxKeys, evicting the least recently used live keys", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 3 });
    for (const key of ["a", "b", "c"]) limiter.consume(key, 0);
    // "a" is used again (refused), so it becomes the most recently used.
    expect(limiter.consume("a", 1).allowed).toBe(false);
    // All three are still live; adding "d" and "e" evicts "b" then "c".
    limiter.consume("d", 2);
    limiter.consume("e", 3);
    expect(limiter.size()).toBe(3);
    expect(limiter.consume("a", 4).allowed).toBe(false);
    expect(limiter.consume("b", 5).allowed).toBe(true);
    expect(limiter.size()).toBe(3);
    for (let i = 0; i < 100; i++) limiter.consume(`ip-${i}`, 10 + i);
    expect(limiter.size()).toBe(3);
  });

  it("reset forgets every key", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 });
    limiter.consume("a", 0);
    limiter.reset();
    expect(limiter.consume("a", 1).allowed).toBe(true);
  });
});

describe("clientIpFrom", () => {
  it("uses the right-most X-Forwarded-For entry by default (one trusted proxy)", () => {
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIpFrom(new Headers({ "x-forwarded-for": " 10.0.0.9 , 203.0.113.7 " }))).toBe(
      "203.0.113.7",
    );
  });

  it("ignores a spoofed leading entry, so a client cannot pick its own key", () => {
    const spoofed = (fake: string) =>
      clientIpFrom(new Headers({ "x-forwarded-for": `${fake}, 203.0.113.7` }));
    expect(spoofed("1.1.1.1")).toBe("203.0.113.7");
    expect(spoofed("2.2.2.2")).toBe("203.0.113.7");
  });

  it("counts trusted proxy hops from the right", () => {
    const headers = new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2" });
    expect(clientIpFrom(headers, 1)).toBe("10.0.0.2");
    expect(clientIpFrom(headers, 2)).toBe("203.0.113.7");
    // More hops than entries: the left-most entry.
    expect(clientIpFrom(headers, 5)).toBe("6.6.6.6");
    // Nonsense hop counts behave like 1.
    expect(clientIpFrom(headers, 0)).toBe("10.0.0.2");
  });

  it("falls back to X-Real-IP, then to a shared unknown key", () => {
    expect(clientIpFrom(new Headers({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIpFrom(new Headers())).toBe("unknown");
    expect(clientIpFrom(new Headers({ "x-forwarded-for": " , " }))).toBe("unknown");
  });

  it("caps the key length", () => {
    expect(clientIpFrom(new Headers({ "x-forwarded-for": "x".repeat(500) }))).toHaveLength(64);
  });
});
