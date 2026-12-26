export interface Block {
  kind: "heading" | "paragraph";
  text: string;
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
  const flush = () => {
    const text = line.replace(/\s+/g, " ").trim();
    if (text) blocks.push({ kind: "paragraph", text });
    line = "";
  };
  const visit = (node: Node) => {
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
    const isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) flush();
    node.childNodes.forEach(visit);
    if (isBlock) flush();
  };
  visit(root);
  flush();
  return blocks;
}
