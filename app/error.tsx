"use client";
import { Bee } from "@/components/bee/Bee";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="empty tall">
      <Bee outfit="study" />
      <h1>This page didn&apos;t load</h1>
      <p>Your books and notes are safe. Check your connection and try again.</p>
      <button className="button" onClick={reset}>Try again</button>
    </main>
  );
}
