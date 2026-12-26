import type { Block } from "./types";

export const textOf = (paragraph: string | Block) => (typeof paragraph === "string" ? paragraph : paragraph.text);
export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Letters and numbers only, so "L E A R N" and "Learn" compare as equal. */
export const compact = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
