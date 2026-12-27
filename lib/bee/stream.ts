import "server-only";
import { SarvamError } from "@/lib/sarvam/client";
import type { BeeEvent } from "./types";

/** Sends one JSON event per line, and stops the work when the reader leaves. */
export function streamEvents(gone: AbortSignal, work: (send: (event: BeeEvent) => void, signal: AbortSignal) => Promise<void>): Response {
  const left = new AbortController();
  const signal = AbortSignal.any([gone, left.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: BeeEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      try {
        await work(send, signal);
      } catch (error) {
        if (!signal.aborted) {
          if (!(error instanceof SarvamError)) console.error("BookieBee stopped", error);
          send({ type: "error", message: error instanceof SarvamError ? error.message : "Something went wrong. Try again." });
        }
      }
      if (!signal.aborted) controller.close();
    },
    cancel: () => left.abort(),
  });
  return new Response(body, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
