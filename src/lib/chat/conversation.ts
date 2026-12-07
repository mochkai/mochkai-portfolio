import {
  CHAT_MAX_MESSAGE_CHARS,
  CHAT_MAX_MESSAGES,
  CHAT_MAX_TOTAL_CHARS,
  type ChatMessage,
} from "./limits";
import type { ChatSource } from "./sources";
import { chatMessageLength } from "./message-length";
import { parseChatStream } from "./sse";

/**
 * The visitor's chat conversation (#51), shared by every chat surface (the homepage panel now,
 * the floating widget in #53). It lives in memory only, in one module-level store per tab, so it
 * survives client-side navigation and is gone on reload: nothing is written to `localStorage`,
 * `sessionStorage`, cookies or anywhere else. Read it with `useChatConversation`; act on it with
 * {@link chatStore}'s `send`, `stop` and `retry`.
 */

/** Where an entry of the conversation stands. */
export type ChatEntryStatus = "complete" | "streaming" | "error";

/** One line of the conversation as the UI shows it. */
export interface ChatEntry {
  /** Stable key for rendering, unique within the store. */
  id: string;
  role: ChatMessage["role"];
  /**
   * The text in the order it arrived. A visitor's message is one part; an assistant reply has
   * one part per streamed chunk, so a live region can announce only what was added.
   */
  parts: readonly string[];
  status: ChatEntryStatus;
  /** For an assistant reply that failed: a short message for the visitor. */
  error?: string;
  /**
   * For an assistant reply: the related pages from the stream's `sources` event (#58), shown
   * as a "Related" strip under it. Display only: never sent back to the route.
   */
  sources?: readonly ChatSource[];
  /** For an assistant reply: the visitor stopped it, so it holds only what arrived (maybe nothing). */
  stopped?: boolean;
}

/** A snapshot of the conversation. Every change produces a new object. */
export interface ChatState {
  entries: readonly ChatEntry[];
  /** True while a reply is streaming; a new message can't be sent until it ends. */
  pending: boolean;
}

/** A conversation store for `useSyncExternalStore`. */
export interface ChatStore {
  /** Registers a listener; returns the unsubscribe function. */
  subscribe(onChange: () => void): () => void;
  /** The current conversation. */
  getSnapshot(): ChatState;
  /** Server and hydration snapshot: always the empty conversation. */
  getServerSnapshot(): ChatState;
  /**
   * Sends the visitor's message and streams the reply into the conversation. Ignored while a
   * reply is pending or when the trimmed text is empty or too long.
   *
   * @param text - What the visitor typed.
   * @returns Resolves when the reply has ended (done, failed or stopped); never rejects.
   */
  send(text: string): Promise<void>;
  /**
   * Stops the reply that is streaming. It is kept, marked `stopped`, with what has arrived so
   * far (possibly nothing), and the visitor can send again straight away.
   */
  stop(): void;
  /**
   * Asks the newest question again after its reply failed: the failed reply is replaced by a
   * new one. Ignored unless {@link retryableReplyId} names a reply.
   *
   * @returns Resolves when the new reply has ended; never rejects.
   */
  retry(): Promise<void>;
}

/** Short messages shown when a reply fails before the route could say why. */
export const CHAT_CLIENT_ERRORS = {
  network: "Couldn't reach the assistant. Check your connection and try again.",
  failed: "The assistant couldn't answer that. Please try again.",
  interrupted: "The reply was interrupted. Please try again.",
} as const;

/** Longest route-supplied error message shown as is; longer ones use a generic message. */
const MAX_ROUTE_ERROR_CHARS = 200;

/** The conversation before anything is said. */
const EMPTY_STATE: ChatState = { entries: [], pending: false };

/** The `fetch` used to call `/api/chat`; injectable for tests. */
export type ChatFetch = (input: string, init: RequestInit) => Promise<Response>;

/** Options for {@link createChatStore}. */
export interface ChatStoreOptions {
  /** Defaults to the global `fetch`, resolved at call time. */
  fetch?: ChatFetch;
  /** The chat route; defaults to `/api/chat`. */
  endpoint?: string;
}

/**
 * Picks the most recent completed messages that fit the route's limits, ending with the newest.
 * Failed and still-streaming replies are left out, so the agent only sees real answers. Only
 * `role` and `content` are sent: a reply's related pages (`sources`) stay in the browser.
 *
 * @param entries - The conversation, oldest first, ending with the visitor's new message.
 * @returns The messages to send, oldest first.
 */
export function toRequestMessages(entries: readonly ChatEntry[]): ChatMessage[] {
  const picked: ChatMessage[] = [];
  let total = 0;
  // Walk back from the newest message, stopping at the first limit reached.
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry.status !== "complete") continue;
    const content = entry.parts.join("").trim();
    if (content === "") continue;
    if (picked.length >= CHAT_MAX_MESSAGES) break;
    if (total + content.length > CHAT_MAX_TOTAL_CHARS) break;
    // Cut by code points, as the route counts them, so no emoji is split in half.
    const fits = chatMessageLength(content) <= CHAT_MAX_MESSAGE_CHARS;
    picked.unshift({
      role: entry.role,
      content: fits ? content : Array.from(content).slice(0, CHAT_MAX_MESSAGE_CHARS).join(""),
    });
    total += content.length;
  }
  return picked;
}

/**
 * The reply a visitor can retry: the newest entry, when it is a failed assistant reply to a
 * visitor's message and nothing is pending. Older failures are not retried: the visitor has
 * moved on.
 *
 * @param state - A conversation snapshot.
 * @returns The failed reply's id, or `undefined` when there is nothing to retry.
 */
