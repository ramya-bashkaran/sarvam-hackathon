import type { ParagraphStyle } from "@/lib/books/types";
import type { Fragment } from "@/lib/pagination";

/**
 * Measures text the way a page shows it. `host` is an element with the page's width and the reader's text styles
 * (the `book-text` class and its size, spacing and width variables). A hidden copy of the page is added to it.
 * Call `done()` when finished, to take the copy out again.
 */
export function measurer(host: HTMLElement, paragraphs: string[], styles: Record<string, ParagraphStyle>) {
  const box = document.createElement("div");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;inset:0 auto auto 0;width:100%;height:auto;";
  // The first paragraph is only there so the "paragraph after paragraph" spacing applies to the one measured.
  const lead = document.createElement("p");
  const probe = document.createElement("p");
  box.append(lead, probe);
  host.append(box);

  return {
    /** Height of a fragment on a page, with the space above it. */
    heightOf({ paragraph, start, end }: Fragment): number {
      const style = styles[paragraph];
      if (style) probe.dataset.style = style;
      else delete probe.dataset.style;
      probe.textContent = paragraphs[paragraph].slice(start, end) || "\u200b";
      const margin = parseFloat(getComputedStyle(probe).marginTop) || 0;
      return probe.offsetHeight + margin;
    },
    done: () => box.remove(),
  };
}
