import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFullReader } from "@/lib/community/guard";
import { ChatRoom } from "@/components/community/ChatRoom";

interface Props {
  params: Promise<{ channelId: string }>;
}

export const metadata: Metadata = { title: "Chat Room" };

export default async function ChannelPage({ params }: Props) {
  const { channelId } = await params;
  const { supabase } = await requireFullReader();

  let resolvedChannelId = channelId;
  let title = "Chat Room";
  let subtitle = "Live community discussion";
  let bookTitle: string | undefined;
  let isAdmin = false;

  if (channelId.startsWith("book_")) {
    const bookId = channelId.slice(5);
    const [chanRes, bookRes] = await Promise.all([
      supabase.rpc("get_or_create_book_channel", { p_book_id: bookId }),
      supabase.from("books").select("title, author").eq("id", bookId).maybeSingle(),
    ]);
    if (chanRes.error || !chanRes.data) notFound();
    resolvedChannelId = chanRes.data as string;
    title = bookRes.data?.title ?? "Book Discussion";
    bookTitle = bookRes.data?.title;
    subtitle = `Discussion for ${bookRes.data?.author ? `by ${bookRes.data.author}` : "this book"}`;
  } else if (channelId.startsWith("group_")) {
    const groupId = channelId.slice(6);
    const [chanRes, groupRes, homeRes] = await Promise.all([
      supabase.rpc("get_or_create_group_channel", { p_group_id: groupId }),
      supabase.from("groups").select("name").eq("id", groupId).maybeSingle(),
      supabase.rpc("group_home", { this_group: groupId }),
    ]);
    if (chanRes.error || !chanRes.data) notFound();
    resolvedChannelId = chanRes.data as string;
    isAdmin = (homeRes.data as { isAdmin?: boolean } | null)?.isAdmin === true;
    title = groupRes.data?.name ? `${groupRes.data.name} General Chat` : "Club Chat";
    subtitle = "Club conversation";
  }

  return (
    <div>
      <ChatRoom
        channelId={resolvedChannelId}
        title={title}
        subtitle={subtitle}
        bookTitle={bookTitle}
        canModerate={isAdmin}
        canPoll={isAdmin}
      />
    </div>
  );
}
