import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFullReader } from "@/lib/community/guard";
import { ErrorState } from "@/components/community/ErrorState";
import { ReadingRoomView } from "@/components/community/ReadingRoomView";
import { roomMessage, type ReadingRoomDetail } from "@/lib/community/rooms";

interface Props {
  params: Promise<{ roomId: string }>;
  searchParams: Promise<{ code?: string }>;
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: `Reading Room | Readora Community`,
  };
}

export default async function ReadingRoomPage({ params, searchParams }: Props) {
  const { roomId } = await params;
  const { code } = await searchParams;
  const { supabase } = await requireFullReader();

  // Joining again is fine, and tells the room this reader is back. rpc() returns its error, it doesn't throw.
  const joined = await supabase.rpc("join_reading_room", { p_room_id: roomId, p_invite_code: code?.trim().toLowerCase() || null });
  if (joined.error) {
    if (joined.error.message === "room_not_found" || joined.error.code === "22P02") notFound();
    return <ErrorState title="You can't go in yet" message={roomMessage(joined.error)} action={<Link className="button" href="/community/rooms">Back to the rooms</Link>} />;
  }

  const { data, error } = await supabase.rpc("reading_room_home", { p_room_id: roomId });
  if (error || !data) notFound();

  const detail = data as ReadingRoomDetail;

  return <ReadingRoomView initialDetail={detail} />;
}
