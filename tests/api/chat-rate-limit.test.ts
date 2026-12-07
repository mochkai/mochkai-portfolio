// @vitest-environment node
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
  type MockInstance,
} from "vitest";
import { CHAT_RATE_LIMIT_ERRORS, CHAT_RATE_LIMITS } from "@/lib/chat/limits";
import { utcDay } from "@/lib/chat/rate-limit";

/**
 * Route-level tests for the per-visitor rate limit on `POST /api/chat` (#50, seam 1 of #48): over
 * a soft limit the static chatbot answers and the agent is not called (#59); at a hard ceiling
 * the route answers `429`.
 */

const BASE = "http://localhost:3000";
const AGENT_URL = "https://agent.internal.example/v1/chat";
/** Values that identify a visitor; they must never be logged, stored or returned. */
const VISITOR_IP = "203.0.113.77";
const OTHER_IP = "198.51.100.23";
const VISITOR_AGENT = "VisitorBrowser/9.9 (marker-ua)";
const SALT = "test-salt-0123456789abcdef";
/** 10:00:15 UTC: 45 s before the next short window, 14 h before the daily reset. */
const START = Date.UTC(2026, 11, 6, 10, 0, 15);
const { shortLimit, shortCeiling, shortWindowMs, dailyLimit, dailyCeiling } = CHAT_RATE_LIMITS;

/** A fake Netlify Blobs store: JSON values with ETags and conditional writes. */
interface FakeBlobs {
  entries: Map<string, { data: unknown; etag: string }>;
  failWith?: Error;
  /** Writes to refuse as if another request won the race. */
  conflicts: number;
  getStore: Mock<(...args: unknown[]) => unknown>;
}

const blobs = vi.hoisted(() => ({ current: undefined as FakeBlobs | undefined }));

vi.mock("@netlify/blobs", () => ({
  getStore: (...args: unknown[]) => {
    if (!blobs.current) throw new Error("Netlify Blobs is not available in this test");
    return blobs.current.getStore(...args);
  },
}));

/** Installs a fresh fake Blobs store and returns it. */
function useFakeBlobs(): FakeBlobs {
  let version = 0;
  const fake: FakeBlobs = {
    entries: new Map(),
    conflicts: 0,
    getStore: vi.fn(() => ({
      async getWithMetadata(key: string) {
        if (fake.failWith) throw fake.failWith;
        const entry = fake.entries.get(key);
        return entry ? { data: structuredClone(entry.data), etag: entry.etag, metadata: {} } : null;
      },
      async setJSON(
        key: string,
        data: unknown,
        options: { onlyIfMatch?: string; onlyIfNew?: boolean } = {},
      ) {
        if (fake.conflicts > 0) {
          fake.conflicts -= 1;
          return { modified: false };
        }
        const existing = fake.entries.get(key);
        if (options.onlyIfNew && existing) return { modified: false };
        if (options.onlyIfMatch && existing?.etag !== options.onlyIfMatch) {
          return { modified: false };
        }
        version += 1;
        const etag = `"v${version}"`;
        fake.entries.set(key, { data: structuredClone(data), etag });
        return { modified: true, etag };
      },
    })),
  };
  blobs.current = fake;
  return fake;
}

/** Imports the route freshly: new server config and an empty in-memory store. */
async function loadRoute() {
  vi.resetModules();
  return import("@/app/api/chat/route");
}

type Post = Awaited<ReturnType<typeof loadRoute>>["POST"];

/** Builds a valid `POST /api/chat` request from `ip`, with any extra headers. */
function chatRequest(ip = VISITOR_IP, headers: Record<string, string> = {}): Request {
  return new Request(new URL("/api/chat", BASE), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
      "user-agent": VISITOR_AGENT,
      ...headers,
    },
    body: JSON.stringify({ messages: [{ role: "user", content: "Hello there" }] }),
  });
}

/** Sends one request and reads the whole response, returning it with its body text. */
async function send(post: Post, request: Request = chatRequest()) {
  const res = await post(request);
  return { res, text: await res.text() };
}

/** Who answered a request: the agent, the static chatbot, or a refusal's HTTP status. */
type Answer = "agent" | "static" | number;

/**
 * Sends one request, reads the whole response and says who answered: `agent` when the agent was
 * called, `static` for a `200` without an agent call, otherwise the status.
 */
async function answer(post: Post, request: Request = chatRequest()): Promise<Answer> {
  const calls = fetchMock.mock.calls.length;
  const { res } = await send(post, request);
  if (res.status !== 200) return res.status;
  return fetchMock.mock.calls.length > calls ? "agent" : "static";
}

