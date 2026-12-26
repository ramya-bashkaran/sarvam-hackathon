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
  const [cardRows, draftRows] = await Promise.all([
    supabase.from("cards").select(CARD_COLUMNS).eq("user_id", reader.id).order("created_at", { ascending: false }).limit(500),
    supabase.from("card_drafts").select("talk_id, content, talks!inner(language, books(title))").order("created_at", { ascending: false }).limit(20),
  ]);
  const problem = cardRows.error ?? draftRows.error;
  if (problem) throw new Error(`Could not load the cards: ${problem.message}`);
  const cards = cardRows.data as unknown as Card[];
  const drafts = (draftRows.data as unknown as { talk_id: string; content: CardDraft; talks: { language: "en" | "ta"; books: { title: string } | null } }[])
    .map((d): WaitingDraft => ({ talkId: d.talk_id, language: d.talks.language, bookTitle: d.talks.books?.title ?? "", draft: d.content }));

  return (
    <>
      <h1>Library</h1>
      <LibraryTabs current="cards" />
      {drafts.length > 0 && <Drafts drafts={drafts} />}
      {cards.length > 0 ? (
        <ul className="model-cards">{cards.map((card) => <li key={card.id}><CardTile card={card} /></li>)}</ul>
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
