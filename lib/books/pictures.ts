import { openPdf } from "./pdf";

/** Pictures of pages, made in the browser. Large enough to read small print, small enough to send. */

const LONG_SIDE = 2000;
const MAX_BYTES = 1_500_000;

function canvasFor(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser can't draw pictures");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  for (const quality of [0.85, 0.7, 0.5, 0.3]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (!blob) break;
    if (blob.size <= MAX_BYTES || quality === 0.3) return blob;
  }
  throw new Error("This browser can't make pictures");
}

/** Draws pages of a PDF one at a time, so a long book doesn't fill the phone's memory. */
export async function* drawPages(file: Blob, numbers: number[]): AsyncGenerator<Blob> {
  const { doc, close } = await openPdf(new Uint8Array(await file.arrayBuffer()));
  try {
    for (const n of numbers) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONG_SIDE / Math.max(size.width, size.height) });
      const { canvas } = canvasFor(viewport.width, viewport.height);
      await page.render({ canvas, viewport }).promise;
      page.cleanup();
      yield await toJpeg(canvas);
    }
  } finally {
    await close();
  }
}

/** Shrinks a photo. This also drops hidden details such as where it was taken. */
export async function shrinkPhoto(file: Blob): Promise<Blob> {
  const picture = await createImageBitmap(file);
  const scale = Math.min(1, LONG_SIDE / Math.max(picture.width, picture.height));
  const { canvas, context } = canvasFor(picture.width * scale, picture.height * scale);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  return toJpeg(canvas);
}
