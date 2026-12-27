// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { embed } from "@/lib/sarvam/embed";
import { linkTo, partsOf, searchRequest, type Found } from "@/lib/search/types";

describe("Parts of a chapter", () => {
  it("joins short paragraphs, and remembers where each part starts", () => {
    const parts = partsOf(Array.from({ length: 12 }, (_, i) => `${i} `.padEnd(120, "x")));
    expect(parts.map((p) => p.start)).toEqual([0, 5, 10]);
    expect(parts[0].text.length).toBeGreaterThanOrEqual(500);
  });
  it("covers every paragraph once, however long the chapter is", () => {
    const paragraphs = Array.from({ length: 9000 }, (_, i) => `${i}-`.padEnd(300, "y"));
    const parts = partsOf(paragraphs);
    expect(parts.length).toBeLessThanOrEqual(2000);
    expect(parts.map((p) => p.text).join("\n")).toBe(paragraphs.join("\n"));
  });
  it("copes with an empty chapter", () => expect(partsOf([])).toEqual([]));
});

describe("Results", () => {
  const found: Found = { kind: "passage", id: "x", bookId: "b", bookTitle: "", chapter: 2, chapterTitle: "", paragraph: 7, label: "", text: "" };
  it("open at the passage, the card, or nowhere", () => {
    expect(linkTo(found)).toBe("/read/b?chapter=2&p=7");
    expect(linkTo({ ...found, kind: "card", id: "c1" })).toBe("/library/cards/c1");
    expect(linkTo({ ...found, bookId: null })).toBeNull();
  });
  it("need a few letters to look for", () => {
    expect(searchRequest.safeParse({ query: " a " }).success).toBe(false);
    expect(searchRequest.safeParse({ query: "மழை" }).success).toBe(true);
    expect(searchRequest.safeParse({}).success).toBe(true);
  });
});

describe("Turning text into meaning", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubEnv("SARVAM_API_KEY", "k");
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockReset().mockImplementation(async (_url: string, init: { body: string }) => {
      const { input } = JSON.parse(init.body) as { input: string[] };
      // Out of order, to show the answers are put back where they belong.
      return Response.json({ data: input.map((text, index) => ({ index, embedding: Array.from({ length: 768 }, () => text.length / 1000) })).reverse() });
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).input as string[]);

  it("marks questions and texts differently, and keeps 256 numbers in order", async () => {
    const out = await embed(["a", "bbb"], "text");
    expect(sent()[0]).toEqual(["title: none | text: a", "title: none | text: bbb"]);
    expect(out.map((v) => JSON.parse(v).length)).toEqual([256, 256]);
    expect(JSON.parse(out[0])[0]).toBeLessThan(JSON.parse(out[1])[0]);
    await embed(["who forgave him"], "query");
    expect(sent()[1]).toEqual(["task: search result | query: who forgave him"]);
  });
  it("sends a long chapter in several requests", async () => {
    expect(await embed(Array.from({ length: 150 }, () => "x".repeat(900)), "text")).toHaveLength(150);
    expect(sent().length).toBeGreaterThan(1);
    expect(sent().every((s) => s.length <= 64)).toBe(true);
  });
  it("doesn't pass on an answer with something missing", async () => {
    fetchMock.mockResolvedValue(Response.json({ data: [] }));
    await expect(embed(["a"], "text")).rejects.toMatchObject({ code: "invalid" });
  });
});
