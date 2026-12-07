import "server-only";
import { getRepository } from "@/lib/data";
import type { ChatMessage } from "./limits";
import { answerStatically, unknownAnswer, type StaticBotContent } from "./static-answers";
import type { ChatStreamEvent } from "./sse";

/**
 * The built-in static chatbot (#59): streams an answer drawn from the site's own content
 * (`static-answers.ts`) in the same shape as the LLM agent: `chunk` events, then one `sources`
 * event, then `done`. It never ends in `error`, so the visitor always gets an answer.
 */

/** How many words go in each `chunk` event. */
const WORDS_PER_CHUNK = 3;

/**
 * Loads the content the static chatbot answers from, through the content repository.
 *
 * @returns The content, or `undefined` when it cannot be read (logged by error kind only).
 */
async function loadStaticBotContent(): Promise<StaticBotContent | undefined> {
  try {
    const repository = getRepository();
    const [profile, projects, experience] = await Promise.all([
      repository.getProfile(),
      repository.getProjects(),
      repository.getExperience(),
    ]);
    return { profile, projects, experience };
  } catch (error) {
    console.warn(
      `[chat] static chatbot content unavailable (${error instanceof Error ? error.name : "unknown"})`,
    );
    return undefined;
  }
}

/**
 * Splits a reply into chunks of a few words. Each chunk keeps its trailing whitespace (newlines
 * included), so the chunks join back into the exact text.
 *
 * @param text - The reply.
 * @returns The chunks, in order.
 */
export function chunkStaticReply(text: string): string[] {
  const words = text.match(/\s*\S+\s*/g) ?? [];
  const chunks: string[] = [];
  for (let index = 0; index < words.length; index += WORDS_PER_CHUNK) {
    chunks.push(words.slice(index, index + WORDS_PER_CHUNK).join(""));
  }
  return chunks;
}

/**
 * Streams the static chatbot's answer to the latest visitor message.
 *
 * Without the site's content (a repository failure) it still answers, with a friendly pointer
 * to the site's main pages.
 *
 * @param messages - The validated conversation; only the latest user message is read.
 * @param signal - Stops the reply when the visitor goes away.
 * @yields `chunk` events, then `sources`, then `done`.
 */
export async function* streamStaticReply(
  messages: readonly ChatMessage[],
  signal: AbortSignal,
): AsyncGenerator<ChatStreamEvent> {
  const question = messages.findLast((message) => message.role === "user")?.content ?? "";
  const content = await loadStaticBotContent();
  const answer = content ? answerStatically(question, content) : unknownAnswer();
  for (const text of chunkStaticReply(answer.text)) {
    if (signal.aborted) return;
    yield { type: "chunk", text };
  }
  if (signal.aborted) return;
  if (answer.sources.length > 0) yield { type: "sources", sources: answer.sources };
  yield { type: "done" };
}
