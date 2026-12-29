import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CardDetail } from "@/components/cards/CardDetail";
import { CARD_COLUMNS, type Card, type CardLink } from "@/lib/cards/types";
import { requireReader } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Card" };

export default async function CardPage({ params }: PageProps<"/library/cards/[cardId]">) {
  const { cardId } = await params;
  if (!z.uuid().safeParse(cardId).success) notFound();
  const { supabase, reader } = await requireReader();
  const [card, to, from] = await Promise.all([
    supabase.from("cards").select(CARD_COLUMNS).eq("id", cardId).eq("user_id", reader.id).maybeSingle(),
    supabase.from("card_links").select("reason, cards!card_links_linked_id_fkey(id, name)").eq("card_id", cardId),
    supabase.from("card_links").select("reason, cards!card_links_card_id_fkey(id, name)").eq("linked_id", cardId),
  ]);
  const problem = card.error ?? to.error ?? from.error;
  if (problem) throw new Error(`Could not open the card: ${problem.message}`);
  if (!card.data) notFound();

  // A link shows on both cards.
  const rows = [...to.data!, ...from.data!] as unknown as { reason: string; cards: { id: string; name: string } }[];
  const links = rows.map(({ reason, cards }): CardLink => ({ ...cards, reason }));
  return (
    <>
      <Link href="/library/cards">All cards</Link>
      <CardDetail card={card.data as unknown as Card} links={links} />
      <Link className="button quiet" href={`/practise?card=${cardId}`}>Try this card now</Link>
    </>
  );
}
