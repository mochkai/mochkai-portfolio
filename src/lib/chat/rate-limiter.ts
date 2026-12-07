import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { clientIpFrom, type HeaderReader } from "@/lib/contact/rate-limit";
import { getServerConfig, type ServerConfig } from "@/lib/config/server";
import { CHAT_RATE_LIMITS } from "./limits";
import { applyChatRateLimit, utcDay, type ChatRateLimitDecision } from "./rate-limit";
import {
  createBlobsRateLimitStore,
  createMemoryRateLimitStore,
  type ChatRateLimitStore,
  type ChatRateLimitStoreKind,
} from "./rate-limit-store";

/**
 * The per-visitor rate limit for `/api/chat` (#50).
 *
 * Visitors are keyed by an HMAC of their IP address with a secret salt and the UTC day, so the
 * stored key changes every day and cannot be turned back into an IP. The IP itself is never
 * stored or logged.
 *
 * Failure policy: **fail open**. If the store cannot be read or written, the request is allowed
 * and only the kind of failure is logged (store kind and error name). The chatbot agent enforces
 * its own, stricter limits, so an outage of this first line of defence must not take the chat
 * down with it.
 */

/** Header Netlify sets to the connecting client's address; trusted only when on Netlify. */
const NETLIFY_CLIENT_IP_HEADER = "x-nf-client-connection-ip";

/** The process-wide in-memory store (per server instance). */
const memoryStore = createMemoryRateLimitStore();
/** The Netlify Blobs store, created on first use. */
let blobsStore: ChatRateLimitStore | undefined;
/** Salt used when `CHAT_RATE_LIMIT_SALT` is not set: random, for this process only. */
let instanceSalt: string | undefined;
/** The store kind logged last, so the choice is logged once rather than per request. */
let loggedKind: ChatRateLimitStoreKind | undefined;

/** Shape of the Netlify Blobs context globals, used only to detect the platform. */
interface NetlifyGlobals {
  netlifyBlobsContext?: unknown;
  Netlify?: { env?: { get(key: string): string | undefined } };
}

/**
 * True when running on Netlify with Blobs available: Netlify provides the Blobs context as
 * `NETLIFY_BLOBS_CONTEXT` (environment or `Netlify.env`) or the `netlifyBlobsContext` global
 * in every function invocation, including the Next.js server handler.
 *
 * @returns Whether a Netlify Blobs context is present.
 */
export function isNetlifyRuntime(): boolean {
  const globals = globalThis as NetlifyGlobals;
  return Boolean(
    globals.netlifyBlobsContext ||
    globals.Netlify?.env?.get("NETLIFY_BLOBS_CONTEXT") ||
    process.env.NETLIFY_BLOBS_CONTEXT,
  );
}

/**
 * Picks the store kind from the `CHAT_RATE_LIMIT_STORE` setting.
 *
 * @param setting - `auto`, `memory` or `blobs`.
 * @param onNetlify - Whether a Netlify Blobs context is present (see {@link isNetlifyRuntime}).
 * @returns `blobs` when forced or when `auto` runs on Netlify; `memory` otherwise.
 */
export function selectStoreKind(
  setting: ServerConfig["CHAT_RATE_LIMIT_STORE"],
  onNetlify: boolean,
): ChatRateLimitStoreKind {
  if (setting === "auto") return onNetlify ? "blobs" : "memory";
  return setting;
}

/**
 * The visitor's address for keying the limit. On Netlify, the platform's own client-IP header;
 * elsewhere the trusted `X-Forwarded-For` entry (see `clientIpFrom`). Never stored or logged:
 * it is only fed to {@link hashVisitor}.
 *
 * @param headers - The request headers.
 * @param onNetlify - Whether to trust Netlify's client-IP header.
 * @param trustedHops - Proxies that append to `X-Forwarded-For` (`CONTACT_TRUSTED_PROXY_HOPS`).
 * @returns The address, or `"unknown"` (all such requests share one budget).
 */
