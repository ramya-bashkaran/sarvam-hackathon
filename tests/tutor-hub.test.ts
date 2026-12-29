import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryItem } from "@/lib/types";

vi.mock("next/link", () => ({ default: "a" }));
const { TutorHub } = await import("@/components/tutor/TutorHub");

const book = (id: string, title: string) => ({ book_id: id, furthest_chapter: 2, books: { id, title, author: null, genre: "scifi" } }) as unknown as LibraryItem;
const LIBRARY = [book("b1", "First"), book("b2", "Second")];
const old = { id: "old", mode: "book", subject: "An old lesson", bookId: "b2", chapterPosition: null, language: "en", createdAt: "2026-12-28T00:00:00Z", updatedAt: "2026-12-28T00:00:00Z" } as const;

let root: Root;
let box: HTMLElement;
let sent: Record<string, unknown>[];
const button = (words: string) => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(words))!;
const press = (words: string) => act(async () => button(words).click());
const choose = (label: string, value: string) => act(async () => {
  const select = box.querySelector<HTMLSelectElement>(label)!;
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
});
const way = (mode: string) => choose("[aria-label=\"Way to learn\"]", mode);
const type = async (words: string) => {
  const area = box.querySelector("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(area, words);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { box.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
};
const open = (props: object = {}) => act(async () => root.render(createElement(TutorHub, { library: LIBRARY, ...props })));

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  sent = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/tutor/session")) return Response.json({ session: old, messages: [{ id: "m", role: "bee", stage: null, content: "Old words" }] });
    const body = JSON.parse(String(init!.body)) as Record<string, unknown>;
    sent.push(body);
    const events = [{ type: "session", sessionId: body.sessionId ?? `s${sent.length}` }, ...(body.stage ? [{ type: "stage", stage: body.stage }] : []), { type: "text", text: "An answer" }, { type: "done", cut: false }];
    return new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
  }));
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

