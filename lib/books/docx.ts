import mammoth from "mammoth";
import type { ParsedChapter, RawBook } from "./types";
import { BookError } from "./types";
import { toBlocks } from "./html";
import { splitIntoChapters } from "./text";
import { openZip } from "./zip";

export async function readDocx(bytes: Uint8Array): Promise<RawBook> {
  const zip = await openZip(bytes);
  if (!zip.file("word/document.xml")) throw new BookError("unreadable");

  const copy = bytes.slice();
  // Mammoth takes a Buffer in Node (tests) and an ArrayBuffer in the browser.
  const input = typeof window === "undefined" || process.env.VITEST ? { buffer: Buffer.from(copy) } : { arrayBuffer: copy.buffer };
  let html: string;
  try {
    html = (await mammoth.convertToHtml(input as { arrayBuffer: ArrayBuffer }, {
      convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
    })).value;
  } catch {
    throw new BookError("unreadable");
  }

  const blocks = toBlocks(new DOMParser().parseFromString(html, "text/html").body, 2);
  const core = await zip.file("docProps/core.xml")?.async("string");
  const meta = core ? new DOMParser().parseFromString(core, "application/xml") : null;
  const field = (name: string) => meta?.getElementsByTagNameNS("*", name)[0]?.textContent ?? "";

  let chapters: ParsedChapter[];
  if (blocks.some((b) => b.kind === "heading")) {
    chapters = [{ title: "Opening", paragraphs: [] }];
    for (const block of blocks) {
      if (block.kind === "heading") chapters.push({ title: block.text, paragraphs: [] });
      else chapters[chapters.length - 1].paragraphs.push(block.text);
    }
  } else {
    chapters = splitIntoChapters(blocks.map((b) => b.text));
  }
  return { title: field("title"), author: field("creator"), chapters };
}