export function visitorIdentifier(
  headers: HeaderReader,
  onNetlify: boolean,
  trustedHops: number,
): string {
  const netlifyIp = onNetlify ? headers.get(NETLIFY_CLIENT_IP_HEADER)?.trim() : undefined;
  return netlifyIp ? netlifyIp.slice(0, 64) : clientIpFrom(headers, trustedHops);
}

/**
 * A one-way, per-day key for a visitor: HMAC-SHA256 of the day and the identifier under a
 * secret salt, shortened. Without the salt it cannot be reversed, even by trying every IPv4
 * address, and the same visitor gets an unrelated key the next day.
 *
 * @param salt - The secret salt.
 * @param day - The UTC day, `YYYY-MM-DD`.
 * @param identifier - The visitor's address.
 * @returns 32 URL-safe characters (192 bits).
 */
export function hashVisitor(salt: string, day: string, identifier: string): string {
  return createHmac("sha256", salt)
    .update(`${day}\n${identifier}`)
    .digest("base64url")
    .slice(0, 32);
}

/**
 * Counts one chat message for the visitor making `request`, unless they are at a hard ceiling.
 *
 * Fails open: a store failure allows the request and logs only the store and error kind.
 *
 * @param headers - The request headers (for the visitor's address).
 * @param now - Current time in ms since the epoch.
 * @returns `allowed`; `limited` (over a soft limit: answer statically) with the limit reached;
 * or `blocked` (at a hard ceiling: refuse) with the limit and the seconds until it resets.
 */
export async function checkChatRateLimit(
  headers: HeaderReader,
  now: number = Date.now(),
): Promise<ChatRateLimitDecision> {
  const config = getServerConfig();
  const onNetlify = isNetlifyRuntime();
  const kind = selectStoreKind(config.CHAT_RATE_LIMIT_STORE, onNetlify);
  const store = storeFor(kind);
  if (loggedKind !== kind) {
    loggedKind = kind;
    console.info(`[chat] rate limit store: ${kind}`);
  }

  const day = utcDay(now);
  const identifier = visitorIdentifier(headers, onNetlify, config.CONTACT_TRUSTED_PROXY_HOPS);
  const key = `${day}/${hashVisitor(saltFor(config, kind), day, identifier)}`;
  try {
    return await store.update(key, (current) => applyChatRateLimit(current, now, CHAT_RATE_LIMITS));
  } catch (error) {
    // Fail open. Log the kind of failure only: messages could include keys or request details.
    console.error(
      `[chat] rate limit check failed (${kind}, ${error instanceof Error ? error.name : "unknown"}); allowing the request`,
    );
    return { status: "allowed" };
  }
}

/**
 * The store for a kind, creating the Blobs store on first use.
 *
 * @param kind - The store kind.
 * @returns The shared store instance.
 */
function storeFor(kind: ChatRateLimitStoreKind): ChatRateLimitStore {
  if (kind === "memory") return memoryStore;
  blobsStore ??= createBlobsRateLimitStore();
  return blobsStore;
}

/**
 * The salt for visitor hashes: `CHAT_RATE_LIMIT_SALT`, or a random per-process salt. With the
 * shared Blobs store a per-process salt gives each instance its own keys (so the limits apply
 * per instance), which is logged once as a warning.
 *
 * @param config - The server config.
 * @param kind - The store in use.
 * @returns The salt.
 */
function saltFor(config: ServerConfig, kind: ChatRateLimitStoreKind): string {
  if (config.CHAT_RATE_LIMIT_SALT) return config.CHAT_RATE_LIMIT_SALT;
  if (instanceSalt === undefined) {
    instanceSalt = randomBytes(32).toString("base64url");
    if (kind === "blobs") {
      console.warn(
        "[chat] CHAT_RATE_LIMIT_SALT is not set: using a per-instance salt, so limits are not shared between instances",
      );
    }
  }
  return instanceSalt;
}
