import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFullReader } from "@/lib/community/guard";
import { ReadingRoomView } from "@/components/community/ReadingRoomView";
import type { ReadingRoomDetail } from "@/lib/community/rooms";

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

  // Try to join the room first (handles auto-join for public or via invite code)
  try {
    await supabase.rpc("join_reading_room", {
      p_room_id: roomId,
      p_invite_code: code || null,
    });
  } catch {
    // If not allowed, reading_room_home will handle permission check
  }

  const { data, error } = await supabase.rpc("reading_room_home", {
    p_room_id: roomId,
  });

  if (error || !data) {
    notFound();
  }

  const detail = data as ReadingRoomDetail;

  return <ReadingRoomView initialDetail={detail} />;
}
