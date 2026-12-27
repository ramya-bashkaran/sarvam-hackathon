import { detectLanguage, splitLongParagraph } from "@/lib/books/text";
import { BeeProblem, checkReading, prepareChat } from "@/lib/bee/prepare";
import { beeRequest, readSources, usedSources, type BeeRequest, type Source } from "@/lib/bee/types";
import { chatStream, sarvamIsReady, SarvamError } from "@/lib/sarvam/client";
import { translate } from "@/lib/sarvam/translate";
import { streamEvents } from "@/lib/bee/stream";
import { getReader } from "@/lib/supabase/server";

export const maxDuration = 60;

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
        const pieces = chatStream({ ...prepared.chat, signal });
        for (let next = await pieces.next(); ; next = await pieces.next()) {
          if (next.done) {
            cut = next.value;
            break;
          }
          answer += next.value;
          send({ type: "text", text: next.value });
        }
      } else {
        const target = detectLanguage(request.quote) === "ta" ? "en-IN" : "ta-IN";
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
      const saves = [
        // Both rows need the same fields, or the database fills the gaps with nulls.
        supabase.from("bee_messages").insert([
          { ...row, role: "reader", action: request.action, content: readerText(request), quote: request.quote, sources: [] },
          { ...row, role: "bee", action: request.action, content: answer, quote: "", sources: used },
        ]),
        ...(request.action === "summarise" && !cut && !partial
          ? [supabase.from("chapter_summaries").insert({ ...row, language: request.language, level, content: answer, sources: used })]
          : []),
      ];
      for (const saved of await Promise.all(saves)) {
        if (saved.error) console.error("Could not save BookieBee's answer", saved.error.message);
      }
      send({ type: "done", cut, partial });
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
