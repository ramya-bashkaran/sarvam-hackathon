import type { Metadata } from "next";
import { requireFullReader } from "@/lib/community/guard";
import { RoomsHub } from "@/components/community/RoomsHub";
import type { ReadingRoomSummary } from "@/lib/community/rooms";

export const metadata: Metadata = {
  title: "Virtual Reading Rooms | Readora Community",
  description: "Shared 25-minute quiet reading sprints with presence, timers, and weekly streaks.",
};

export default async function ReadingRoomsPage() {
  const { supabase, reader } = await requireFullReader();

  const [roomsRes, streakRes, booksRes, groupsRes] = await Promise.all([
    supabase.rpc("reading_rooms_list", { p_limit: 30 }),
    supabase.rpc("room_user_streak", { p_user_id: reader.id }),
    supabase.from("books").select("id, title, author, owner_id").order("title").limit(200),
    supabase.rpc("groups_list"),
  ]);

  const rooms = (roomsRes.data ?? []) as ReadingRoomSummary[];
  const weeklyStreak = (streakRes.data ?? 0) as number;
  const myBooks = (booksRes.data ?? []).map((b) => ({ id: b.id as string, title: b.title as string, author: b.author as string, ready: b.owner_id === null }));
  const groupsData = (groupsRes.data ?? { mine: [] }) as { mine: { id: string; name: string }[] };

  return (
    <RoomsHub
      initialRooms={rooms}
      weeklyStreak={weeklyStreak}
      myBooks={myBooks}
      myGroups={groupsData.mine ?? []}
    />
  );
}
