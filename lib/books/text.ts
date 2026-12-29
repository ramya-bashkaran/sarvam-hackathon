import type { Block, BookFormat, BookLanguage, ParagraphStyle, ParsedBook, ParsedChapter, RawBook, RawChapter } from "./types";
import { BookError } from "./types";
import { foldContents, frame, splitAtNumbers } from "./frame";
import { countWords, textOf } from "./words";
import { countIn, lettersOf } from "@/lib/languages";

export { countWords, textOf } from "./words";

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
export function splitLongParagraph(text: string, max = MAX_PARAGRAPH): string[] {
  if (text.length <= max) return [text];
  const parts: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "), window.lastIndexOf("। "));
    const space = window.lastIndexOf(" ");
    const cut = sentence > max / 3 ? sentence + 1 : space > 0 ? space : max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

const wordsIn = (text: string, words: string) => text.match(new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])`, "gu"))?.length ?? 0;
/** Marathi, Nepali and Sanskrit use the same letters as Hindi. Their commonest small words tell them apart. */
const isHindi = (text: string) => wordsIn(text, "आहे|आहेत|आणि|नाही|होता|होती|होते|मध्ये|च्या|छ|छन्|थियो|गर्न|अस्ति|इति|एव") <= wordsIn(text, "है|हैं|और|का|की|के|में|को|से|ने|नहीं|था|थी|थे|हूँ|क्या|यह|वह|हो|पर");

export function detectLanguage(text: string): BookLanguage {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return "other";
  const main = lettersOf(text);
  if (main !== "en" && countIn(text.replace(/\P{L}/gu, ""), main) / letters > 0.3) return main === "hi" && !isHindi(text) ? "other" : main;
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
    `^(अध्याय|भाग|खंड|खण्ड|परिच्छेद|అధ్యాయం|భాగం|ప్రకరణం|ಅಧ್ಯಾಯ|ಭಾಗ|ಪ್ರಕರಣ)\\s*[-:–.]?\\s*\\S{1,20}.{0,80}$`,
    `^(प्रस्तावना|भूमिका|आमुख|उपसंहार|ముందుమాట|పరిచయం|ముగింపు|ಮುನ್ನುಡಿ|ಪೀಠಿಕೆ|ಉಪಸಂಹಾರ)$`,
    `^(?=[ivxlc])(xc|xl|l?x{0,3})(ix|iv|v?i{0,3})\\.\\s+\\S.{0,80}$`,
  ].join("|"),
  "iu",
);

export function isChapterHeading(line: string): boolean {
  return line.length <= 110 && HEADING.test(line.trim());
}

/** Groups a flat list of paragraphs into chapters, using headings where there are any. */
export function splitIntoChapters(paragraphs: (string | Block)[]): RawChapter[] {
  const chapters: RawChapter[] = [];
  let current: RawChapter = { title: "", paragraphs: [] };
  for (const paragraph of paragraphs) {
    const plain = typeof paragraph === "string" || !paragraph.style || paragraph.style === "heading";
    if (plain && isChapterHeading(textOf(paragraph))) {
      chapters.push(current);
      current = { title: textOf(paragraph).trim(), paragraphs: [] };
    } else {
      current.paragraphs.push(paragraph);
    }
  }
  chapters.push(current);

  // A contents page is a run of headings with nothing under them. Those drop out here.
  const filled = chapters.filter((c) => c.paragraphs.length > 0);
  if (filled.some((c) => c.title)) {
    return foldContents(filled.map((c) => ({ ...c, title: c.title || "Opening" }))).flatMap((c) => splitAtNumbers(c.paragraphs, c.title) ?? [c]);
  }
  const all = filled.flatMap((c) => c.paragraphs);
  return splitAtNumbers(all) ?? splitByLength(all);
}

/** For text with no chapter names: parts of about 3,000 words, starting at a smaller heading where there is one. */
export function splitByLength(paragraphs: (string | Block)[], wordsPerPart = 3000): RawChapter[] {
  const parts: RawChapter[] = [{ title: "", paragraphs: [] }];
  let words = 0;
  for (const paragraph of paragraphs) {
    const heading = typeof paragraph !== "string" && paragraph.style === "heading";
    if (words >= wordsPerPart || (heading && words >= wordsPerPart / 2)) {
      parts.push({ title: heading ? paragraph.text : "", paragraphs: [] });
      words = 0;
    }
    parts[parts.length - 1].paragraphs.push(paragraph);
    words += countWords(textOf(paragraph));
  }
  const filled = parts.filter((p) => p.paragraphs.length > 0);
  return filled.map((p, i) => ({
    title: p.title || (filled.length === 1 ? "Full text" : `Part ${i + 1}`),
    paragraphs: p.title ? p.paragraphs.slice(1) : p.paragraphs,
  })).filter((p) => p.paragraphs.length > 0);
}

export function titleFromFilename(name: string): string {
  return cleanText(name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ")) || "Untitled book";
}

function finishChapter(chapter: RawChapter): ParsedChapter {
  const paragraphs: string[] = [];
  const styles: Record<string, ParagraphStyle> = {};
  for (const item of chapter.paragraphs) {
    for (const part of splitLongParagraph(cleanText(textOf(item)))) {
      if (!part) continue;
      if (typeof item !== "string" && item.style) styles[paragraphs.length] = item.style;
      paragraphs.push(part);
    }
  }
  return {
    title: cleanText(chapter.title).slice(0, 200) || "Untitled chapter",
    paragraphs,
    ...(Object.keys(styles).length > 0 && { styles }),
  };
}

/** Shared clean-up and limits for every format. */
export function finishBook(raw: RawBook, format: BookFormat, filename: string): ParsedBook {
  const framed = format === "photo" ? raw.chapters : frame(raw.chapters);
  const chapters = framed.map(finishChapter).filter((chapter) => chapter.paragraphs.length > 0);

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
    ...(raw.untidyPages?.length && { untidyPages: raw.untidyPages }),
  };
}
