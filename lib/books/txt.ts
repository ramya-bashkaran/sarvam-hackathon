import type { RawBook } from "./types";
import { splitIntoChapters } from "./text";

function decode(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function readTxt(bytes: Uint8Array): RawBook {
  const text = decode(bytes).replace(/\r\n?/g, "\n");
  // Most plain-text books wrap lines and leave a blank line between paragraphs.
  const byBlankLine = text.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const wrapped = byBlankLine.length > 1 && byBlankLine.length >= lines.length / 40;
  const paragraphs = wrapped ? byBlankLine.map((p) => p.replace(/\n/g, " ")) : lines;
  return { chapters: splitIntoChapters(paragraphs) };
}
