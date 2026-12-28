/** Lights up one word of the book without changing the page, using the browser's own highlights. Older browsers light up only the paragraph. */
const NAME = "spoken-word";

/** Finds letters `from` to `to` of a paragraph on the page. A paragraph can be cut across two pages, so the word may be on either. */
export function wordRange(root: ParentNode, paragraph: number, from: number, to: number): Range | null {
  for (const piece of root.querySelectorAll<HTMLElement>(`[data-p="${paragraph}"]`)) {
    let at = Number(piece.dataset.from ?? 0);
    const range = document.createRange();
    let started = false;
    const letters = document.createTreeWalker(piece, NodeFilter.SHOW_TEXT);
    for (let node = letters.nextNode(); node; node = letters.nextNode()) {
      const next = at + (node.nodeValue?.length ?? 0);
      if (!started && from >= at && from < next) {
        range.setStart(node, from - at);
        started = true;
      }
      if (started && to <= next) {
        range.setEnd(node, to - at);
        return range;
      }
      at = next;
    }
    // The end of the word is on the next page. Light up the part that is here.
    if (started) {
      range.setEnd(piece, piece.childNodes.length);
      return range;
    }
  }
  return null;
}

export function lightWord(root: ParentNode | null, paragraph: number, from: number, to: number) {
  if (typeof Highlight === "undefined" || !CSS.highlights) return;
  const range = root && wordRange(root, paragraph, from, to);
  if (range) CSS.highlights.set(NAME, new Highlight(range));
  else CSS.highlights.delete(NAME);
}

export function clearWord() {
  if (typeof CSS !== "undefined") CSS.highlights?.delete(NAME);
}