/** Sends `count` requests and returns who answered each. */
async function sendMany(post: Post, count: number, makeRequest = () => chatRequest()) {
  const answers: Answer[] = [];
  for (let i = 0; i < count; i += 1) answers.push(await answer(post, makeRequest()));
  return answers;
}

/** `count` copies of `value`. */
function times<T>(count: number, value: T): T[] {
  return Array<T>(count).fill(value);
}

/** Uses up the whole daily soft limit from `START`, moving to a new short window as each fills. */
async function useUpDailyCap(post: Post) {
  let sent = 0;
  while (sent < dailyLimit) {
    const batch = Math.min(shortLimit, dailyLimit - sent);
    expect(await sendMany(post, batch)).toEqual(times(batch, "agent"));
    sent += batch;
    vi.setSystemTime(Date.now() + shortWindowMs);
  }
}

/** Sends requests until the short-window hard ceiling, checking the soft limit on the way. */
async function reachShortCeiling(post: Post, makeRequest = () => chatRequest()) {
  expect(await sendMany(post, shortLimit, makeRequest)).toEqual(times(shortLimit, "agent"));
  expect(await sendMany(post, shortCeiling - shortLimit, makeRequest)).toEqual(
    times(shortCeiling - shortLimit, "static"),
  );
}

let consoleSpies: MockInstance[] = [];
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  vi.stubEnv("CHAT_RATE_LIMIT_SALT", SALT);
  vi.stubEnv("CHAT_RATE_LIMIT_STORE", "");
  vi.stubEnv("NETLIFY_BLOBS_CONTEXT", "");
  // A remote agent that answers instantly, so each request can be read to the end quickly and
  // any call to the agent is visible.
  vi.stubEnv("CHAT_AGENT_URL", AGENT_URL);
  vi.stubEnv("CHAT_AGENT_KEY", "");
  fetchMock = vi.fn(() =>
    Promise.resolve(
      new Response('event: chunk\ndata: {"text":"ok"}\n\nevent: done\ndata: {}\n\n', {
        headers: { "content-type": "text/event-stream" },
      }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  blobs.current = undefined;
  consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  blobs.current = undefined;
});

/** Everything written to the console during the test, as one string. */
function loggedText(): string {
  return JSON.stringify(consoleSpies.flatMap((spy) => spy.mock.calls));
}

describe("POST /api/chat rate limit (in-memory store)", () => {
  it("answers statically over the short-window limit, without calling the agent", async () => {
    const { POST } = await loadRoute();
    expect(await sendMany(POST, shortLimit)).toEqual(times(shortLimit, "agent"));
    expect(fetchMock).toHaveBeenCalledTimes(shortLimit);

    const { res, text } = await send(POST);

    // A normal streamed reply, not a refusal: no 429, no Retry-After.
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(res.headers.has("retry-after")).toBe(false);
    expect(text).toMatch(/^event: chunk\n/);
    expect(text).toContain("event: sources\n");
    expect(text).toMatch(/event: done\ndata: \{\}\n\n$/);
    // The over-limit request never reached the agent.
    expect(fetchMock).toHaveBeenCalledTimes(shortLimit);
    expect(loggedText()).toContain("[chat] static fallback: rate_limited");
  });

  it("refuses with 429, Retry-After and a retry hint at the short-window hard ceiling", async () => {
    const { POST } = await loadRoute();
    await reachShortCeiling(POST);

    const { res, text } = await send(POST);

    expect(res.status).toBe(429);
    expect(res.headers.get("content-type")).toMatch(/application\/json/);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("45");
    expect(JSON.parse(text)).toEqual({
      error: CHAT_RATE_LIMIT_ERRORS.short,
      limit: "short",
      retryAfterSeconds: 45,
    });
    expect(fetchMock).toHaveBeenCalledTimes(shortLimit);
  });

  it("keeps the hard ceiling far above the soft limit", () => {
    expect(shortCeiling).toBeGreaterThanOrEqual(shortLimit * 5);
    expect(dailyCeiling).toBeGreaterThanOrEqual(dailyLimit * 5);
  });

  it("resets the short-window count when the window ends", async () => {
    const { POST } = await loadRoute();
    await reachShortCeiling(POST);
    vi.setSystemTime(START + 44_000);
    expect(await answer(POST)).toBe(429);

    vi.setSystemTime(START + 45_000);
    expect(await sendMany(POST, shortLimit)).toEqual(times(shortLimit, "agent"));
    expect(await answer(POST)).toBe("static");
  });

  it("does not count refused requests, so retrying does not delay the reset", async () => {
    const { POST } = await loadRoute();
    await reachShortCeiling(POST);
    expect(await sendMany(POST, 5)).toEqual(times(5, 429));
    vi.setSystemTime(START + 45_000);
    expect(await answer(POST)).toBe("agent");
  });

  it("does not count invalid requests", async () => {
    const { POST } = await loadRoute();
    const invalid = () =>
      new Request(new URL("/api/chat", BASE), {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": VISITOR_IP },
        body: JSON.stringify({ messages: [] }),
      });
    expect(await sendMany(POST, shortLimit + 2, invalid)).toEqual(times(shortLimit + 2, 400));
    expect(await answer(POST)).toBe("agent");
  });

  it("answers statically over the daily limit for the rest of the UTC day, then resets", async () => {
    const { POST } = await loadRoute();
    await useUpDailyCap(POST);

    expect(await answer(POST)).toBe("static");
    // A new short window does not help: the daily limit holds for the rest of the day.
    vi.setSystemTime(Date.UTC(2026, 11, 6, 23, 59, 59));
    expect(await answer(POST)).toBe("static");
    expect(fetchMock).toHaveBeenCalledTimes(dailyLimit);

    vi.setSystemTime(Date.UTC(2026, 11, 7));
    expect(await answer(POST)).toBe("agent");
  });

  it("keeps a separate budget per visitor", async () => {
    const { POST } = await loadRoute();
    await sendMany(POST, shortLimit);
    expect(await answer(POST)).toBe("static");
    expect(await answer(POST, chatRequest(OTHER_IP))).toBe("agent");
  });

  it("ignores a spoofable Netlify client-IP header when not running on Netlify", async () => {
    const { POST } = await loadRoute();
    let n = 0;
    const rotating = () =>
      chatRequest(VISITOR_IP, { "x-nf-client-connection-ip": `192.0.2.${(n += 1)}` });
    await sendMany(POST, shortLimit, rotating);
    expect(await answer(POST, rotating())).toBe("static");
  });
});

describe("POST /api/chat rate limit (Netlify Blobs store)", () => {
  /** Marks the process as running on Netlify, as the platform does in every invocation. */
  function onNetlify() {
    vi.stubEnv("NETLIFY_BLOBS_CONTEXT", "e30=");
  }

  it("is used automatically on Netlify and enforces the limits there", async () => {
    const fake = useFakeBlobs();
    onNetlify();
    const { POST } = await loadRoute();

    await reachShortCeiling(POST);
    const { res } = await send(POST);

    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("45");
    expect(fake.getStore).toHaveBeenCalledWith({ name: "chat-rate-limit", consistency: "strong" });
    expect(loggedText()).toContain("[chat] rate limit store: blobs");
  });

  it("is shared between server instances (fresh module loads)", async () => {
    useFakeBlobs();
    onNetlify();
    const first = await loadRoute();
    await sendMany(first.POST, shortLimit);
    const second = await loadRoute();
    expect(await answer(second.POST)).toBe("static");
  });

  it("refuses with 429 until the next UTC day at the daily hard ceiling", async () => {
    const fake = useFakeBlobs();
    onNetlify();
    const { hashVisitor } = await import("@/lib/chat/rate-limiter");
    const day = utcDay(START);
    fake.entries.set(`${day}/${hashVisitor(SALT, day, VISITOR_IP)}`, {
      data: { windowStart: START - 15_000, shortCount: 0, dailyCount: dailyCeiling - 1 },
      etag: '"seeded"',
    });
    const { POST } = await loadRoute();

    expect(await answer(POST)).toBe("static");
    const { res, text } = await send(POST);
    const expected = Math.ceil((Date.UTC(2026, 11, 7) - START) / 1000);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe(String(expected));
    expect(JSON.parse(text)).toEqual({
      error: CHAT_RATE_LIMIT_ERRORS.daily,
      limit: "daily",
      retryAfterSeconds: expected,
    });
    expect(fetchMock).not.toHaveBeenCalled();

    vi.setSystemTime(Date.UTC(2026, 11, 7));
    expect(await answer(POST)).toBe("agent");
  });

  it("stores only a day-scoped hash and counters, never the IP", async () => {
    const fake = useFakeBlobs();
    onNetlify();
    const { POST } = await loadRoute();
    await send(POST, chatRequest(OTHER_IP, { "x-nf-client-connection-ip": VISITOR_IP }));

    const stored = JSON.stringify([...fake.entries]);
    expect(stored).not.toContain(VISITOR_IP);
    expect(stored).not.toContain(OTHER_IP);
    expect(stored).not.toContain(VISITOR_AGENT);
    expect([...fake.entries.keys()]).toEqual([
      expect.stringMatching(new RegExp(`^${utcDay(START)}/[A-Za-z0-9_-]{32}$`)),
    ]);
    expect([...fake.entries.values()][0]?.data).toEqual({
      windowStart: START - 15_000,
      shortCount: 1,
      dailyCount: 1,
    });
  });

  it("keys on Netlify's client-IP header, so a forged X-Forwarded-For does not reset the budget", async () => {
    useFakeBlobs();
    onNetlify();
    const { POST } = await loadRoute();
    let n = 0;
    const forged = () =>
      chatRequest(`192.0.2.${(n += 1)}`, { "x-nf-client-connection-ip": VISITOR_IP });
    await sendMany(POST, shortLimit, forged);
    expect(await answer(POST, forged())).toBe("static");
  });

  it("retries a write that lost a race with another request", async () => {
    const fake = useFakeBlobs();
    onNetlify();
    const { POST } = await loadRoute();
    fake.conflicts = 2;
    expect((await send(POST)).res.status).toBe(200);
    expect([...fake.entries.values()][0]?.data).toMatchObject({ shortCount: 1 });
  });

  it("can be turned off with CHAT_RATE_LIMIT_STORE=memory", async () => {
    const fake = useFakeBlobs();
    onNetlify();
    vi.stubEnv("CHAT_RATE_LIMIT_STORE", "memory");
    const { POST } = await loadRoute();
    await sendMany(POST, shortLimit);
    expect(await answer(POST)).toBe("static");
    expect(fake.getStore).not.toHaveBeenCalled();
  });
});

describe("POST /api/chat rate limit failures (fail open)", () => {
  it("allows the request and logs only the failure kind when the store errors", async () => {
    const fake = useFakeBlobs();
    vi.stubEnv("NETLIFY_BLOBS_CONTEXT", "e30=");
    fake.failWith = new TypeError(`fetch failed for ${VISITOR_IP}`);
    const { POST } = await loadRoute();

    expect(await sendMany(POST, shortLimit + 3)).toEqual(times(shortLimit + 3, "agent"));
    const logs = loggedText();
    expect(logs).toContain(
      "[chat] rate limit check failed (blobs, TypeError); allowing the request",
    );
    expect(logs).not.toContain(VISITOR_IP);
  });

  it("allows the request when Blobs is forced but unavailable (not on Netlify)", async () => {
    vi.stubEnv("CHAT_RATE_LIMIT_STORE", "blobs");
    const { POST } = await loadRoute();
    expect((await send(POST)).res.status).toBe(200);
    expect(loggedText()).toContain("[chat] rate limit check failed (blobs, Error)");
  });

  it("allows the request when every write keeps conflicting", async () => {
    const fake = useFakeBlobs();
    vi.stubEnv("NETLIFY_BLOBS_CONTEXT", "e30=");
    fake.conflicts = 100;
    const { POST } = await loadRoute();
    expect((await send(POST)).res.status).toBe(200);
    expect(loggedText()).toContain("(blobs, ChatRateLimitStoreError)");
  });
});

describe("POST /api/chat rate limit privacy", () => {
  it("never puts the IP, user agent, salt or visitor hash in logs or responses", async () => {
    const { hashVisitor } = await import("@/lib/chat/rate-limiter");
    const visitorHash = hashVisitor(SALT, utcDay(START), VISITOR_IP);
    const { POST } = await loadRoute();

    const responses: string[] = [];
    for (let i = 0; i <= shortCeiling; i += 1) {
      const { res, text } = await send(POST);
      responses.push(JSON.stringify([res.status, [...res.headers.entries()], text]));
    }
    useFakeBlobs().failWith = new Error(`store down ${VISITOR_IP}`);
    vi.stubEnv("NETLIFY_BLOBS_CONTEXT", "e30=");
    const netlify = await loadRoute();
    const { res, text } = await send(netlify.POST);
    responses.push(JSON.stringify([res.status, [...res.headers.entries()], text]));

    expect(responses[shortLimit]).toContain("event: done");
    expect(responses[shortCeiling]).toContain("429");
    for (const output of [loggedText(), ...responses]) {
      expect(output).not.toContain(VISITOR_IP);
      expect(output).not.toContain(VISITOR_AGENT);
      expect(output).not.toContain(SALT);
      expect(output).not.toContain(visitorHash);
    }
  });

  it("gives the same visitor an unrelated key on different days", async () => {
    const { hashVisitor } = await import("@/lib/chat/rate-limiter");
    const today = hashVisitor(SALT, "2026-12-06", VISITOR_IP);
    expect(hashVisitor(SALT, "2026-12-07", VISITOR_IP)).not.toBe(today);
    expect(hashVisitor("another-salt-0123456789", "2026-12-06", VISITOR_IP)).not.toBe(today);
  });
});
