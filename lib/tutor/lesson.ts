/** One part of a lesson. Models like to mark up their answers, so the marks become real headings, lists, bold words and diagrams. */
export interface LessonBlock {
  /** "drawn" is a diagram, a table or code: several lines that only make sense with their spaces. */
  kind: "heading" | "item" | "text" | "drawn";
  /** What stands in front of a list item, such as "2." */
  mark?: string;
  parts: { text: string; bold: boolean }[];
}

/** Splits on **bold**. While an answer is still arriving, a mark without its partner is left out. */
function parts(line: string): LessonBlock["parts"] {
  return line.split("**").map((text, i, all) => ({ text, bold: i % 2 === 1 && i < all.length - 1 })).filter((p) => p.text);
}

const RULE = /^([-*_])\1{2,}$/;
const FENCE = /^\s*```/;
/** A table row, an arrow, a box, or a line of nothing but strokes. */
const isDrawn = (line: string) => /^\s*\|.*\|\s*$/.test(line) || /[-=]{2,}>|<[-=]{2,}|\+-{2,}|[│┃┌┐└┘├┤┬┴┼─═║]/.test(line) || /^\s*[|/\\▼▲↓↑][\s|/\\▼▲↓↑]*$/.test(line);

function written(raw: string): LessonBlock[] {
  const line = raw.trim();
  if (!line || RULE.test(line)) return [];
  const heading = line.match(/^#{1,6}\s+(.+)$/) ?? line.match(/^\*\*([^*]+)\*\*:?$/);
  if (heading) return [{ kind: "heading", parts: [{ text: heading[1].replaceAll("**", ""), bold: false }] }];
  const item = line.match(/^(?:[-*•]|(\d{1,2}[.)]))\s+(.+)$/);
  if (item) return [{ kind: "item", mark: item[1] ?? "•", parts: parts(item[2]) }];
  return [{ kind: "text", parts: parts(line) }];
}

export function lessonBlocks(answer: string): LessonBlock[] {
  const blocks: LessonBlock[] = [];
  let drawing: string[] = [];
  let fenced = false;
  const finish = () => {
    const text = drawing.join("\n").replace(/^(?:[ \t]*\n)+/, "").trimEnd();
    if (text) blocks.push({ kind: "drawn", parts: [{ text, bold: false }] });
    drawing = [];
  };
  for (const line of answer.split("\n")) {
    if (FENCE.test(line)) {
      finish();
      fenced = !fenced;
    } else if (fenced) drawing.push(line);
    // Inside a drawing, an indented line belongs to it, such as a label under an arrow.
    else if (isDrawn(line) || (drawing.length > 0 && /^\s{3,}\S/.test(line))) drawing.push(line.replaceAll("**", ""));
    else {
      finish();
      blocks.push(...written(line));
    }
  }
  finish();
  return blocks.filter((block) => block.parts.length > 0);
}
