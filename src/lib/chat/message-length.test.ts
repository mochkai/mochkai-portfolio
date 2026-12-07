import { describe, expect, it } from "vitest";
import { CHAT_MAX_MESSAGE_CHARS } from "./limits";
import {
  CHAT_COUNTER_FROM_CHARS,
  chatMessageLength,
  measureChatMessage,
  truncateChatMessage,
} from "./message-length";
import { CHAT_REQUEST_ERRORS, parseChatRequest } from "./schema";

/** Whether the route accepts `content` as a single visitor message. */
function routeAccepts(content: string) {
  return parseChatRequest(JSON.stringify({ messages: [{ role: "user", content }] }));
}

describe("measureChatMessage", () => {
  it("stays hidden well below the limit", () => {
    expect(measureChatMessage("Hello")).toEqual({ overLimit: false, message: "" });
    expect(measureChatMessage("a".repeat(CHAT_COUNTER_FROM_CHARS - 1)).message).toBe("");
  });

  it("shows how many characters are left near the limit", () => {
    expect(CHAT_COUNTER_FROM_CHARS).toBe(800);
    expect(measureChatMessage("a".repeat(800))).toEqual({
      overLimit: false,
      message: "200 characters left",
    });
    expect(measureChatMessage("a".repeat(999)).message).toBe("1 character left");
    expect(measureChatMessage("a".repeat(1000)).message).toBe("0 characters left");
  });

  it("refuses an over-long message with a clear reason", () => {
    expect(measureChatMessage("a".repeat(1001))).toMatchObject({
      overLimit: true,
      message:
        "1 character too many. Messages can be up to 1000 characters, so shorten this one to send it.",
    });
    expect(measureChatMessage("a".repeat(1012)).message).toMatch(/^12 characters too many\./);
  });

  it("counts like the route: surrounding whitespace is not counted", () => {
    expect(chatMessageLength(`  \n${"a".repeat(1000)}\n  `)).toBe(1000);
    expect(measureChatMessage(`  \n${"a".repeat(1000)}\n  `)).toEqual({
      overLimit: false,
      message: "0 characters left",
    });
  });

  it("truncates to the limit by code points, never splitting an emoji", () => {
    expect(truncateChatMessage("short")).toBe("short");
    const cut = truncateChatMessage("🙂".repeat(CHAT_MAX_MESSAGE_CHARS + 5));
    expect(cut).toBe("🙂".repeat(CHAT_MAX_MESSAGE_CHARS));
    expect(routeAccepts(cut).ok).toBe(true);
  });

  it("agrees with the route's validation at the limit", () => {
    const cases = [
      "a".repeat(CHAT_MAX_MESSAGE_CHARS),
      "a".repeat(CHAT_MAX_MESSAGE_CHARS + 1),
      `   ${"b".repeat(CHAT_MAX_MESSAGE_CHARS)}   `,
      `\n${"c".repeat(CHAT_MAX_MESSAGE_CHARS - 1)} d`,
      // An emoji is one character to the route (a code point), though two UTF-16 units.
      "🙂".repeat(CHAT_MAX_MESSAGE_CHARS),
      "🙂".repeat(CHAT_MAX_MESSAGE_CHARS + 1),
      "🙂".repeat(CHAT_MAX_MESSAGE_CHARS / 2) + "x",
    ];
    for (const content of cases) {
      const route = routeAccepts(content);
      expect(measureChatMessage(content).overLimit, content.length.toString()).toBe(!route.ok);
      if (!route.ok) expect(route.error).toBe(CHAT_REQUEST_ERRORS.messageTooLong);
    }
  });
});
