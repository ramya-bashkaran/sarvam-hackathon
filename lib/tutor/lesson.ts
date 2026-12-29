/** One line of a lesson. Models like to mark up their answers, so the marks become real headings, lists and bold words. */
export interface LessonBlock {
  kind: "heading" | "item" | "text";
  /** What stands in front of a list item, such as "2." */
  mark?: string;
  parts: { text: string; bold: boolean }[];
}

/** Splits on **bold**. While an answer is still arriving, a mark without its partner is left out. */
function parts(line: string): LessonBlock["parts"] {
  return line.split("**").map((text, i, all) => ({ text, bold: i % 2 === 1 && i < all.length - 1 })).filter((p) => p.text);
}

export function lessonBlocks(answer: string): LessonBlock[] {
  return answer.split("\n").flatMap((raw): LessonBlock[] => {
    const line = raw.trim();
    if (!line || /^([-*_])\1{2,}$/.test(line)) return [];
    const heading = line.match(/^#{1,6}\s+(.+)$/) ?? line.match(/^\*\*([^*]+)\*\*:?$/);
    if (heading) return [{ kind: "heading", parts: [{ text: heading[1].replaceAll("**", ""), bold: false }] }];
    const item = line.match(/^(?:[-*•]|(\d{1,2}[.)]))\s+(.+)$/);
    if (item) return [{ kind: "item", mark: item[1] ?? "•", parts: parts(item[2]) }];
    return [{ kind: "text", parts: parts(line) }];
  }).filter((block) => block.parts.length > 0);
}
