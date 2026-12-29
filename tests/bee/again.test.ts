import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/client", () => {
  const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done({ data: [], error: null }) };
  for (const step of ["select", "eq", "order", "limit"]) query[step] = () => query;
  return { createClient: () => ({ from: () => query }) };
});
const { BeeChat } = await import("@/components/bee/BeeChat");

let root: Root;
let box: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; };
  box = document.createElement("div");
  document.body.append(box);
  root = createRoot(box);
});
afterEach(async () => {
  await act(async () => root.unmount());
  box.remove();
  vi.unstubAllGlobals();
});

it("asks a failed question again, with its passage, without typing it twice", async () => {
  const asked: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    asked.push(JSON.parse(String(init.body)));
    if (asked.length === 1) return Response.json({ message: "BookieBee is busy." }, { status: 503 });
    return new Response([{ type: "text", text: "Because of pride." }, { type: "done", cut: false, partial: false }].map((e) => `${JSON.stringify(e)}\n`).join(""));
  }));
  await act(async () => root.render(createElement(BeeChat, {
    bookId: "b", chapter: 0, place: { current: 4 }, language: "en", isStudy: false, outfit: "general",
    ask: { action: "explain", quote: "He lay down.", paragraph: 2 }, onAsked: () => {}, onGo: () => {}, onTalk: () => {}, onClose: () => {},
  })));
  await act(async () => {});
  expect(box.textContent).toContain("BookieBee is busy.");
  await act(async () => [...box.querySelectorAll("button")].find((b) => b.textContent === "Try again")!.click());
  await act(async () => {});
  expect(asked).toHaveLength(2);
  expect(asked[1]).toEqual(asked[0]);
  expect(asked[1]).toMatchObject({ action: "explain", quote: "He lay down.", paragraph: 2, think: false });
  expect(box.textContent).toContain("Because of pride.");
  expect(box.textContent).not.toContain("is busy");
  expect(box.querySelectorAll(".from-reader")).toHaveLength(1);
});
