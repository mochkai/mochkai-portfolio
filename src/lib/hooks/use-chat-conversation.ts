"use client";

import { useSyncExternalStore } from "react";
import { type ChatState, chatStore } from "@/lib/chat/conversation";

/**
 * The visitor's chat conversation, live. Every chat surface reads the same in-memory store
 * (`chatStore`), so the conversation is shared between them and survives client-side
 * navigation; a reload starts afresh.
 *
 * During server rendering and hydration it returns the empty conversation, so the server HTML
 * and the first client render always match. Actions live on `chatStore` (`send`, `stop`).
 *
 * @returns The current {@link ChatState}.
 */
export function useChatConversation(): ChatState {
  return useSyncExternalStore(
    chatStore.subscribe,
    chatStore.getSnapshot,
    chatStore.getServerSnapshot,
  );
}
