import "server-only";
import { getStore } from "@netlify/blobs";
import {
  isChatRateLimitRecord,
  type ChatRateLimitDecision,
  type ChatRateLimitOutcome,
  type ChatRateLimitRecord,
} from "./rate-limit";

/**
 * Where the chat rate-limit counters live (#50). Keys are `YYYY-MM-DD/<visitor hash>`; values
 * are {@link ChatRateLimitRecord} counters. Neither holds an IP or any other raw identifier.
 */

/** Which store implementation is in use; safe to log. */
export type ChatRateLimitStoreKind = "memory" | "blobs";

/**
 * Applies the limiter's decision to the stored record for one key.
 *
 * @param current - The stored record, or `undefined` when there is none (or it is unreadable).
 * @returns The decision and the record to save, if any.
 */
export type ChatRateLimitApply = (current: ChatRateLimitRecord | undefined) => ChatRateLimitOutcome;

/** A counter store for the chat rate limit. */
export interface ChatRateLimitStore {
  /** The implementation, for logs. */
  readonly kind: ChatRateLimitStoreKind;
  /**
   * Reads the record at `key`, runs `apply` on it and saves the record it returns.
   *
   * @param key - `YYYY-MM-DD/<visitor hash>`.
   * @param apply - Decides and returns the next record (see `applyChatRateLimit`).
   * @returns The decision from `apply`.
   * @throws When the store cannot be read or written; the limiter then fails open.
   */
  update(key: string, apply: ChatRateLimitApply): Promise<ChatRateLimitDecision>;
}

/** Thrown when the store cannot complete an update; its message is safe to log. */
export class ChatRateLimitStoreError extends Error {
  /**
   * @param message - What went wrong, without keys or values.
   */
  constructor(message: string) {
    super(message);
    this.name = "ChatRateLimitStoreError";
  }
}

/** Options for {@link createMemoryRateLimitStore}. */
export interface MemoryRateLimitStoreOptions {
  /** Most keys kept. At the cap, other days' keys go first, then the least recently used. */
  maxKeys?: number;
}

/**
 * An in-memory store for local development, tests and any host without Netlify Blobs.
 *
 * The counters live in one server process: they reset on restart and are not shared between
 * instances. Updates run synchronously, so concurrent requests cannot race each other.
 *
 * @param options - Memory bound.
 * @returns The store.
 */
export function createMemoryRateLimitStore({
  maxKeys = 10_000,
}: MemoryRateLimitStoreOptions = {}): ChatRateLimitStore {
  const records = new Map<string, ChatRateLimitRecord>();

  /**
   * Makes room for one more key: drops every key from another day than `key`, then, if still
   * full, the least recently used keys (the Map's insertion order, refreshed on every write).
   */
  function makeRoom(key: string): void {
    const day = dayOf(key);
    for (const existing of records.keys()) {
      if (dayOf(existing) !== day) records.delete(existing);
    }
    for (const existing of records.keys()) {
      if (records.size < maxKeys) break;
      records.delete(existing);
    }
  }

  return {
    kind: "memory",
    async update(key, apply) {
      const { decision, next } = apply(records.get(key));
      if (next) {
        if (!records.has(key) && records.size >= maxKeys) makeRoom(key);
        records.delete(key);
        records.set(key, next);
      }
      return decision;
    },
  };
}

/** Name of the site-wide Netlify Blobs store that holds the counters. */
export const CHAT_RATE_LIMIT_BLOB_STORE = "chat-rate-limit";

/** Read-and-write attempts before giving up when other requests keep changing the same key. */
const BLOB_WRITE_ATTEMPTS = 3;

/**
 * A Netlify Blobs store for production: counters are shared by every function instance.
 *
 * Uses the site-wide store {@link CHAT_RATE_LIMIT_BLOB_STORE} with strong consistency, and
 * conditional writes (ETag match, or create-only for a new key) so two requests from the same
 * visitor cannot both write over each other; a lost race is retried a few times.
 *
 * The store handle is created on each update because Netlify provides the Blobs credentials per
 * invocation. Outside Netlify (no Blobs context) every update throws, and the limiter fails open.
 *
 * @returns The store.
 */
export function createBlobsRateLimitStore(): ChatRateLimitStore {
  return {
    kind: "blobs",
    async update(key, apply) {
      const store = getStore({ name: CHAT_RATE_LIMIT_BLOB_STORE, consistency: "strong" });
      for (let attempt = 0; attempt < BLOB_WRITE_ATTEMPTS; attempt += 1) {
        const entry = await store.getWithMetadata(key, { type: "json" });
        const current = isChatRateLimitRecord(entry?.data) ? entry.data : undefined;
        const { decision, next } = apply(current);
        if (!next) return decision;

        const result = entry
          ? await store.setJSON(key, next, entry.etag ? { onlyIfMatch: entry.etag } : {})
          : await store.setJSON(key, next, { onlyIfNew: true });
        if (result.modified) return decision;
        // Another request changed the record between the read and the write: read it again.
      }
      throw new ChatRateLimitStoreError("write conflict");
    },
  };
}

/**
 * The day prefix of a store key.
 *
 * @param key - `YYYY-MM-DD/<visitor hash>`.
 * @returns `YYYY-MM-DD`.
 */
function dayOf(key: string): string {
  return key.slice(0, key.indexOf("/"));
}
