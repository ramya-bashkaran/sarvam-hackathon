const MOST = 50;
const LONGEST = 64;

/**
 * The names a reader is likely to say about a chapter: the book, the chapter, and the people and places in it.
 * Sarvam hears these words better when it knows them. Tamil has no capital letters, so a Tamil chapter gives only its titles.
 */
export function namesIn(titles: string[], paragraphs: string[]): string[] {
  const counts = new Map<string, number>();
  for (const paragraph of paragraphs) {
    // A word that opens a sentence or a quotation has a capital anyway, so only the ones inside a sentence count.
    for (const [name] of paragraph.matchAll(/(?<=[\p{Ll},;] )\p{Lu}[\p{Ll}\p{M}]{2,}(?:[ -]\p{Lu}[\p{Ll}\p{M}]+)*/gu)) counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const names = [...counts].filter(([, times]) => times > 1).sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const usable = [...titles, ...names].map((name) => name.replace(/^(?:chapter|part|book) [\divxlc]+\s*[:.–—-]?\s*/i, "").replace(/\s+/g, " ").trim()).filter((name) => name.length > 1 && name.length <= LONGEST);
  return [...new Set(usable)].slice(0, MOST);
}
