import type { Block as StyledBlock, ParagraphStyle } from "./types";

export interface Block extends StyledBlock {
  /** Headings can start chapters. Smaller headings stay inside one, as styled paragraphs. */
  kind: "heading" | "paragraph";
}

const BLOCK_TAGS = new Set([
  "p", "div", "section", "article", "main", "body", "blockquote", "li", "ul", "ol", "dl", "dt", "dd",
  "table", "tbody", "thead", "tr", "td", "th", "figure", "figcaption", "header", "footer", "aside", "pre", "hr",
  "h1", "h2", "h3", "h4", "h5", "h6",
]);
const SKIP_TAGS = new Set(["script", "style", "head", "nav", "svg", "math", "template", "noscript", "iframe"]);

/** Turns a parsed page into plain blocks of text. Nothing from the page's markup survives. */
export function toBlocks(root: Element, headingLevel = 3): Block[] {
  const blocks: Block[] = [];
  let line = "";
  let marker = "";
  const flush = (style?: ParagraphStyle) => {
    const text = line.replace(/\s+/g, " ").trim();
    if (text) {
      blocks.push({ kind: "paragraph", text: marker + text, ...(style && { style }) });
      marker = "";
    }
    line = "";
  };
  const visit = (node: Node, style?: ParagraphStyle) => {
    if (node.nodeType === 3) {
      line += node.nodeValue ?? "";
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = (node as Element).localName.toLowerCase();
    if (SKIP_TAGS.has(tag)) return;
    if (tag === "br") {
      line += " ";
      return;
    }
    const heading = /^h([1-6])$/.exec(tag);
    if (heading && Number(heading[1]) <= headingLevel) {
      flush();
      const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      if (text) blocks.push({ kind: "heading", text });
      return;
    }
    if (tag === "tr") {
      flush(style);
      const cells = Array.from(node.childNodes).filter((n) => n.nodeType === 1).map((n) => (n.textContent ?? "").replace(/\s+/g, " ").trim());
      // Many books lay out ordinary text in one-cell tables.
      if (cells.filter(Boolean).length > 1) {
        blocks.push({ kind: "paragraph", text: cells.join(" | "), style: "row" });
        return;
      }
    }
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) flush(style);
    if (tag === "li") marker = listMarker(node as Element);
    const own = heading ? "heading" : tag === "li" ? "list" : tag === "blockquote" ? "quote" : style;
    node.childNodes.forEach((child) => visit(child, own));
    if (isBlock) flush(own);
    if (tag === "li") marker = "";
  };
  visit(root);
  flush();
  return blocks;
}

function listMarker(item: Element): string {
  const list = item.parentElement;
  if (list?.localName.toLowerCase() !== "ol") return "• ";
  const before = Array.from(list.children).filter((c) => c.localName.toLowerCase() === "li").indexOf(item);
  return `${(Number(list.getAttribute("start")) || 1) + before}. `;
}
