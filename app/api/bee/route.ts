import { splitLongParagraph } from "@/lib/books/text";
import { BeeProblem, checkReading, prepareChat } from "@/lib/bee/prepare";
import { beeRequest, readSources, usedSources, type BeeRequest, type Source } from "@/lib/bee/types";
import { answerWithLooks } from "@/lib/bee/look";
import { fits } from "@/lib/check";
import { sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { type Target, translate } from "@/lib/sarvam/translate";
import { streamEvents } from "@/lib/bee/stream";
import { getReader } from "@/lib/supabase/server";
import { isIndian } from "@/lib/languages";

/** "Go deeper" can take over a minute. */
export const maxDuration = 120;

const problem = (status: number, message: string) => Response.json({ message }, { status });

export async function POST(httpRequest: Request) {
  const { supabase, reader } = await getReader();
  if (!reader) return problem(401, "Sign in to talk to BookieBee.");
  const parsed = beeRequest.safeParse(await httpRequest.json().catch(() => null));
  if (!parsed.success) return problem(400, "BookieBee didn't understand that. Select a shorter passage or ask a shorter question.");
  const request = parsed.data;

  try {
    const reading = await checkReading(supabase, reader.id, request);
    const profile = await supabase.from("profiles").select("level").eq("id", reader.id).maybeSingle();
    const level = profile.data?.level === "experienced" ? "experienced" : "beginner";

    if (request.action === "summarise") {
      const saved = await supabase.from("chapter_summaries").select("content, sources").eq("user_id", reader.id).eq("book_id", request.bookId)
        .eq("chapter_position", request.chapter).eq("language", request.language).eq("level", level).maybeSingle();
      const summary = saved.data;
      if (summary) {
        return streamEvents(httpRequest.signal, async (send) => {
          send({ type: "sources", sources: readSources(summary.sources) });
          send({ type: "text", text: summary.content });
          send({ type: "done", cut: false, partial: false });
        });
      }
    }

    if (!sarvamIsReady()) throw new SarvamError("setup");
    const prepared = request.action === "translate" ? null : await prepareChat(supabase, reader.id, request, reading, level);
    const left = await supabase.rpc("use_ai_allowance");
    if (left.error) throw new Error(left.error.message);
    if (left.data < 0) return problem(429, "BookieBee has answered all the questions it can today. Come back tomorrow.");

    return streamEvents(httpRequest.signal, async (send, signal) => {
      let answer = "";
      let cut = false;
      let sources: Source[] = [];
      if (prepared) {
        sources = prepared.sources;
        send({ type: "sources", sources });
        const mayLook = async () => {
          const { data, error } = await supabase.rpc("use_ai_allowance");
          return !error && data >= 0;
        };
        ({ answer, cut, sources } = await answerWithLooks(prepared, signal, mayLook, {
          onText: (text) => send({ type: "text", text }),
          onLook: () => send({ type: "looking" }),
          onSources: (more) => send({ type: "sources", sources: more }),
        }));
      } else {
        // An Indian language becomes English. English becomes the reader's language, or Tamil if that is English too.
        const target: Target = isIndian(request.quote) ? "en-IN" : `${request.language === "en" ? "ta" : request.language}-IN`;
        for (const part of splitLongParagraph(request.quote, 900)) {
          const text = `${answer ? " " : ""}${await translate(part, target, signal)}`;
          answer += text;
          send({ type: "text", text });
        }
      }
      answer = answer.trim().slice(0, 12_000);
      if (!answer) throw new SarvamError("invalid");

      const used = usedSources(answer, sources);
      const row = { user_id: reader.id, book_id: request.bookId, chapter_position: request.chapter };
      const partial = prepared?.partial ?? false;
      const kept = ({ error }: { error: { message: string } | null }) => error && console.error("Could not save BookieBee's answer", error.message);
      // Both rows need the same fields, or the database fills the gaps with nulls.
      kept(await supabase.from("bee_messages").insert([
        { ...row, role: "reader", action: request.action, content: readerText(request), quote: request.quote, sources: [] },
        { ...row, role: "bee", action: request.action, content: answer, quote: "", sources: used },
      ]));
      send({ type: "done", cut, partial });
      // Only a summary the chapter supports is kept for next time. The reader already has this one.
      if (request.action === "summarise" && !cut && !partial && prepared && (await fits(supabase, prepared.read, answer))) {
        kept(await supabase.from("chapter_summaries").insert({ ...row, language: request.language, level, content: answer, sources: used }));
      }
    });
  } catch (error) {
    if (error instanceof BeeProblem) return problem(error.status, error.message);
    if (error instanceof SarvamError) return problem(503, error.message);
    console.error("BookieBee failed", error);
    return problem(500, "Something went wrong. Try again.");
  }
}

function readerText(request: BeeRequest): string {
  return request.question || { explain: "Explain this", simplify: "Make this simpler", translate: "Translate this", summarise: "Summarise this chapter", ask: "" }[request.action];
}
