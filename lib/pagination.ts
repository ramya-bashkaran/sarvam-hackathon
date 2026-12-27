/** A piece of one paragraph: `text.slice(start, end)`. Pieces of a paragraph never overlap and always add up to all of it. */
export interface Fragment {
  paragraph: number;
  start: number;
  end: number;
}

/** What one page of the book shows, in reading order. */
export type Page = Fragment[];

/** Where a paragraph can be cut: just after a run of spaces, so words stay whole. */
function cutsAfter(text: string, start: number): number[] {
  const cuts: number[] = [];
  for (const space of text.matchAll(/\s+/g)) {
    const end = space.index + space[0].length;
    if (end > start && end < text.length) cuts.push(end);
  }
  return cuts;
}

/**
 * Fills pages of `capacity` height with paragraphs, splitting a paragraph at a word when the rest does not fit.
 * `heightOf` says how tall a fragment is on a page, where the first one has no space above it. It must grow, or stay the same, as the fragment grows.
 * A page is never left empty: a piece too big for a blank page still goes on one, as one word at least.
 * A heading at the foot of a page moves to the next one, to stay with its text.
 */
export function paginate(paragraphs: string[], capacity: number, heightOf: (fragment: Fragment, first: boolean) => number, isHeading: (paragraph: number) => boolean = () => false): Page[] {
  const pages: Page[] = [];
  let page: Page = [];
  let used = 0;
  const turn = () => {
    let kept = page.length;
    while (kept > 0 && isHeading(page[kept - 1].paragraph)) kept -= 1;
    // A page of nothing but headings stays as it is, so there is always progress.
    const moved = kept > 0 ? page.splice(kept) : [];
    if (page.length) pages.push(page);
    page = moved;
    used = moved.reduce((sum, fragment, i) => sum + heightOf(fragment, i === 0), 0);
  };
  const place = (fragment: Fragment) => {
    used += heightOf(fragment, page.length === 0);
    page.push(fragment);
  };

  paragraphs.forEach((text, paragraph) => {
    let start = 0;
    for (;;) {
      const rest = { paragraph, start, end: text.length };
      if (used + heightOf(rest, page.length === 0) <= capacity) {
        place(rest);
        return;
      }
      const cuts = cutsAfter(text, start);
      let low = 0;
      let high = cuts.length - 1;
      let fit = -1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        if (used + heightOf({ paragraph, start, end: cuts[middle] }, page.length === 0) <= capacity) {
          fit = middle;
          low = middle + 1;
        } else {
          high = middle - 1;
        }
      }
      if (fit >= 0) {
        place({ paragraph, start, end: cuts[fit] });
        start = cuts[fit];
        turn();
      } else if (page.length) {
        turn();
      } else {
        const end = cuts[0] ?? text.length;
        place({ paragraph, start, end });
        turn();
        if (end >= text.length) return;
        start = end;
      }
    }
  });
  if (page.length) pages.push(page);
  return pages;
}

/** The page where this place in the book is. An offset inside a paragraph picks the piece that holds it. */
export function pageOf(pages: Page[], paragraph: number, offset = 0): number {
  let found = -1;
  pages.forEach((page, index) => {
    if (page.some((f) => f.paragraph === paragraph && f.start <= offset)) found = index;
  });
  return found >= 0 ? found : Math.max(0, pages.length - 1);
}

/** The reader's place on a page: the first paragraph that starts there, so coming back opens the same page. */
export function placeOn(page: Page): number {
  return (page.find((f) => f.start === 0) ?? page[0]).paragraph;
}
