import type { Metadata } from "next";
import Link from "next/link";
import { Bee } from "@/components/bee/Bee";
import { CardTile } from "@/components/cards/CardTile";
import { Drafts, type WaitingDraft } from "@/components/cards/Drafts";
import { LibraryTabs } from "@/components/library/LibraryTabs";
import { CARD_COLUMNS, type Card, type CardDraft } from "@/lib/cards/types";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Cards" };

export default async function CardsPage() {
  const { supabase, reader } = await requireReader();
  const [cardRows, talkRows] = await Promise.all([
    supabase.from("cards").select(CARD_COLUMNS).eq("user_id", reader.id).order("created_at", { ascending: false }).limit(500),
    // Conversations where the reader said something, and hasn't kept or declined a card yet.
    supabase.from("talks").select("id, language, chapter_position, books(title), card_drafts(content), talk_lines!inner(role)")
      .eq("user_id", reader.id).is("card_settled_at", null).eq("talk_lines.role", "reader").order("created_at", { ascending: false }).limit(20),
  ]);
  const problem = cardRows.error ?? talkRows.error;
  if (problem) throw new Error(`Could not load the cards: ${problem.message}`);
  const cards = cardRows.data as unknown as Card[];
  const drafts = (talkRows.data as unknown as { id: string; language: "en" | "ta"; chapter_position: number; books: { title: string } | null; card_drafts: { content: CardDraft } | null }[])
    .map((t): WaitingDraft => ({ talkId: t.id, language: t.language, bookTitle: t.books?.title ?? "", chapter: t.chapter_position, draft: t.card_drafts?.content ?? null }));

  return (
    <>
      <h1>Library</h1>
      <LibraryTabs current="cards" />
      {drafts.length > 0 && <Drafts drafts={drafts} />}
      {cards.length > 0 ? (
        <>
        <p><Link className="button" href="/practise">Practise your cards</Link></p>
        <ul className="model-cards">{cards.map((card) => <li key={card.id}><CardTile card={card} /></li>)}</ul>
        </>
      ) : drafts.length === 0 && (
        <section className="empty">
          <Bee size={132} />
          <h2>Ideas you keep will live here</h2>
          <p>Finish a chapter and talk it through with BookieBee. You&apos;ll turn what you took from it into a card.</p>
          <Link className="button" href="/home">Keep reading</Link>
        </section>
      )}
    </>
  );
}
