"use client";
import { useEffect, useRef, useState } from "react";
import type { Game, Won } from "@/lib/games/types";
import { createClient } from "@/lib/supabase/client";

export function Match({ game, onEnd }: { game: Extract<Game, { kind: "match" }>; onEnd: (won: Won) => void }) {
  const { cards } = game.puzzle;
  const [open, setOpen] = useState<number[]>([]);
  const [found, setFound] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [said, setSaid] = useState("");
  const [trouble, setTrouble] = useState("");
  const [over, setOver] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function finish(count: number) {
    setTrouble("");
    const { data, error } = await createClient().rpc("finish_match", { game: game.id, moves: count });
    if (error) setTrouble("We couldn't save your win.");
    else {
      setOver(true);
      onEnd(data as Won);
    }
  }

  function turn(i: number) {
    // A third card turns the last two back over, so nobody has to wait.
    clearTimeout(timer.current);
    const shown = open.length === 2 ? [] : open;
    if (shown.length === 0) {
      setOpen([i]);
      return setSaid("");
    }
    const [first] = shown;
    const count = moves + 1;
    setMoves(count);
    setOpen([first, i]);
    if (cards[first].pair === cards[i].pair) {
      const pairs = [...found, cards[i].pair];
      setFound(pairs);
      setOpen([]);
      setSaid("That's a pair.");
      if (pairs.length * 2 === cards.length) void finish(count);
    } else {
      setSaid("Not a pair.");
      timer.current = setTimeout(() => setOpen([]), 2200);
    }
  }

  return (
    <section className="stack" aria-label="Cards">
      <p className="row spread"><span>{found.length} of {cards.length / 2} pairs</span><span className="muted">{moves} {moves === 1 ? "turn" : "turns"}</span></p>
      <ol className="match-cards">
        {cards.map((card, i) => {
          const done = found.includes(card.pair);
          const up = done || open.includes(i);
          return (
            <li key={i}>
              <button data-up={up || undefined} data-done={done || undefined} disabled={done} aria-disabled={up || undefined}
                aria-label={up ? undefined : `Card ${i + 1}, face down`} onClick={() => { if (!up) turn(i); }}>
                {up ? <span className={card.word ? "match-word" : undefined}>{card.text}</span> : <span aria-hidden="true">?</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="muted" role="status">{over ? "Every pair found." : said}</p>
      {trouble && <p className="error" role="alert">{trouble} <button className="link" onClick={() => void finish(moves)}>Try again</button></p>}
    </section>
  );
}