export function retryableReplyId(state: ChatState): string | undefined {
  if (state.pending) return undefined;
  const last = state.entries.at(-1);
  const question = state.entries.at(-2);
  if (last?.role !== "assistant" || last.status !== "error" || question?.role !== "user") {
    return undefined;
  }
  return last.id;
}

/**
 * Reads a short error message from a refused request's JSON `{ error }` body.
 *
 * @param response - A non-2xx response from the route.
 * @returns The route's message when it is a short string, otherwise a generic one.
 */
async function readRouteError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body) {
      const { error } = body;
      if (typeof error === "string" && error.length > 0 && error.length <= MAX_ROUTE_ERROR_CHARS) {
        return error;
      }
    }
  } catch {
    // Not JSON: fall through to the generic message.
  }
  return CHAT_CLIENT_ERRORS.failed;
}

/**
 * Creates a conversation store. The site uses one per tab ({@link chatStore}); tests make
 * their own with a fake `fetch`.
 *
 * @param options - The `fetch` to use and the route to call.
 * @returns A store for `useSyncExternalStore`.
 */
export function createChatStore(options: ChatStoreOptions = {}): ChatStore {
  const endpoint = options.endpoint ?? "/api/chat";
  const doFetch: ChatFetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const listeners = new Set<() => void>();
  let state: ChatState = EMPTY_STATE;
  let nextId = 0;
  let controller: AbortController | null = null;

  /** Replaces the state and notifies listeners. */
  function setState(next: ChatState) {
    state = next;
    for (const listener of listeners) listener();
  }

  /** Applies `change` to the entry with `id`, leaving every other entry untouched. */
  function updateEntry(id: string, change: (entry: ChatEntry) => ChatEntry, pending: boolean) {
    setState({
      entries: state.entries.map((entry) => (entry.id === id ? change(entry) : entry)),
      pending,
    });
  }

  /** Ends the reply `id` as failed with a short message, keeping the text that arrived. */
  function fail(id: string, message: string) {
    updateEntry(id, (entry) => ({ ...entry, status: "error", error: message }), false);
  }

  /** Ends the reply `id` as complete. */
  function complete(id: string) {
    updateEntry(id, (entry) => ({ ...entry, status: "complete" }), false);
  }

  /** Streams the route's reply for `messages` into the entry `replyId`. */
  async function streamReply(replyId: string, messages: ChatMessage[], signal: AbortSignal) {
    let response: Response;
    try {
      response = await doFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages }),
        signal,
      });
    } catch {
      if (!signal.aborted) fail(replyId, CHAT_CLIENT_ERRORS.network);
      return;
    }

    if (!response.ok || !response.body) {
      fail(replyId, response.ok ? CHAT_CLIENT_ERRORS.failed : await readRouteError(response));
      return;
    }

    try {
      for await (const event of parseChatStream(response.body)) {
        if (signal.aborted) return;
        if (event.type === "chunk") {
          if (event.text === "") continue;
          const { text } = event;
          updateEntry(replyId, (entry) => ({ ...entry, parts: [...entry.parts, text] }), true);
        } else if (event.type === "sources") {
          // Already checked by parseChatStream: only site-relative links reach the UI.
          const { sources } = event;
          updateEntry(replyId, (entry) => ({ ...entry, sources }), true);
        } else if (event.type === "done") {
          complete(replyId);
          return;
        } else {
          fail(
            replyId,
            event.message.length <= MAX_ROUTE_ERROR_CHARS
              ? event.message
              : CHAT_CLIENT_ERRORS.failed,
          );
          return;
        }
      }
    } catch {
      // The connection dropped mid-reply (or was stopped): handled below.
    }
    if (!signal.aborted) fail(replyId, CHAT_CLIENT_ERRORS.interrupted);
  }

  /**
   * Adds a streaming reply after `entries` (which end with the visitor's question) and streams
   * the route's answer into it.
   *
   * @param entries - The conversation to show, ending with the question to answer.
   */
  async function ask(entries: readonly ChatEntry[]) {
    const replyId = `chat-${(nextId += 1)}`;
    const replyEntry: ChatEntry = {
      id: replyId,
      role: "assistant",
      parts: [],
      status: "streaming",
    };
    const messages = toRequestMessages(entries);
    setState({ entries: [...entries, replyEntry], pending: true });

    const current = new AbortController();
    controller = current;
    try {
      await streamReply(replyId, messages, current.signal);
    } finally {
      if (controller === current) controller = null;
    }
  }

  return {
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    getSnapshot: () => state,
    getServerSnapshot: () => EMPTY_STATE,

    async send(text) {
      const content = text.trim();
      if (state.pending || content === "" || chatMessageLength(content) > CHAT_MAX_MESSAGE_CHARS) {
        return;
      }

      const userEntry: ChatEntry = {
        id: `chat-${(nextId += 1)}`,
        role: "user",
        parts: [content],
        status: "complete",
      };
      await ask([...state.entries, userEntry]);
    },

    stop() {
      if (!controller || !state.pending) return;
      const pendingReply = state.entries.findLast((entry) => entry.status === "streaming");
      controller.abort();
      controller = null;
      // Keep the reply, marked as stopped, so the visitor sees that their question was heard.
      if (pendingReply) {
        updateEntry(
          pendingReply.id,
          (entry) => ({ ...entry, status: "complete", stopped: true }),
          false,
        );
      } else setState({ ...state, pending: false });
    },

    async retry() {
      const failedId = retryableReplyId(state);
      if (!failedId) return;
      await ask(state.entries.filter((entry) => entry.id !== failedId));
    },
  };
}

/** The site-wide conversation (one per tab, in memory only). */
export const chatStore: ChatStore = createChatStore();
