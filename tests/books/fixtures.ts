import JSZip from "jszip";
import { PDFDocument, PDFHexString, PDFName, PDFNumber, type PDFRef, setCharacterSpacing, StandardFonts } from "pdf-lib";

export function file(name: string, data: string | Uint8Array) {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return { name, size: bytes.length, arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer };
}

const zipped = (zip: JSZip) => zip.generateAsync({ type: "uint8array" });

export async function epub(options: { locked?: boolean } = {}) {
  const zip = new JSZip();
  zip.file("META-INF/container.xml",
    `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf"/></rootfiles></container>`);
  if (options.locked) {
    zip.file("META-INF/encryption.xml",
      `<encryption xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></enc:EncryptedData></encryption>`);
  }
  zip.file("OEBPS/book.opf", `<?xml version="1.0"?>
<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:title>கடல் கதை</dc:title><dc:creator>Asha Rao</dc:creator></metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="a" href="text/one%201.xhtml" media-type="application/xhtml+xml"/>
<item id="b" href="text/one-b.xhtml" media-type="application/xhtml+xml"/>
<item id="c" href="text/two.xhtml" media-type="application/xhtml+xml"/>
</manifest><spine><itemref idref="nav"/><itemref idref="a"/><itemref idref="b"/><itemref idref="c"/></spine></package>`);
  zip.file("OEBPS/nav.xhtml", `<html xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>
<li><a href="text/one%201.xhtml">முதல் அத்தியாயம்</a></li><li><a href="text/two.xhtml#x">இரண்டாம் அத்தியாயம்</a></li></ol></nav></body></html>`);
  zip.file("OEBPS/text/one 1.xhtml", `<html><body><h1>முதல் அத்தியாயம்</h1><p>கடல் அமைதியாக <em>இருந்தது</em>.</p><script>alert(1)</script></body></html>`);
  zip.file("OEBPS/text/one-b.xhtml", `<html><body><p>அலைகள் மெதுவாக வந்தன.</p></body></html>`);
  zip.file("OEBPS/text/two.xhtml", `<html><body><div>படகு <b>திரும்பியது</b>.<p>அவள் சிரித்தாள்.</p></div></body></html>`);
  return zipped(zip);
}

export async function docx(paragraphs: { text: string; heading?: boolean }[]) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("docProps/core.xml", `<cp:coreProperties xmlns:cp="c" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Garden Notes</dc:title><dc:creator>Bala</dc:creator></cp:coreProperties>`);
  zip.file("word/document.xml", `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs
    .map((p) => `<w:p>${p.heading ? `<w:pPr><w:pStyle w:val="Heading1"/></w:pPr>` : ""}<w:r><w:t>${p.text}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`);
  zip.file("word/styles.xml", `<?xml version="1.0"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`);
  zip.file("word/_rels/document.xml.rels", `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="s1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  return zipped(zip);
}

/** Each page is a list of lines. An empty string leaves a paragraph gap. */
export async function pdf(pages: string[][], options: { header?: string } = {}) {
  const doc = await PDFDocument.create();
  doc.setTitle("The Quiet Orchard");
  doc.setAuthor("M. Test");
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  pages.forEach((lines, n) => {
    const page = doc.addPage([400, 600]);
    if (options.header) page.drawText(options.header, { x: 150, y: 575, size: 9, font });
    let y = 540;
    for (const line of lines) {
      if (line) page.drawText(line, { x: 40, y, size: 12, font });
      y -= 15;
    }
    if (options.header) page.drawText(String(n + 1), { x: 195, y: 20, size: 9, font });
  });
  return doc.save();
}

export interface Placed {
  text: string;
  x: number;
  y: number;
  size?: number;
  /** Extra space between letters, as designers use in page headers. */
  spacing?: number;
}
export interface Mark {
  title: string;
  page: number;
  top?: number;
  children?: Mark[];
}

/** A PDF with every piece of text exactly where, and in the order, it is given. */
export async function placedPdf(pages: Placed[][], marks: Mark[] = []) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const made = pages.map((items) => {
    const page = doc.addPage([400, 600]);
    for (const { text, x, y, size = 11, spacing = 0 } of items) {
      page.pushOperators(setCharacterSpacing(spacing));
      page.drawText(text, { x, y, size, font });
    }
    return page;
  });

  const { context } = doc;
  const add = (list: Mark[], parent: PDFRef) => {
    const refs = list.map(() => context.nextRef());
    list.forEach((mark, i) => {
      const entry = context.obj({
        Title: PDFHexString.fromText(mark.title), Parent: parent,
        Dest: [made[mark.page].ref, PDFName.of("XYZ"), PDFNumber.of(0), PDFNumber.of(mark.top ?? 600), PDFNumber.of(0)],
        ...(i > 0 && { Prev: refs[i - 1] }), ...(i < refs.length - 1 && { Next: refs[i + 1] }),
        ...(mark.children && { ...add(mark.children, refs[i]), Count: mark.children.length }),
      });
      context.assign(refs[i], entry);
    });
    return { First: refs[0], Last: refs[refs.length - 1] };
  };
  if (marks.length) {
    const root = context.nextRef();
    context.assign(root, context.obj({ Type: "Outlines", ...add(marks, root), Count: marks.length }));
    doc.catalog.set(PDFName.of("Outlines"), root);
  }
  return doc.save();
}

/** Lines of ordinary text, one under the other. */
export const column = (lines: string[], x: number, top: number, gap = 14): Placed[] => lines.map((text, i) => ({ text, x, y: top - i * gap }));
