import "server-only";
import { SarvamError } from "@/lib/sarvam/client";
import type { TutorEvent } from "./types";

/** Sends each event as a server-sent event, and stops the work when the reader leaves. */
export function streamTutor(gone: AbortSignal, work: (send: (event: TutorEvent) => void, signal: AbortSignal) => Promise<void>): Response {
  const left = new AbortController();
  const signal = AbortSignal.any([gone, left.signal]);
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: TutorEvent) => {
        if (!signal.aborted) controller.enqueue(encoder.encode(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`));
      };
      try {
        await work(send, signal);
      } catch (error) {
        if (!signal.aborted) {
          if (!(error instanceof SarvamError)) console.error("Professor Bee stopped", error);
          send({ type: "error", message: error instanceof SarvamError ? error.message : "Something went wrong. Try again." });
        }
      }
      if (!signal.aborted) controller.close();
    },
    cancel: () => left.abort(),
  });
  return new Response(body, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
