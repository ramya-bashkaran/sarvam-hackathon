import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { GameRoom } from "@/components/games/GameRoom";
import { Arcade } from "@/components/play/Arcade";
import { ABOUT, GAMES, type GameKind } from "@/lib/games/types";
import { requireReader } from "@/lib/supabase/server";
import { asLanguage } from "@/lib/languages";

interface Props {
  params: Promise<{ kind: string }>;
  searchParams: Promise<{ book?: string; chapter?: string }>;
}
const known = (kind: string): kind is GameKind => (GAMES as readonly string[]).includes(kind);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind } = await params;
  return { title: known(kind) ? ABOUT[kind].name : "Games" };
}

export default async function GamePage({ params, searchParams }: Props) {
  const [{ kind }, { book, chapter }] = await Promise.all([params, searchParams]);
  if (!known(kind)) notFound();
  const { supabase, reader } = await requireReader();
  if (ABOUT[kind].words && (!book || !/^\d{1,3}$/.test(chapter ?? ""))) redirect("/play");
  const { data } = await supabase.from("profiles").select("language").eq("id", reader.id).maybeSingle();
  return <Arcade><GameRoom kind={kind} bookId={book} chapter={chapter === undefined ? undefined : Number(chapter)} preferred={asLanguage(data?.language)} /></Arcade>;
}
