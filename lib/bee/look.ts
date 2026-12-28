import { z } from "zod";
import { chatStream, SarvamError, type ChatRequest, type Tool, type ToolCall, type ToolTurn } from "@/lib/sarvam/client";
import type { Prepared } from "./prepare";
import { MAY_LOOK } from "./prompts";
import type { Source } from "./types";

/** How often BookieBee may search again for one question. */
export const MOST_LOOKS = 2;

const LOOK: Tool = {
  name: "look_in_book",
  description: "Searches the part of the book the reader has reached, and returns more passages. Use it only when the passages you have don't answer the question.",
  parameters: {
    type: "object",
    properties: { words: { type: "string", description: "What to look for: names, things and events, in the language the book is written in. At most 12 words." } },
    required: ["words"],
    additionalProperties: false,
  },
};
const wanted = z.object({ words: z.string().trim().min(2).max(300) });

const NOTHING = "Nothing more was found. Tell the reader the book doesn't say so far.";

function wordsIn(call: ToolCall): string | null {
  try {
    return call.name === LOOK.name ? wanted.parse(JSON.parse(call.arguments)).words : null;
  } catch {
    return null;
  }
}

const withoutLooks = (chat: ChatRequest) => ({
  tools: [], chat: { ...chat, messages: chat.messages.map((m) => ({ ...m, content: m.content.replace(`${MAY_LOOK}\n`, "") })) },
});

interface Hears {
  onText: (text: string) => void;
  /** BookieBee is searching again. Anything it wrote before this is dropped. */
  onLook: () => void;
  onSources: (sources: Source[]) => void;
}

/**
 * Answers a question, and lets BookieBee search the book again when its passages don't have the answer.
 * `mayLook` is asked before each search, because each one is another request to Sarvam.
 */
export async function answerWithLooks(prepared: Prepared, signal: AbortSignal, mayLook: () => Promise<boolean>, { onText, onLook, onSources }: Hears): Promise<{ answer: string; cut: boolean; sources: Source[] }> {
  let sources = prepared.sources;
  let chat = prepared.chat;
  let tools = prepared.canLook ? [LOOK] : [];
  const turns: ToolTurn[] = [];
  let most = MOST_LOOKS;
  for (;;) {
    let answer = "";
    let asked = null as ToolCall | null;
    let cut = false;
    try {
      const pieces = chatStream({ ...chat, signal, tools, mayCall: turns.length < most, turns, onCall: (call) => { asked = call; } }, chat.think ? 100_000 : undefined);
      for (let next = await pieces.next(); ; next = await pieces.next()) {
        if (next.done) {
          cut = next.value;
          break;
        }
        answer += next.value;
        onText(next.value);
      }
    } catch (error) {
      // Searching again is an extra. If it's what went wrong, answer from the passages we have.
      if (tools.length && !answer && error instanceof SarvamError && error.code === "failed") {
        ({ chat, tools } = withoutLooks(chat));
        turns.length = 0;
        continue;
      }
      throw error;
    }
    if (!asked || turns.length >= most) {
      // All of its room went on thinking. A plain answer is better than none.
      if (!answer.trim() && chat.think) {
        chat = { ...chat, think: false, maxTokens: 2000 };
        continue;
      }
      return { answer, cut, sources };
    }
    onLook();
    const words = wordsIn(asked);
    const more = words && (await mayLook()) ? await prepared.look(words) : { sources: [], text: "" };
    sources = [...sources, ...more.sources];
    onSources(sources);
    turns.push({ call: asked, answer: more.text ? `<passages>\n${more.text}\n</passages>` : NOTHING });
    if (!more.text) most = turns.length;
  }
}
