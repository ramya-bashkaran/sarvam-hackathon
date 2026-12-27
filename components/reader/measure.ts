import type { ParagraphStyle } from "@/lib/books/types";
import type { Fragment } from "@/lib/pagination";
import { passageLang } from "@/lib/reader";

/**
 * Measures text the way a page shows it. `host` is a hidden element with a page's width and text styles.
 * Call `done()` when finished, to take the measuring copy out again.
 */
export function measurer(host: HTMLElement, paragraphs: string[], styles: Record<string, ParagraphStyle>, lang?: string) {
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;inset:0 0 auto;";
  // The first paragraph is only there so the space between two paragraphs applies to the one measured.
  const probe = document.createElement("p");
  box.append(document.createElement("p"), probe);
  host.append(box);

  return {
    /** Height of a fragment on a page, with the space above it unless it comes first. */
    heightOf({ paragraph, start, end }: Fragment, first: boolean): number {
      const text = paragraphs[paragraph];
      const style = styles[paragraph];
      if (style) probe.dataset.style = style;
      else delete probe.dataset.style;
      probe.lang = passageLang(lang, text) ?? lang ?? "";
      probe.textContent = text.slice(start, end) || "\u200b";
      return probe.getBoundingClientRect().height + (first ? 0 : parseFloat(getComputedStyle(probe).marginTop) || 0);
    },
    done: () => box.remove(),
  };
}
