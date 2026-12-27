import { toBlocks as readHtml } from "./html";
import type { PageBlock } from "./layout";
import type { ParagraphStyle } from "./types";

/** A piece of a page as Sarvam read it: its text, and what kind of text it is. */
export interface ReadBlock {
  text: string;
  tag: string;
}

/** Not part of the story. Sarvam describes pictures in its own words, so those stay out of the book too. */
const SKIP = new Set(["header", "footer", "page-number", "folio", "advertisement", "image", "photograph", "chart", "diagram", "signature", "logo"]);
const STYLES: Record<string, ParagraphStyle> = {
  headline: "heading", "sub-headline": "heading", "chapter-title": "heading", "section-title": "heading", title: "heading",
  quote: "quote", "ordered-list": "list", "unordered-list": "list", list: "list", "list-item": "list",
};
/** Letter sizes to stand in for the real ones, so chapter titles count as larger than section titles. */
const HEIGHTS: Record<string, number> = { "chapter-title": 30, headline: 30, title: 30, "sub-headline": 22, "section-title": 20 };

/** Plain text from a block that may hold a little HTML. Nothing from the markup survives. */
function plain(html: string): string {
  return /<[a-z/!][^>]*>|&[a-z#0-9]+;/i.test(html) ? new DOMParser().parseFromString(html, "text/html").body.textContent ?? "" : html;
}

/** Turns a page Sarvam read into the blocks the PDF reader makes, so both build chapters the same way. */
export function fromSarvam(blocks: ReadBlock[]): PageBlock[] {
  const out: Omit<PageBlock, "y">[] = [];
  for (const { text, tag } of blocks) {
    if (SKIP.has(tag) || !text.trim()) continue;
    if (/<table[\s>]/i.test(text)) {
      const body = new DOMParser().parseFromString(text, "text/html").body;
      out.push(...readHtml(body).map((b) => ({ text: b.text, ...(b.style && { style: b.style }), height: 10 })));
      continue;
    }
    const style = STYLES[tag];
    const lines = plain(text).split(/\n+/).map((line) => line.trim()).filter(Boolean);
    if (style === "list") {
      out.push(...lines.map((line) => ({ text: line.replace(/^[*•●▪◦–—-]\s+/, "• "), style, height: 10 })));
    } else if (lines.length) {
      const words = lines.reduce((all, line) => (/\p{Ll}-$/u.test(all) && /^\p{Ll}/u.test(line) ? all.slice(0, -1) + line : `${all} ${line}`));
      out.push({ text: words, ...(style && { style }), height: HEIGHTS[tag] ?? 10 });
    }
  }
  return out.map((block, i) => ({ ...block, y: -i }));
}
