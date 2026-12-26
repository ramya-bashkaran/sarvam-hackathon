import type JSZip from "jszip";
import type { ParsedChapter, RawBook } from "./types";
import { BookError } from "./types";
import { toBlocks } from "./html";
import { openZip } from "./zip";

const FONT_ENCRYPTION = ["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"];

function xml(text: string): Document {
  return new DOMParser().parseFromString(text, "application/xml");
}

function all(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagNameNS("*", name));
}

function resolve(base: string, href: string): string {
  let path = href.split("#")[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw path when it isn't valid percent-encoding.
  }
  const parts = path.startsWith("/") ? [] : base.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

async function read(zip: JSZip, path: string): Promise<string | null> {
  return (await zip.file(path)?.async("string")) ?? null;
}

/** Chapter names from the table of contents, keyed by file. The first entry for a file wins. */
async function contents(zip: JSZip, opf: Document, opfPath: string): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const add = (path: string, title: string) => {
    const clean = title.replace(/\s+/g, " ").trim();
    if (clean && !names.has(path)) names.set(path, clean);
  };
  const items = all(opf, "item");
  const nav = items.find((i) => (i.getAttribute("properties") ?? "").split(/\s+/).includes("nav"));
  if (nav) {
    const path = resolve(opfPath, nav.getAttribute("href") ?? "");
    const text = await read(zip, path);
    if (text) {
      const doc = new DOMParser().parseFromString(text, "text/html");
      const navs = Array.from(doc.querySelectorAll("nav"));
      const toc = navs.find((n) => n.getAttribute("epub:type") === "toc") ?? navs[0];
      toc?.querySelectorAll("a[href]").forEach((a) => add(resolve(path, a.getAttribute("href")!), a.textContent ?? ""));
    }
  }
  const ncx = items.find((i) => i.getAttribute("media-type") === "application/x-dtbncx+xml");
  if (!names.size && ncx) {
    const path = resolve(opfPath, ncx.getAttribute("href") ?? "");
    const text = await read(zip, path);
    if (text) {
      for (const point of all(xml(text), "navPoint")) {
        add(resolve(path, all(point, "content")[0]?.getAttribute("src") ?? ""), all(point, "text")[0]?.textContent ?? "");
      }
    }
  }
  return names;
}

export async function readEpub(bytes: Uint8Array): Promise<RawBook> {
  const zip = await openZip(bytes);

  const encryption = await read(zip, "META-INF/encryption.xml");
  if (encryption) {
    const methods = all(xml(encryption), "EncryptionMethod").map((m) => m.getAttribute("Algorithm") ?? "");
    if (methods.some((m) => !FONT_ENCRYPTION.includes(m))) throw new BookError("locked");
  }

  const container = await read(zip, "META-INF/container.xml");
  const opfPath = container ? all(xml(container), "rootfile")[0]?.getAttribute("full-path") : null;
  const opfText = opfPath ? await read(zip, opfPath) : null;
  if (!opfPath || !opfText) throw new BookError("unreadable");

  const opf = xml(opfText);
  const names = await contents(zip, opf, opfPath);
  const manifest = new Map(all(opf, "item").map((i) => [i.getAttribute("id"), i]));

  const chapters: ParsedChapter[] = [];
  for (const ref of all(opf, "itemref")) {
    if (ref.getAttribute("linear") === "no") continue;
    const item = manifest.get(ref.getAttribute("idref"));
    if (!item || !/html/.test(item.getAttribute("media-type") ?? "")) continue;
    if ((item.getAttribute("properties") ?? "").split(/\s+/).includes("nav")) continue;
    const path = resolve(opfPath, item.getAttribute("href") ?? "");
    const page = await read(zip, path);
    if (!page) continue;

    const blocks = toBlocks(new DOMParser().parseFromString(page, "text/html").body);
    const paragraphs = blocks.filter((b) => b.kind === "paragraph").map((b) => b.text);
    if (!paragraphs.length) continue;
    const named = names.get(path);
    const heading = blocks[0]?.kind === "heading" ? blocks[0].text : undefined;
    const previous = chapters[chapters.length - 1];

    // Long chapters are often split across files. A file with no name of its own continues the last one.
    if (!named && !heading && names.size && previous) {
      previous.paragraphs.push(...paragraphs);
      continue;
    }
    const body = blocks.filter((b, i) => b.kind === "paragraph" || i > 0).map((b) => b.text);
    chapters.push({ title: named ?? heading ?? `Section ${chapters.length + 1}`, paragraphs: heading ? body : blocks.map((b) => b.text) });
  }

  return {
    title: all(opf, "title")[0]?.textContent ?? "",
    author: all(opf, "creator").map((c) => c.textContent?.trim()).filter(Boolean).join(", "),
    chapters,
  };
}
