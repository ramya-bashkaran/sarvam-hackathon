import "server-only";
import { chatStream, SarvamError, type ChatRequest, type ToolCall, type ToolTurn } from "@/lib/sarvam/client";
import { searchWeb, type WebResult } from "@/lib/search/web";
import { EVALUATE_ANSWER, evaluationAnswer, GET_BOOK_PASSAGE, readCall, SEARCH_WEB, webAnswer } from "./tools";

/** How many things Professor Bee may look up for one answer. */
export const MOST_CALLS = 4;

export interface TutorSource {
  title: string;
  url: string;
}

export interface TutorHears {
  onText?: (text: string) => void;
  /** Professor Bee is using a tool. Anything it wrote before this is dropped. */
  onTool?: (name: string) => void;
  onSources?: (sources: TutorSource[]) => void;
}

export interface TutorTools {
  /** Leave out to answer without the reader's book. */
  bookPassages?: (query: string) => Promise<string>;
  /** Leaves out the web search, for a story the reader hasn't finished. */
  noWeb?: boolean;
  /** Replaces the web search, for tests. */
  searchWeb?: (query: string, signal?: AbortSignal) => Promise<WebResult[]>;
}

const UNUSABLE = "That request couldn't be used. Answer with what you know, and don't invent sources.";

/** Runs one tool. What goes wrong becomes a message for the model, never an error for the reader. */
async function runTool(call: ToolCall, tools: TutorTools, signal: AbortSignal, found: TutorSource[]): Promise<string> {
  const asked = readCall(call);
  if (!asked) return UNUSABLE;
  try {
    if (asked.name === "search_web") {
      if (tools.noWeb) return "There is no web search in this lesson. Use the book.";
      const results = await (tools.searchWeb ?? searchWeb)(asked.args.query, signal);
      for (const { title, url } of results) if (!found.some((s) => s.url === url)) found.push({ title, url });
      return webAnswer(results);
    }
    if (asked.name === "get_book_passage") {
      const text = tools.bookPassages ? await tools.bookPassages(asked.args.query) : "";
      return text ? `<passages>\n${text}\n</passages>` : "Nothing was found in the book. Say so, and don't guess what it says.";
    }
    return evaluationAnswer(asked.args.answer, asked.args.key_points);
  } catch (error) {
    if (signal.aborted) throw error;
    console.error(`Tutor tool ${call.name} failed`, (error as Error).message);
    return UNUSABLE;
  }
}

/**
 * Answers the reader, and lets Professor Bee search the web, look in the book and check answers on the way.
 * `chat` carries the system prompt, so the lesson rules live with the caller.
 */
export async function runTutor(chat: Omit<ChatRequest, "tools" | "turns" | "onCall" | "mayCall" | "signal">, signal: AbortSignal, tools: TutorTools = {}, { onText, onTool, onSources }: TutorHears = {}): Promise<{ answer: string; cut: boolean; sources: TutorSource[] }> {
  let offered = [...(tools.noWeb ? [] : [SEARCH_WEB]), EVALUATE_ANSWER, ...(tools.bookPassages ? [GET_BOOK_PASSAGE] : [])];
  const turns: ToolTurn[] = [];
  const sources: TutorSource[] = [];
  for (;;) {
    let answer = "";
    let asked = null as ToolCall | null;
    let cut = false;
    try {
      const pieces = chatStream({ ...chat, signal, tools: offered, mayCall: turns.length < MOST_CALLS, turns, onCall: (call) => { asked = call; } }, chat.think ? 100_000 : undefined);
      for (let next = await pieces.next(); ; next = await pieces.next()) {
        if (next.done) {
          cut = next.value;
          break;
        }
        answer += next.value;
        onText?.(next.value);
      }
    } catch (error) {
      // Tools are an extra. If they are what went wrong, answer without them.
      if (offered.length && !answer && error instanceof SarvamError && error.code === "failed") {
        offered = [];
        turns.length = 0;
        continue;
      }
      throw error;
    }
    if (!asked || turns.length >= MOST_CALLS) return { answer, cut, sources };
    onTool?.(asked.name);
    turns.push({ call: asked, answer: await runTool(asked, tools, signal, sources) });
    onSources?.([...sources]);
  }
}
