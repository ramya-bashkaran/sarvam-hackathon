import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ask, evidence } from "@/lib/check";
import { must } from "@/lib/must";
import type { Question } from "@/lib/sarvam/decide";
import { createAdminClient } from "@/lib/supabase/admin";
import type { TalkLine } from "./types";
import { ABOUT, type Language } from "@/lib/languages";

/** What we can count ourselves. BookieBee should use about 25 words a turn and ask one question, and the reader should talk more. */
export function countTalk(lines: TalkLine[]) {
  const words = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
  const bee = lines.filter((l) => l.role === "bee");
  const [beeWords, readerWords] = [bee, lines.filter((l) => l.role === "reader")].map((all) => all.reduce((sum, l) => sum + words(l.content), 0));
  return {
    bee_words: bee.length ? Math.round(beeWords / bee.length) : 0,
    two_questions: bee.filter((l) => (l.content.match(/\?/g) ?? []).length > 1).length,
    reader_share: Math.round((100 * readerWords) / Math.max(1, beeWords + readerWords)),
  };
}

const QUESTIONS: Record<string, string> = {
  listens: "Does BookieBee respond to what the reader actually said, instead of moving on to its own next question?",
  own_life: "Does BookieBee help the reader find an example from the reader's own life?",
  true_to_book: "Is everything BookieBee says about the book supported by the chapter? Its questions and opinions don't count.",
};
const natural = (name: string) => `Does BookieBee speak everyday spoken ${name}, the way friends talk, and not formal written ${name}?`;

interface Talk {
  id: string;
  voice: boolean;
  language: Language;
  lines: TalkLine[];
  paragraphs: string[];
}

/** Rates a finished talk, so the team can see what to improve. It saves numbers and never words. Nothing waits for it, and nothing depends on it. */
export async function rateTalk(supabase: SupabaseClient, talk: Talk) {
  try {
    const chapter = evidence(talk.paragraphs);
    const spoken = talk.lines.map((l) => `${l.role === "bee" ? "BookieBee" : "Reader"}: ${l.content}`).join("\n");
    const questions = Object.fromEntries(Object.entries({ ...QUESTIONS, ...(talk.language !== "en" && { natural: natural(ABOUT[talk.language].name) }) })
      .filter(([key]) => chapter || key !== "true_to_book")
      .map(([key, instructions]): [string, Question] => [key, { type: "noul", instructions }]));
    const chances = await ask(supabase, { ...(chapter && { chapter }), conversation: spoken }, questions);
    const scores = Object.fromEntries(Object.entries(chances ?? {}).map(([key, { yes }]) => [key, Math.round(yes * 100)]));
    must(await createAdminClient().from("talk_ratings").upsert({ talk_id: talk.id, voice: talk.voice, language: talk.language, ...countTalk(talk.lines), scores }));
  } catch (error) {
    console.error("Could not rate the talk", (error as Error).message);
  }
}
