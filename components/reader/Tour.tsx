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
  use: "You kept your first idea. Now see if you can use it in a real situation.",
  done: "That's Readora. Your card comes back tomorrow, so the idea stays with you.",
};

/** Four steps through the heart of Readora, for someone who has a minute. Each one opens what every reader has. */
export function Tour({ step, cardId, onListen, onTalk, onClose }: Props) {
  const at = ["listen", "talk", "card", "use", "done"].indexOf(step);
  const state = (n: number) => ({ "data-done": at > n || undefined, "aria-current": at === n ? ("step" as const) : undefined });
  return (
    <section className="notice analysis tour" aria-label="Try Readora in a minute">
      <ol>
        <li {...state(0)}><button onClick={onListen}>Listen</button></li>
        <li {...state(1)}><button onClick={onTalk}>Talk</button></li>
        <li {...state(2)}>{step === "card" ? <Link href="/library/cards">Keep a card</Link> : cardId ? <Link href={`/library/cards/${cardId}`}>Your card</Link> : <span>Keep a card</span>}</li>
        <li {...state(3)}>{step === "use" && cardId ? <Link href={`/practise?card=${cardId}`}>Use it</Link> : <span>Use it</span>}</li>
      </ol>
      <p role="status">{SAYS[step]}</p>
      <button className="link" onClick={onClose}>{at > 2 ? "Read the story" : "Skip"}</button>
    </section>
  );
}