describe("a lesson with Professor Bee", () => {
  it("starts from an example question, in the way it belongs to", async () => {
    await open();
    await way("research");
    await press("Origin of the Tamil language scripts");
    expect(sent).toMatchObject([{ mode: "research", message: "Origin of the Tamil language scripts" }]);
  });

  it("uses a step for one answer, so the reply to a check gets marked", async () => {
    await open();
    await type("Why is the sky blue?");
    await press("Knowledge Check");
    await type("Because blue scatters");
    expect(sent.map((s) => s.stage)).toEqual([undefined, "check", undefined]);
    expect(sent[2].sessionId).toBe("s1");
  });

  it("starts a new lesson when the way, the book or the chapter changes", async () => {
    await open();
    await type("Why is the sky blue?");
    await way("book");
    expect(box.textContent).not.toContain("An answer");
    await type("Who is he?");
    expect(sent[1]).toMatchObject({ mode: "book", bookId: "b1", subject: "Who is he?" });
    expect(sent[1].sessionId).toBeUndefined();
    await choose("#tutor-chapter-select", "1");
    await type("And here?");
    expect(sent[2]).toMatchObject({ bookId: "b1", chapterPosition: 1 });
    expect(sent[2].sessionId).toBeUndefined();
    await choose("#tutor-book-select", "b2");
    await type("And in this one?");
    expect(sent[3]).toMatchObject({ bookId: "b2" });
    expect(sent[3].chapterPosition).toBeUndefined();
    expect(sent[3].sessionId).toBeUndefined();
  });

  it("goes on with the lesson when the open way is tapped again", async () => {
    await open();
    await type("Why is the sky blue?");
    await way("teach");
    await type("And at sunset?");
    expect(sent[1].sessionId).toBe("s1");
  });

  it("asks again after a failure, without repeating the question on the page", async () => {
    await open();
    const answer = fetch;
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ message: "BookieBee is busy." }, { status: 503 })));
    await type("Why is the sky blue?");
    expect(box.textContent).toContain("Professor Bee is busy.");
    vi.stubGlobal("fetch", answer);
    await press("Try again");
    expect(sent).toMatchObject([{ message: "Why is the sky blue?" }]);
    expect(box.textContent).toContain("An answer");
    expect(box.textContent).not.toContain("is busy");
    expect(box.querySelector("[role=log]")!.textContent!.match(/Why is the sky blue\?/g)).toHaveLength(1);
  });

  it("says so when an old lesson can't be opened", async () => {
    await open({ initialSessions: [old] });
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    await press("Lessons");
    await press("Resume");
    expect(box.querySelector("[role=alert]")!.textContent).toContain("We couldn't open that lesson");
  });

  it("opens an old lesson with its own book and chapter", async () => {
    await open({ initialSessions: [old] });
    await way("book");
    await choose("#tutor-chapter-select", "1");
    await press("Lessons");
    await press("Resume");
    expect(box.textContent).toContain("Old words");
    await type("Go on");
    expect(sent[0]).toMatchObject({ sessionId: "old", bookId: "b2" });
    expect(sent[0].chapterPosition).toBeUndefined();
  });

  it("shows where to get a book instead of failing, and keeps what was typed", async () => {
    await open({ library: [] });
    await way("book");
    await press("Explain this chapter's main ideas");
    expect(box.textContent).toContain("Add a book first");
    await type("Who is he?");
    expect(sent).toEqual([]);
    expect(box.querySelector("textarea")!.value).toBe("Who is he?");
  });

  it("offers all five languages, and asks in the one that is chosen", async () => {
    await open();
    expect([...box.querySelectorAll<HTMLOptionElement>("[aria-label='Language'] option")].map((o) => o.value)).toEqual(["en", "ta", "hi", "te", "kn"]);
    await choose("[aria-label='Language']", "te");
    await type("ఆకాశం నీలంగా ఎందుకు ఉంటుంది?");
    await press("Real-world Analogy");
    expect(sent.map((s) => s.language)).toEqual(["te", "te"]);
    expect(sent[1].message).toMatch(/^[\u0C00-\u0C7F\s.?,-]+$/);
  });

  it("speaks for a Tamil reader in Tamil", async () => {
    await open({ initialLanguage: "ta" });
    await type("வானம் ஏன் நீலம்?");
    await press("Real-world Analogy");
    await press("Quiz & Challenge");
    expect(sent.slice(1).every((s) => /^[\u0B80-\u0BFF\s.?-]+$/.test(String(s.message)))).toBe(true);
    expect(sent[2]).toMatchObject({ stage: "quiz", quizCard: true });
  });

  it("reads each answer aloud in the voice classroom, and stops when a new lesson starts or the page closes", async () => {
    const pause = vi.fn();
    vi.stubGlobal("Audio", class { play = async () => {}; pause = pause; });
    URL.createObjectURL = () => "blob:x";
    const answer = fetch;
    const said: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url !== "/api/tutor/voice") return answer(url, init);
      said.push(JSON.parse(String(init!.body)).text);
      return new Response("mp3");
    }));
    await open();
    await way("voice");
    await type("Why do we dream?");
    await act(async () => {});
    expect(said).toEqual(["An answer"]);
    expect(button("Pause Voice")).toBeTruthy();
    expect(pause).not.toHaveBeenCalled();
    await press("New lesson");
    expect(pause).toHaveBeenCalledOnce();
    await type("Why do we sleep?");
    await act(async () => {});
    expect(said).toHaveLength(2);
    await act(async () => root.render(null));
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it("does not read half an answer aloud after the reader presses Stop", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(url);
      return new Response(new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ type: "text", text: "Half an" })}\n\n`));
          init!.signal!.addEventListener("abort", () => stream.error(new Error("stopped")));
        },
      }));
    }));
    await open();
    await way("voice");
    await type("Why do we dream?");
    await act(async () => {});
    expect(box.textContent).toContain("Half an");
    await press("Stop");
    await act(async () => {});
    expect(box.querySelector("textarea")!.disabled).toBe(false);
    expect(urls).toEqual(["/api/tutor"]);
  });

  it("does not read aloud outside the voice classroom", async () => {
    await open();
    await type("Why do we dream?");
    await act(async () => {});
    expect((fetch as ReturnType<typeof vi.fn>).mock.calls.some(([url]) => url === "/api/tutor/voice")).toBe(false);
  });
});
