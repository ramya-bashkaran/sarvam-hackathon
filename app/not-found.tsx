import Link from "next/link";
import { Bee } from "@/components/bee/Bee";

export default function NotFound() {
  return (
    <main className="empty tall">
      <Bee outfit="mystery" />
      <h1>We couldn&apos;t find that page</h1>
      <p>The book may have been removed, or the link may be wrong.</p>
      <Link className="button" href="/library">Go to your library</Link>
    </main>
  );
}
