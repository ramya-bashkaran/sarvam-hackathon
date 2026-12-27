import { describe, expect, it } from "vitest";
import { MAX_NOTE_SECONDS, oggSeconds } from "@/lib/whatsapp/audio";
import { oggNote } from "./ogg";

describe("oggSeconds", () => {
  it("reads the length from the last page", () => {
    expect(oggSeconds(oggNote(12.5))).toBe(12.5);
  });
  it("works on a view into a larger buffer", () => {
    const note = oggNote(7);
    const outer = new Uint8Array(note.length + 10);
    outer.set(note, 10);
    expect(oggSeconds(outer.subarray(10))).toBe(7);
  });
  it("answers null for anything that is not an Ogg file", () => {
    expect(oggSeconds(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    expect(oggSeconds(new Uint8Array(100))).toBeNull();
  });
  it("answers null when the length makes no sense", () => {
    expect(oggSeconds(oggNote(4000))).toBeNull();
  });
  it("caps notes at 30 seconds", () => {
    expect(MAX_NOTE_SECONDS).toBe(30);
  });
});
