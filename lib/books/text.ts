import type { BookFormat, BookLanguage, ParsedBook, ParsedChapter, RawBook } from "./types";
import { BookError } from "./types";

const MAX_CHARACTERS = 5_000_000;
const MAX_CHAPTERS = 600;
const MAX_PARAGRAPH = 3000;

/** Removes characters Postgres rejects or readers never see, and tidies spacing. */
export function cleanText(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u00ad\u200b\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits very long paragraphs at sentence ends, so pages stay readable. */
export function splitLongParagraph(text: string): string[] {
  if (text.length <= MAX_PARAGRAPH) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > MAX_PARAGRAPH) {
    const window = rest.slice(0, MAX_PARAGRAPH);
    const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "), window.lastIndexOf("। "));
    const space = window.lastIndexOf(" ");
    const cut = sentence > MAX_PARAGRAPH / 3 ? sentence + 1 : space > 0 ? space : MAX_PARAGRAPH;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export function detectLanguage(text: string): BookLanguage {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return "other";
  const tamil = text.match(/\p{Script=Tamil}/gu)?.filter((c) => /\p{L}/u.test(c)).length ?? 0;
  if (tamil / letters > 0.3) return "ta";
  const latin = text.match(/\p{Script=Latin}/gu)?.length ?? 0;
  return latin / letters > 0.6 ? "en" : "other";
}

const NUMBER_WORDS =
  "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|first|second|third|fourth|fifth|last";
const HEADING = new RegExp(
  [
    `^(chapter|part|book|section|letter|act|canto)\\s+(\\d+|[ivxlcdm]+|(the\\s+)?(${NUMBER_WORDS})([\\s-](${NUMBER_WORDS}))?)\\b[^.]{0,80}$`,
    `^(prologue|epilogue|introduction|preface|foreword|afterword|conclusion)$`,
    `^(அத்தியாயம்|பகுதி|பாகம்|அதிகாரம்|இயல்)\\s*[-:–.]?\\s*\\S{1,20}.{0,80}$`,
    `^(முன்னுரை|முடிவுரை|அணிந்துரை)$`,
    `^[ivxlcdm]{1,7}\\.\\s+\\S.{0,80}$`,
  ].join("|"),
  "iu",
);

export function isChapterHeading(line: string): boolean {
  return line.length <= 110 && HEADING.test(line.trim());
}

/** Groups a flat list of paragraphs into chapters, using headings where there are any. */
export function splitIntoChapters(paragraphs: string[]): ParsedChapter[] {
  const chapters: ParsedChapter[] = [];
  let current: ParsedChapter = { title: "", paragraphs: [] };
  for (const paragraph of paragraphs) {
    if (isChapterHeading(paragraph)) {
      chapters.push(current);
      current = { title: paragraph.trim(), paragraphs: [] };
    } else {
      current.paragraphs.push(paragraph);
    }
  }
  chapters.push(current);

  // A contents page is a run of headings with nothing under them. Those drop out here.
  const filled = chapters.filter((c) => c.paragraphs.length > 0);
  if (filled.some((c) => c.title)) {
    return filled.map((c) => ({ ...c, title: c.title || "Opening" }));
  }
  return splitByLength(filled.flatMap((c) => c.paragraphs));
}

/** For books with no headings: parts of about 3,000 words. */
export function splitByLength(paragraphs: string[], wordsPerPart = 3000): ParsedChapter[] {
  const parts: string[][] = [[]];
  let words = 0;
  for (const paragraph of paragraphs) {
    if (words >= wordsPerPart) {
      parts.push([]);
      words = 0;
    }
    parts[parts.length - 1].push(paragraph);
    words += countWords(paragraph);
  }
  const filled = parts.filter((p) => p.length > 0);
  return filled.map((p, i) => ({ title: filled.length === 1 ? "Full text" : `Part ${i + 1}`, paragraphs: p }));
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function titleFromFilename(name: string): string {
  return cleanText(name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")) || "Untitled book";
}

/** Shared clean-up and limits for every format. */
export function finishBook(raw: RawBook, format: BookFormat, filename: string): ParsedBook {
  const chapters = raw.chapters
    .map((chapter) => ({
      title: cleanText(chapter.title).slice(0, 200) || "Untitled chapter",
      paragraphs: chapter.paragraphs.map(cleanText).filter(Boolean).flatMap(splitLongParagraph),
    }))
    .filter((chapter) => chapter.paragraphs.length > 0);

  const text = chapters.flatMap((c) => c.paragraphs);
  const characters = text.reduce((sum, p) => sum + p.length, 0);
  if (characters < 20) throw new BookError("empty");
  if (characters > MAX_CHARACTERS || chapters.length > MAX_CHAPTERS || chapters.some((c) => c.paragraphs.length > 20000)) {
    throw new BookError("too_long");
  }

  // Old non-Unicode fonts and broken encodings come out as private-use or replacement characters.
  const sample = text.join(" ").slice(0, 200_000);
  const broken = sample.match(/[\ue000-\uf8ff\ufffd]/g)?.length ?? 0;
  if (broken / sample.length > 0.05) throw new BookError("unreadable");

  return {
    title: cleanText(raw.title ?? "").slice(0, 300) || titleFromFilename(filename).slice(0, 300),
    author: cleanText(raw.author ?? "").slice(0, 300),
    language: detectLanguage(sample),
    format,
    wordCount: text.reduce((sum, p) => sum + countWords(p), 0),
    chapters,
  };
}
