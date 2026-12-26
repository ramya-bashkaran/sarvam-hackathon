import type { Metadata } from "next";
import { Bee } from "@/components/bee/Bee";

export const metadata: Metadata = { title: "Community" };

export default function CommunityPage() {
  return (
    <>
      <h1>Community</h1>
      <section className="empty">
        <Bee outfit="children" size={132} />
        <h2>Reading groups are coming next</h2>
        <p>You&apos;ll be able to invite friends, read the same book and talk about each chapter without spoilers.</p>
      </section>
    </>
  );
}
