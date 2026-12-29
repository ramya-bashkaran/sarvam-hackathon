"use client";
import { Bee } from "@/components/bee/Bee";

/** What a reader sees when a page fails. `onRetry` fetches it again. */
export function PageError({ tall = false, onRetry }: { tall?: boolean; onRetry: () => void }) {
  return (
    <div className={tall ? "empty tall" : "empty"} role="alert">
      <Bee outfit="study" />
      <h1>This page didn&apos;t load</h1>
      <p>Your books and notes are safe. Check your connection and try again.</p>
      <button className="button" onClick={onRetry}>Try again</button>
    </div>
  );
}
