export type BookFormat = "pdf" | "epub" | "txt" | "docx";
export type BookLanguage = "en" | "ta" | "other";

export interface ParsedChapter {
  title: string;
  paragraphs: string[];
}

export interface ParsedBook {
  title: string;
  author: string;
  language: BookLanguage;
  format: BookFormat;
  wordCount: number;
  chapters: ParsedChapter[];
}

/** What each file reader returns before the shared clean-up in `finishBook`. */
export interface RawBook {
  title?: string;
  author?: string;
  chapters: ParsedChapter[];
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
  scanned: "This PDF is made of scanned pictures, which Readora can't read yet. Try an EPUB or a PDF with selectable text.",
  unreadable: "This file looks damaged, or its text can't be read. Try another copy.",
};

/** A problem the reader can understand and act on. */
export class BookError extends Error {
  constructor(readonly code: BookErrorCode) {
    super(MESSAGES[code]);
    this.name = "BookError";
  }
}
