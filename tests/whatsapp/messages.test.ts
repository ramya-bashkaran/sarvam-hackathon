// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Source } from "@/lib/bee/types";
import { cutForWhatsApp, MAX_MESSAGE, parseCommand, phoneFrom, plainAnswer, REPLIES, reply, replyLanguage } from "@/lib/whatsapp/messages";

describe("phoneFrom", () => {
  it("takes the number out of WhatsApp's format", () => {
    expect(phoneFrom("whatsapp:+919800000001")).toBe("+919800000001");
    expect(phoneFrom(" +919800000001 ")).toBe("+919800000001");
  });
  it("refuses anything that is not a phone number", () => {
    for (const bad of ["", null, undefined, "whatsapp:919800000001", "whatsapp:+0123", "+91 98000 00001", "whatsapp:+1234567890123456"]) {
      expect(phoneFrom(bad)).toBeNull();
    }
  });
});

describe("parseCommand", () => {
  it("reads a link code in any case, and ignores spaces inside it", () => {
    expect(parseCommand("link AB12CD34")).toEqual({ kind: "link", code: "AB12CD34" });
    expect(parseCommand("  Link ab12 cd34 ")).toEqual({ kind: "link", code: "ab12cd34" });
    expect(parseCommand("link")).toEqual({ kind: "link", code: "" });
  });
  it("leaves a question that starts with link alone", () => {
    expect(parseCommand("link the two chapters for me")).toEqual({ kind: "question", text: "link the two chapters for me" });
  });
  it("reads help and answer, in English and Tamil", () => {
    for (const text of ["help", "Hi!", "hello", "உதவி", "வணக்கம்"]) expect(parseCommand(text)).toEqual({ kind: "help" });
    for (const text of ["answer", "Answer.", "பதில்"]) expect(parseCommand(text)).toEqual({ kind: "answer" });
    expect(parseCommand("answer this: who is he?")).toMatchObject({ kind: "question" });
    expect(parseCommand("Hi, who is Holmes?")).toMatchObject({ kind: "question" });
  });
  it("reads the book list and a number reply", () => {
    expect(parseCommand("புத்தகம்")).toEqual({ kind: "books" });
    expect(parseCommand("book")).toEqual({ kind: "books" });
    expect(parseCommand("Books")).toEqual({ kind: "books" });
    expect(parseCommand(" 2 ")).toEqual({ kind: "pick", number: 2 });
  });
  it("treats everything else as a question", () => {
    expect(parseCommand("Who is Holmes?")).toEqual({ kind: "question", text: "Who is Holmes?" });
    expect(parseCommand("linking is hard")).toEqual({ kind: "question", text: "linking is hard" });
    expect(parseCommand("book of the month?")).toEqual({ kind: "question", text: "book of the month?" });
    expect(parseCommand("2024")).toEqual({ kind: "question", text: "2024" });
  });
});

describe("replyLanguage", () => {
  it("answers in Tamil for Tamil text, and in English for anything else", () => {
    expect(replyLanguage("இந்த அத்தியாயம் எதைப் பற்றியது?")).toBe("ta");
    expect(replyLanguage("What is this chapter about?")).toBe("en");
    expect(replyLanguage("???")).toBe("en");
    expect(replyLanguage("")).toBe("en");
  });
});

describe("cutForWhatsApp", () => {
  it("leaves a short message alone", () => {
    expect(cutForWhatsApp("Hello.")).toBe("Hello.");
  });
  it("cuts a long one to fit, at a sentence end", () => {
    const long = "This is a sentence. ".repeat(200);
    const cut = cutForWhatsApp(long);
    expect(cut.length).toBeLessThanOrEqual(MAX_MESSAGE);
    expect(cut.endsWith("sentence.…")).toBe(true);
  });
  it("cuts text with no breaks", () => {
    expect(cutForWhatsApp("x".repeat(5000)).length).toBe(MAX_MESSAGE);
  });
});

describe("plainAnswer", () => {
  const sources: Source[] = [
    { label: 1, chapter: 2, paragraph: 4 },
    { label: 2, chapter: 0, paragraph: 1 },
  ];
  it("drops markdown and turns citations into a note of chapters", () => {
    const text = "**Holmes** is a detective [1]. He met Watson [2][1].\n\n- He plays the violin\n- `Baker Street`";
    expect(plainAnswer(text, sources, "en")).toBe("Holmes is a detective. He met Watson.\n\n• He plays the violin\n• Baker Street\n\nFrom chapters 1, 3");
  });
  it("names one chapter in the singular", () => {
    expect(plainAnswer("Yes [1].", sources, "en")).toBe("Yes.\n\nFrom chapter 3");
  });
  it("drops a number that is not a real passage, and adds no note", () => {
    expect(plainAnswer("Maybe [9].", sources, "en")).toBe("Maybe.");
  });
  it("writes the note in Tamil", () => {
    expect(plainAnswer("ஆம் [1].", sources, "ta")).toBe("ஆம்.\n\nமூலம்: அத்தியாயம் 3");
  });
});

describe("replies", () => {
  it("has a short English and Tamil text for every case", () => {
    for (const [name, texts] of Object.entries(REPLIES)) {
      expect(texts.en.length, name).toBeGreaterThan(10);
      expect(texts.ta, name).toMatch(/\p{Script=Tamil}/u);
      expect(texts.en.length, name).toBeLessThan(MAX_MESSAGE);
      expect(texts.ta.length, name).toBeLessThan(MAX_MESSAGE);
    }
  });
  it("defaults to English", () => {
    expect(reply("failed")).toBe(REPLIES.failed.en);
    expect(reply("failed", "ta")).toBe(REPLIES.failed.ta);
  });
});
