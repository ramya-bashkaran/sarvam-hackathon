import type { BeeEvent } from "./types";

/** Reads a streamed answer, one event at a time. Returns false when it stopped before the end. */
export async function readEvents(body: ReadableStream<Uint8Array<ArrayBuffer>>, onEvent: (event: BeeEvent) => void): Promise<boolean> {
  const lines = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (let next = await lines.read(); !next.done; next = await lines.read()) {
    const pieces = (buffer + next.value).split("\n");
    buffer = pieces.pop() ?? "";
    for (const piece of pieces) {
      const event = JSON.parse(piece) as BeeEvent;
      if (event.type === "done" || event.type === "error") finished = true;
      onEvent(event);
    }
  }
  return finished;
}
