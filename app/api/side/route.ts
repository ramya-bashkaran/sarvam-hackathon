import { createHash } from "node:crypto";
import { BeeProblem, checkReading, must } from "@/lib/bee/prepare";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { inEnglishLetters, translateAll, TRANSLATOR } from "@/lib/sarvam/translate";
import { needsWork, sideRequest, type SideAnswer, type SideLine } from "@/lib/side";
import { getReader } from "@/lib/supabase/server";
import { explain, problem } from "@/lib/talk/answer";

export const maxDuration = 120;

const FULL = "That's all the side by side for today. It starts again tomorrow, and your book is always open.";
/** How many paragraphs are worked on at once. */
const TOGETHER = 3;

/** The open page's paragraphs in another language or script. Each is made once, then reused. */
export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to read side by side.");
  const parsed = sideRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "Something went wrong. Reload the page and try again.");
  const { bookId, chapter, into } = parsed.data;

  try {
    await checkReading(supabase, reader.id, { bookId, chapter, wholeBook: false });
    const row = must(await supabase.from("chapters").select("paragraphs").eq("book_id", bookId).eq("position", chapter).maybeSingle()) as { paragraphs: string[] } | null;
    const asked = [...new Set(parsed.data.paragraphs)].filter((p) => row?.paragraphs[p]).sort((a, b) => a - b);
    const key = { book_id: bookId, chapter_position: chapter, side: into };
    const saved = must(await supabase.from("side_texts").select("paragraph, version, content").match(key).in("paragraph", asked)) as { paragraph: number; version: string; content: string }[];

    const lines: SideLine[] = [];
    const todo: { paragraph: number; text: string; version: string }[] = [];
    for (const paragraph of asked) {
      const text = row!.paragraphs[paragraph];
      const version = createHash("sha256").update(`${into === "letters" ? "letters" : TRANSLATOR}\n${text}`).digest("hex").slice(0, 16);
      const found = saved.find((s) => s.paragraph === paragraph && s.version === version);
      if (found) lines.push({ paragraph, text: found.content });
      else if (needsWork(text, into)) todo.push({ paragraph, text, version });
      else lines.push({ paragraph, text });
    }

    // What is ready is still worth showing when the rest can't be made.
    let stopped: Error | null = todo.length && !sarvamIsReady() ? new SarvamError("setup") : null;
    const work = async () => {
      for (let next = todo.shift(); next && !stopped; next = todo.shift()) {
        const { paragraph, text, version } = next;
        try {
          if (!must(await supabase.rpc("claim_side", { characters: text.length }))) throw new BeeProblem(429, FULL);
          const made = await (into === "letters" ? inEnglishLetters(text) : translateAll(text, into === "en" ? "en-IN" : "ta-IN"));
          const content = made.slice(0, 12_000);
          lines.push({ paragraph, text: content });
          const { error } = await supabase.from("side_texts").insert({ ...key, paragraph, version, content });
          if (error && error.code !== "23505") console.error("Could not save a side by side paragraph", error.message);
        } catch (error) {
          stopped ??= error as Error;
        }
      }
    };
    await Promise.all(Array.from({ length: TOGETHER }, work));

    if (stopped && !lines.length) throw stopped;
    if (stopped && !(stopped instanceof BeeProblem || stopped instanceof SarvamError)) console.error("Side by side stopped early", stopped);
    return Response.json({
      lines: lines.sort((a, b) => a.paragraph - b.paragraph),
      ...(stopped && { message: stopped instanceof BeeProblem || stopped instanceof SarvamError ? stopped.message : "We couldn't finish this page. Try again." }),
    } satisfies SideAnswer);
  } catch (error) {
    return explain(error);
  }
}
