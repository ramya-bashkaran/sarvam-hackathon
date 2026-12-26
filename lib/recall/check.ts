import type { RecallCard } from "./types";

const tidy = (text: string) => text.replace(/\s*\[[\d,\s]+\]/g, "").replace(/[*#_`]/g, "").replace(/\s+/g, " ").trim();
const plain = (text: string) => text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

export const CHOICES = 4;

/** Other cards to choose from: the reader's own, in the same language first. */
export function pickOthers(card: RecallCard, cards: RecallCard[], random = Math.random): RecallCard[] {
  const names = new Set([plain(card.name)]);
  return cards
    .filter((c) => c.id !== card.id)
    .map((c) => ({ c, order: (c.language === card.language ? 0 : 1) + random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ c }) => c)
    .filter((c) => !names.has(plain(c.name)) && names.add(plain(c.name)))
    .slice(0, CHOICES - 1);
}

/** A situation is usable when it is a sensible length, doesn't name the card, and any made-up choices are different. */
export function checkSituation(raw: { situation: string; why: string; other_names: string[] }, card: RecallCard, others: RecallCard[]) {
  const situation = tidy(raw.situation);
  const name = plain(card.name);
  if (situation.length < 60 || situation.length > 1200 || (name.length > 3 && ` ${plain(situation)} `.includes(` ${name} `))) return null;
  const names = new Set([name, ...others.map((o) => plain(o.name))]);
  const made = raw.other_names.map((n) => tidy(n).slice(0, 80)).filter((n) => plain(n) && !names.has(plain(n)) && names.add(plain(n))).slice(0, CHOICES - 1 - others.length);
  if (others.length + made.length < CHOICES - 1) return null;
  return { situation, why: tidy(raw.why).slice(0, 400), made };
}

/** Puts the right card somewhere among the others. */
export function mix(right: string, wrong: string[], random = Math.random): { options: string[]; answer: number } {
  const answer = Math.floor(random() * (wrong.length + 1));
  return { options: [...wrong.slice(0, answer), right, ...wrong.slice(answer)], answer };
}
