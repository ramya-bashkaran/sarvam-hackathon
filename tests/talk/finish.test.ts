import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  voice: { state: "listening", muted: false, left: 200, start: async () => null, stop: async () => {}, toggleMute: () => {} } as Record<string, unknown>,
  heard: (() => {}) as (role: "reader" | "bee", text: string) => void,
  ended: (() => {}) as (why: string) => void,
  finished: 0,
  cards: 0,
}));
vi.mock("@/components/talk/useVoice", () => ({
  checkMicrophone: async () => null,
  useVoice: (onHeard: typeof h.heard, onEnd: typeof h.ended) => {
    h.heard = onHeard;
    h.ended = onEnd;
    return h.voice;
  },
}));
vi.mock("@/components/cards/CardMaker", async () => {
  const { useEffect } = await import("react");
  return { CardMaker: () => { useEffect(() => { h.cards++; }, []); return "THE CARD"; } };
});
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      upsert: async () => ({ error: null }),
      update: () => ({ eq: async () => { h.finished++; return { error: null }; } }),
      delete: () => ({ eq: async () => ({ error: null }) }),
    }),
  }),
}));
const { Talk } = await import("@/components/talk/Talk");

let root: Root;
let box: HTMLElement;
const press = (words: string) => act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(words))!.click());

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  Object.assign(h, { finished: 0, cards: 0 });
  h.voice.state = "listening";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ talkId: "t1", language: "en", lines: [{ position: 0, role: "bee", content: "Why?" }], variables: {} })));
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
  await act(async () => root.render(createElement(Talk, { bookId: "b", chapter: 0, chapterTitle: "One", language: "en", isStudy: false, outfit: "general", onClose: () => {} })));
  await press("Talk out loud");
  await act(async () => h.heard("reader", "He was proud."));
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

describe("finishing a spoken talk", () => {
  it("makes one card when the reader taps Finish while BookieBee says goodbye", async () => {
    h.voice.state = "ending";
    await press("Finish and make my card");
    expect(box.textContent).toContain("THE CARD");
    h.voice.state = "off";
    await act(async () => h.ended("bee"));
    expect(box.textContent).toContain("THE CARD");
    expect([h.finished, h.cards]).toEqual([1, 1]);
  });
  it("goes to the card by itself after BookieBee's goodbye", async () => {
    h.voice.state = "off";
    await act(async () => h.ended("bee"));
    expect([h.finished, h.cards]).toEqual([1, 1]);
  });
  it("doesn't bring back a talk that was deleted during the goodbye", async () => {
    h.voice.state = "ending";
    await press("Finish and make my card");
    await press("Delete conversation");
    h.voice.state = "off";
    await act(async () => h.ended("bee"));
    expect(box.textContent).toContain("Conversation deleted.");
    expect(box.textContent).toContain("Talk out loud");
  });
});
