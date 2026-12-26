/** Names for the pages around a book's own text. */
export const BEFORE = "Before the book";
export const AFTER = "After the book";

const EXTRA = new RegExp(
  [
    `^(${BEFORE}|${AFTER})$`,
    "^(cover|(half[- ])?title page|copyright( (page|notice))?|(table of )?contents|dedication|epigraph|colophon|credits|permissions|index|endnotes|footnotes|bibliography|advertisements?|transcriber.?s notes?|newsletters?|back (cover|ad(s|vert)?))$",
    "^(about the (author|publisher|translator|type|editor)s?|(also|other (books|titles)|(more )?books) (by|from)|acknowledge?ments?|(international )?(acclaim|praise) for|discover more|reading group guide|the full project gutenberg|end of (the|this) project gutenberg|\\*{3} ?end of)",
    "^(பொருளடக்கம்|உள்ளடக்கம்|பதிப்புரை|பதிப்புரிமை|ஆசிரியர் குறிப்பு|நன்றியுரை)$",
  ].join("|"),
  "iu",
);

/** Whether a chapter is only a title page, a copyright notice or something else that isn't the book itself. */
export const isExtra = (title: string) => EXTRA.test(title.trim());
