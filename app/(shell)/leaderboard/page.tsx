import type { Metadata } from "next";
import { Bee } from "@/components/bee/Bee";

export const metadata: Metadata = { title: "Leaderboard" };

export default function LeaderboardPage() {
  return (
    <>
      <h1>Leaderboard</h1>
      <section className="empty">
        <Bee outfit="scifi" size={132} />
        <h2>No rankings yet</h2>
        <p>Once quizzes and games arrive, this page will show how you and your friends are doing each week.</p>
      </section>
    </>
  );
}
