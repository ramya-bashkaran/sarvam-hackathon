import { z } from "zod";
import { LANGUAGES, type Language } from "@/lib/languages";

export const talkRequest = z.object({
  bookId: z.uuid(),
  chapter: z.int().min(0).max(599),
  language: z.enum(LANGUAGES),
  mode: z.enum(["voice", "type"]),
});

export const MAX_REPLY = 1000;
/** `position` is where the browser expects this line to go, so a reply that is sent again isn't added twice. */
export const talkReply = z.object({ text: z.string().trim().min(1).max(MAX_REPLY), position: z.int().min(0).max(500).optional() });

/** One turn. `position` is its place in the conversation. */
export interface TalkLine {
  position: number;
  role: "reader" | "bee";
  content: string;
}

/** Everything the browser needs to hold one conversation. */
export interface TalkStart {
  talkId: string;
  language: Language;
  lines: TalkLine[];
  /** What BookieBee's voice agent is told. Null when talking by typing. */
  variables: Record<string, string> | null;
}

export const MAX_LINE = 4000;
/** Long enough for a full conversation, short enough to protect the credits. */
export const MAX_LINES = 60;
export const CALL_SECONDS = 5 * 60;

/**
 * Adds something heard to the conversation, and returns the line it changed.
 * Speech arrives in pieces, so pieces from the same speaker join into one turn.
 */
export function hear(lines: TalkLine[], role: TalkLine["role"], heard: string): { lines: TalkLine[]; changed: TalkLine | null } {
  const text = heard.trim();
  const last = lines.at(-1);
  if (!text) return { lines, changed: null };
  if (last?.role !== role) {
    if ((last?.position ?? -1) >= 199) return { lines, changed: null };
    const line = { position: (last?.position ?? -1) + 1, role, content: text.slice(0, MAX_LINE) };
    return { lines: [...lines, line], changed: line };
  }
  // The greeting is written down before BookieBee says it, and a corrected piece repeats the earlier one.
  const same = plain(last.content);
  const next = plain(text);
  if (same.endsWith(next) || (lines.length === 1 && same.includes(next))) return { lines, changed: null };
  const content = (next.startsWith(same) ? text : `${last.content} ${text}`).slice(0, MAX_LINE);
  const line = { ...last, content };
  return { lines: [...lines.slice(0, -1), line], changed: line };
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
