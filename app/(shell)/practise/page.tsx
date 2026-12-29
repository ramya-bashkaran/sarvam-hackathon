import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { CardRecall } from "@/components/practise/CardRecall";
import { WordCards } from "@/components/practise/WordCards";
import { WordSource } from "@/components/games/WordSource";
import { wordChapters } from "@/lib/games/source";
import { getLibrary } from "@/lib/library";
import { today, WORD_COLUMNS, type WordReview } from "@/lib/recall/types";
import { requireReader } from "@/lib/supabase/server";
import { asLanguage } from "@/lib/languages";

export const metadata: Metadata = { title: "Practise" };

export default async function PractisePage({ searchParams }: { searchParams: Promise<{ book?: string; chapter?: string; card?: string }> }) {
  const { supabase, reader } = await requireReader();
  const day = today();
  const [asked, library, cards, dueCards, words, profile] = await Promise.all([
    searchParams, getLibrary(supabase),
    supabase.from("cards").select("id", { count: "exact", head: true }).eq("user_id", reader.id),
    supabase.from("reviews").select("id", { count: "exact", head: true }).not("card_id", "is", null).lte("due", day),
    supabase.from("reviews").select(WORD_COLUMNS).not("word", "is", null).lte("due", day).order("due").order("created_at").limit(20),
    supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle(),
  ]);
  const problem = cards.error ?? dueCards.error ?? words.error;
  if (problem) throw new Error(`Could not load practice: ${problem.message}`);
  const { item, at, chapters } = await wordChapters(supabase, library, asked);

  const card = z.uuid().safeParse(asked.card).data;

  return (
    <>
      <h1>Practise</h1>
      <CardRecall key={card} cardId={card} due={dueCards.count ?? 0} total={cards.count ?? 0} />
      <section className="card stack">
        <h2>Words from your books</h2>
        {(item && at) || words.data?.length
          ? (
            <WordCards ready={words.data as WordReview[]} source={item && at ? { bookId: item.book_id, chapter: at.position } : null} preferred={asLanguage(profile.data?.language)}>
              {item && at && <WordSource path="/practise" books={library.map((i) => ({ id: i.book_id, title: i.books.title }))} book={item.book_id} chapters={chapters} chapter={at.position} />}
            </WordCards>
          )
          : <p><Link href="/library">Add a book</Link> and read a little to learn its words.</p>}
      </section>
    </>
  );
}
