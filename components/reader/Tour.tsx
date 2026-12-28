import Link from "next/link";
import type { TourStep } from "@/lib/tour";

interface Props {
  step: TourStep;
  /** The card the visitor kept. */
  cardId: string;
  onListen: () => void;
  onTalk: () => void;
  onClose: () => void;
}

const SAYS: Record<TourStep, string> = {
  listen: "Hear two hosts talk about this story. Stop whenever you like.",
  talk: "Tell BookieBee what you think, out loud or by typing, in English or Tamil.",
  card: "Your conversation is saved. Turn it into a card you can keep.",
  kept: "You kept your first idea. BookieBee will bring it back when it's useful.",
};

/** Three steps through the heart of Readora, for someone who has a minute. Each one opens what every reader has. */
export function Tour({ step, cardId, onListen, onTalk, onClose }: Props) {
  const at = ["listen", "talk", "card", "kept"].indexOf(step);
  const state = (n: number) => ({ "data-done": at > n || undefined, "aria-current": at === n ? ("step" as const) : undefined });
  return (
    <section className="notice analysis tour" aria-label="Try Readora in a minute">
      <ol>
        <li {...state(0)}><button onClick={onListen}>Listen</button></li>
        <li {...state(1)}><button onClick={onTalk}>Talk</button></li>
        <li {...state(2)}>{step === "card" ? <Link href="/library/cards">Keep a card</Link> : cardId ? <Link href={`/library/cards/${cardId}`}>See your card</Link> : <span>Keep a card</span>}</li>
      </ol>
      <p role="status">{SAYS[step]}</p>
      <button className="link" onClick={onClose}>{step === "kept" ? "Read the story" : "Skip"}</button>
    </section>
  );
}
