/** When each word of a clip is said: seconds from its start, then where the word begins and ends in the clip's text. */
export type Times = [seconds: number, from: number, to: number][];

export interface HeardWord {
  text: string;
  start: number;
  end: number;
}

/** Letters and numbers only, so "wall," and "Wall" are the same word. */
const plain = (word: string) => word.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");

/** How alike two words are: 1 for the same, 0 for nothing in common. */
function alike(a: string, b: string): number {
  if (a === b) return 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

/** Two words count as a pair from here up. Sarvam may spell a name its own way. */
const PAIR = 0.6;
/** With fewer of the book's words found than this, the times are more likely wrong than right. */
const ENOUGH = 0.5;

/**
 * Matches what Sarvam heard with the book's own words, in order, and works out when each one is said.
 * Words it missed, or wrote another way such as "3" for "three", get a time between their neighbours. Null when too little matches.
 */
export function timeWords(text: string, heard: HeardWord[]): Times | null {
  const book = [...text.matchAll(/\S+/g)].map((m) => ({ from: m.index, to: m.index + m[0].length, plain: plain(m[0]) })).filter((w) => w.plain);
  const said = heard.map((w) => ({ start: w.start, end: w.end, plain: plain(w.text) })).filter((w) => w.plain);
  if (!book.length || !said.length) return null;

  // The best pairing in order: each cell holds the best score for the first i book words and first j heard words.
  const likeness = book.map((b) => said.map((s) => alike(b.plain, s.plain)));
  const best = Array.from({ length: book.length + 1 }, () => new Float64Array(said.length + 1));
  for (let i = 1; i <= book.length; i++) {
    for (let j = 1; j <= said.length; j++) {
      const pair = likeness[i - 1][j - 1] >= PAIR ? best[i - 1][j - 1] + likeness[i - 1][j - 1] : -1;
      best[i][j] = Math.max(pair, best[i - 1][j], best[i][j - 1]);
    }
  }
  const starts: (number | null)[] = book.map(() => null);
  let found = 0;
  for (let i = book.length, j = said.length; i > 0 && j > 0;) {
    if (best[i][j] === best[i - 1][j]) i--;
    else if (best[i][j] === best[i][j - 1]) j--;
    else {
      starts[--i] = said[--j].start;
      found++;
    }
  }
  if (found / book.length < ENOUGH) return null;

  // Known points, with the start and the end of the clip as outer ones.
  const points = [{ at: 0, seconds: 0 }, ...book.flatMap((w, i) => (starts[i] === null ? [] : [{ at: w.from, seconds: starts[i]! }])), { at: text.length, seconds: said.at(-1)!.end }];
  let latest = 0;
  return book.map((word, i) => {
    let seconds = starts[i];
    if (seconds === null) {
      const next = points.findIndex((p) => p.at > word.from);
      const [a, b] = [points[next - 1], points[next]];
      seconds = a.seconds + ((b.seconds - a.seconds) * (word.from - a.at)) / Math.max(1, b.at - a.at);
    }
    latest = Math.max(latest, seconds);
    return [Math.round(latest * 100) / 100, word.from, word.to];
  });
}

/** Which word is being said. The first word counts from the very start. */
export function wordAt(times: Times, seconds: number): number {
  return Math.max(0, times.findLastIndex(([start]) => start <= seconds));
}
