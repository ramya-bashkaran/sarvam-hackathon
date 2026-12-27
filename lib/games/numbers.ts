import type { BuilderPuzzle, EquationPuzzle, NumberPuzzle } from "./types";

const upTo = (max: number, random: () => number) => 1 + Math.floor(random() * max);

/** What can truthfully be said about a number, from vague to telling. */
export function cluesFor(n: number): string[] {
  const digits = [...String(n)].map(Number);
  const factor = [10, 9, 7, 5, 3].find((f) => n > f && n % f === 0);
  return [
    factor ? `It can be divided by ${factor}.` : `It's an ${n % 2 ? "odd" : "even"} number.`,
    digits.length > 1 ? `Its digits add up to ${digits.reduce((a, b) => a + b)}.` : "It has only one digit.",
  ];
}

export function makeNumber(hard: boolean, random = Math.random): { puzzle: NumberPuzzle; key: { number: number; clues: string[] } } {
  const max = hard ? 500 : 100;
  const number = upTo(max, random);
  return { puzzle: { max, tries: hard ? 8 : 7 }, key: { number, clues: cluesFor(number) } };
}

const SIGNS = { "+": (a: number, b: number) => a + b, "-": (a: number, b: number) => a - b, "×": (a: number, b: number) => a * b };
type Sign = keyof typeof SIGNS;

/** The sum on the left of an equals sign, with × done before + and -. */
function sum(left: string): number {
  return left
    .split(/(?=[+-])/)
    .reduce((total, term) => {
      const product = term.replace(/^[+-]/, "").split("×").reduce((p, n) => p * Number(n), 1);
      return term.startsWith("-") ? total - product : total + product;
    }, 0);
}

/** What is wrong with an equation, in words for the player. Empty when it's a true one. */
export function equationProblem(text: string, size: number): string {
  if (text.length !== size) return `Fill all ${size} places.`;
  const parts = /^(\d+(?:[+×-]\d+)+)=(\d+)$/.exec(text);
  if (!parts) return "Write it like 12+5=17 or 6×2-4=8: a sum, one equals, then the answer.";
  const [, left, answer] = parts;
  if ([...left.split(/[+×-]/), answer].some((n) => n.length > 1 && n.startsWith("0"))) return "A number can't start with 0.";
  return sum(left) === Number(answer) ? "" : `${left.replace(/([+×-])/g, " $1 ")} isn't ${answer}.`;
}

/** A true equation that fills the row exactly. Order doesn't matter for + and ×, so both ways count. */
export function makeEquation(hard: boolean, random = Math.random): { puzzle: EquationPuzzle; key: string[] } {
  const size = hard ? 8 : 7;
  const puzzle = { size, tries: 6 };
  for (let n = 0; n < 5000; n++) {
    const sign = (Object.keys(SIGNS) as Sign[])[Math.floor(random() * 3)];
    const a = upTo(99, random), b = upTo(99, random), c = SIGNS[sign](a, b);
    const text = `${a}${sign}${b}=${c}`;
    // Multiplying by 1, or an answer below 1, gives too little to work out.
    if (text.length !== size || c < 1 || a === 1 || b === 1) continue;
    return { puzzle, key: sign === "-" || a === b ? [text] : [text, `${b}${sign}${a}=${c}`] };
  }
  return { puzzle, key: hard ? ["48+27=75", "27+48=75"] : ["12+5=17", "5+12=17"] };
}

/** Whether a word can be spelled with these letters, using each once. */
export function fits(word: string, letters: string[]): boolean {
  const spare = [...letters];
  return [...word].every((c) => {
    const i = spare.indexOf(c);
    if (i >= 0) spare.splice(i, 1);
    return i >= 0;
  });
}

/** Letters from one everyday word that hide at least twice as many everyday words as the player needs. */
export function makeBuilder(list: { common: string[]; rest: string[] }, hard: boolean, random = Math.random): { puzzle: BuilderPuzzle; key: string[] } {
  const need = hard ? 8 : 5;
  const long = list.common.filter((w) => w.length === (hard ? 7 : 6));
  let best: { letters: string[]; common: string[] } | null = null;
  for (let n = 0; n < 60; n++) {
    const letters = [...long[Math.floor(random() * long.length)]];
    const common = list.common.filter((w) => fits(w, letters));
    if (!best || common.length > best.common.length) best = { letters, common };
    if (common.length >= need * 2) break;
  }
  const { letters, common } = best!;
  // In alphabetical order, the letters give nothing away.
  return { puzzle: { letters: letters.sort(), need }, key: [...common.sort((a, b) => b.length - a.length), ...list.rest.filter((w) => fits(w, letters))] };
}
