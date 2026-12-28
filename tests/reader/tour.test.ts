import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { nextStep, SAMPLE } from "@/lib/tour";

describe("Try it in a minute", () => {
  it("opens a chapter that is really in the ready books", () => {
    const book = JSON.parse(readFileSync("supabase/ready-books/the-happy-prince.json", "utf8"));
    expect(book.id).toBe(SAMPLE.bookId);
    expect(book.chapters[SAMPLE.chapter].title).toBe(SAMPLE.title);
  });
  it("moves on step by step", () => {
    expect(nextStep("listen", "closed the episode")).toBe("talk");
    expect(nextStep("talk", "talked")).toBe("card");
    expect(nextStep("card", "kept a card")).toBe("kept");
  });
  it("lets visitors skip a step, and never goes back", () => {
    expect(nextStep("listen", "talked")).toBe("card");
    expect(nextStep("listen", "kept a card")).toBe("kept");
    expect(nextStep("card", "closed the episode")).toBe("card");
    expect(nextStep("kept", "talked")).toBe("kept");
  });
});
