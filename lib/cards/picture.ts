/** Lays out a card as a picture. The drawing itself is in `components/cards/CardPicture.tsx`. */

export const PICTURE = { width: 1080, height: 1350, margin: 84 };

export interface Block {
  kind: "name" | "idea" | "label" | "text";
  text: string;
}

/** How wide a piece of text is, in pixels, at a size for one kind of block. */
export type Measure = (text: string, kind: Block["kind"], size: number) => number;

export interface Line {
  kind: Block["kind"];
  text: string;
  size: number;
  /** Where the line's top is. */
  y: number;
}

const SIZE = { name: 84, idea: 52, label: 32, text: 42 };
const LEADING = { name: 1.12, idea: 1.36, label: 1.3, text: 1.36 };
/** Space above each block. */
const ABOVE = { name: 0, idea: 30, label: 40, text: 4 };

/** Breaks text into lines. A word wider than the line is cut between letters, and Tamil letters are never split from their signs. */
export function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\n+/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const longer = line ? `${line} ${word}` : word;
      if (measure(longer) <= width) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      line = "";
      for (const { segment } of new Intl.Segmenter("ta", { granularity: "grapheme" }).segment(word)) {
        if (line && measure(line + segment) > width) {
          lines.push(line);
          line = "";
        }
        line += segment;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Places every block, making the words smaller until they fit. If they still don't, the last line that fits ends in "…". */
export function layout(blocks: Block[], width: number, height: number, measure: Measure): Line[] {
  const place = (scale: number) => {
    const lines: Line[] = [];
    let y = 0;
    for (const { kind, text } of blocks) {
      const size = Math.round(SIZE[kind] * scale);
      if (lines.length) y += ABOVE[kind] * scale;
      for (const line of wrap(text, width, (t) => measure(t, kind, size))) {
        lines.push({ kind, text: line, size, y });
        y += size * LEADING[kind];
      }
    }
    return { lines, height: y };
  };
  for (let scale = 1; scale > 0.5; scale -= 0.05) {
    const placed = place(scale);
    if (placed.height <= height) return placed.lines;
  }
  const lines = place(0.5).lines.filter((l) => l.y + l.size * LEADING[l.kind] <= height);
  const last = lines.at(-1);
  if (last?.kind === "label") lines.pop();
  if (lines.length) lines[lines.length - 1] = { ...lines.at(-1)!, text: `${lines.at(-1)!.text.replace(/[\s.,;:!?…]+$/u, "")}…` };
  return lines;
}

/** A file name from the card's name. Some browsers drop names in other scripts, so those get a plain one. */
export const fileName = (name: string) => `${name.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "readora-card"}.png`;
