import type { PageBlock } from "./layout";
import type { Language } from "@/lib/languages";

export type BookFormat = "pdf" | "epub" | "txt" | "docx" | "photo";
export type BookLanguage = Language | "other";

/** How a paragraph looks. Ordinary text has no style. */
export type ParagraphStyle = "heading" | "quote" | "list" | "row" | "verse";

export interface Block {
  text: string;
  style?: ParagraphStyle;
}

export interface ParsedChapter {
  title: string;
  paragraphs: string[];
  /** The style of each paragraph that has one, by its number. */
  styles?: Record<string, ParagraphStyle>;
}

export interface RawChapter {
  title: string;
  paragraphs: (string | Block)[];
}

/** A bookmark in a PDF. */
export interface Bookmark {
  title: string;
  page: number;
  /** How far up the page it points, when the file says. */
  top: number | null;
  children: Bookmark[];
}

/** A PDF page by page, so single pages can be read again and put back. */
export interface PdfPages {
  pages: PageBlock[][];
  bookmarks: Bookmark[];
  title: string;
  author: string;
}

export interface ParsedBook {
  title: string;
  author: string;
  language: BookLanguage;
  format: BookFormat;
  wordCount: number;
  chapters: ParsedChapter[];
  /** Page numbers in the file, from 1, that the PDF reader couldn't read well. */
  untidyPages?: number[];
  pdf?: PdfPages;
}

/** What each file reader returns before the shared clean-up in `finishBook`. */
export interface RawBook {
  title?: string;
  author?: string;
  chapters: RawChapter[];
  untidyPages?: number[];
  pdf?: PdfPages;
}

export type BookErrorCode =
  | "unsupported"
  | "too_big"
  | "too_long"
  | "empty"
  | "locked"
  | "scanned"
  | "unreadable";

const MESSAGES: Record<BookErrorCode, string> = {
  unsupported: "Readora can open PDF, EPUB, TXT and DOCX files. Try one of those.",
  too_big: "This file is over 30 MB. Try a smaller version of the book.",
  too_long: "This book is too long for Readora right now. Try one volume at a time.",
  empty: "We couldn't find any text in this file.",
  locked: "This book is locked with a password or copy protection, so Readora can't open it.",
  scanned: "This PDF is made of pictures of pages, or its letters can't be read.",
  unreadable: "This file looks damaged, or its text can't be read. Try another copy.",
};

/** A problem the reader can understand and act on. */
export class BookError extends Error {
  /** `pdf` comes with a scanned book, whose pages can still be read as pictures. */
  constructor(readonly code: BookErrorCode, readonly pdf?: PdfPages) {
    super(MESSAGES[code]);
    this.name = "BookError";
  }
}
