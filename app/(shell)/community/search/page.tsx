import type { Metadata } from "next";
import { requireFullReader } from "@/lib/community/guard";
import { SearchView } from "@/components/community/SearchView";

export const metadata: Metadata = {
  title: "Search | Readora Community",
  description: "Find clubs, reading rooms, book chats and competitions by name or genre.",
};

export default async function SearchPage() {
  await requireFullReader();
  return <SearchView />;
}
