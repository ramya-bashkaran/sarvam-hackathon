// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  reader: { id: "reader-1", isGuest: false, email: "a@example.com" } as { id: string; isGuest: boolean; email: string } | null,
  search: vi.fn(),
  limit: true,
  ready: true,
  call: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  getReader: async () => ({
    reader: h.reader,
    supabase: { rpc: async (name: string, args: unknown) => (name === "claim_community_ai" ? { data: h.limit, error: null } : h.search(args)) },
  }),
  requireReader: vi.fn(),
}));
vi.mock("@/lib/sarvam/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/sarvam/client")>()),
  sarvamIsReady: () => h.ready,
  call: h.call,
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("server-only", () => ({}));

import { GET } from "@/app/api/community/search/route";
import { genreFromWord, parseSearch } from "@/lib/community/search";

const get = (query: string) => GET(new Request(`http://x/api/community/search?${query}`));
const page = (items: unknown[] = [], next: number | null = null) => ({ data: { items, next }, error: null });
const guess = (choice: string, probability: number) => ({ json: async () => ({ answers: { genre: { choice, probabilities: { [choice]: probability } } } }) });

beforeEach(() => {
  h.reader = { id: "reader-1", isGuest: false, email: "a@example.com" };
  h.limit = true;
  h.ready = true;
  h.search.mockReset();
  h.call.mockReset();
});

describe("search words", () => {
  it("knows plain genre words", () => {
    expect(genreFromWord("Fantasy")).toBe("fantasy");
    expect(genreFromWord("sci-fi")).toBe("scifi");
    expect(genreFromWord(" science   fiction ")).toBe("scifi");
    expect(genreFromWord("thriller")).toBe("mystery");
    expect(genreFromWord("dragons")).toBeNull();
    expect(genreFromWord("")).toBeNull();
  });

  it("checks the request", () => {
    expect(parseSearch(new URLSearchParams("q=hi&genre=fantasy&kinds=club,room&cursor=20"))).toMatchObject({ q: "hi", genre: "fantasy", kinds: ["club", "room"], cursor: 20 });
    expect(parseSearch(new URLSearchParams("genre=cooking"))).toBeNull();
    expect(parseSearch(new URLSearchParams("kinds=user"))).toBeNull();
    expect(parseSearch(new URLSearchParams("cursor=-1"))).toBeNull();
    expect(parseSearch(new URLSearchParams(`q=${"a".repeat(81)}`))).toBeNull();
  });
});

describe("search route", () => {
  it("keeps guests out", async () => {
    h.reader = { id: "g", isGuest: true, email: "" };
    expect((await get("q=hi")).status).toBe(403);
    expect(h.search).not.toHaveBeenCalled();
  });

  it("rejects a bad request", async () => {
    expect((await get("genre=cooking")).status).toBe(400);
    expect(h.search).not.toHaveBeenCalled();
  });

  it("filters by genre and pages", async () => {
    h.search.mockReturnValue(page([{ kind: "club", id: "1" }], 20));
    const body = await (await get("genre=fantasy&cursor=0")).json();
    expect(h.search).toHaveBeenCalledWith({ p_query: null, p_genre: "fantasy", p_kinds: null, p_cursor: 0, p_limit: 20 });
    expect(body).toMatchObject({ next: 20, genre: "fantasy", guessed: false });
  });

  it("treats a genre word as a genre, without asking Sarvam", async () => {
    h.search.mockReturnValue(page());
    await get("q=sci-fi");
    expect(h.search).toHaveBeenCalledWith(expect.objectContaining({ p_query: null, p_genre: "scifi" }));
    expect(h.call).not.toHaveBeenCalled();
  });

  it("does not ask Sarvam when words already match", async () => {
    h.search.mockReturnValue(page([{ kind: "club", id: "1" }]));
    await get("q=dragons");
    expect(h.call).not.toHaveBeenCalled();
  });

  it("guesses a genre when nothing matches and Prism is sure", async () => {
    h.search.mockReturnValueOnce(page()).mockReturnValueOnce(page([{ kind: "club", id: "9" }]));
    h.call.mockResolvedValue(guess("fantasy", 0.95));
    const body = await (await get("q=dragons")).json();
    expect(h.search).toHaveBeenLastCalledWith(expect.objectContaining({ p_query: null, p_genre: "fantasy" }));
    expect(body).toMatchObject({ genre: "fantasy", guessed: true });
    expect(body.items).toHaveLength(1);
  });

  it("ignores a guess that is not sure enough", async () => {
    h.search.mockReturnValue(page());
    h.call.mockResolvedValue(guess("fantasy", 0.6));
    const body = await (await get("q=dragons")).json();
    expect(h.search).toHaveBeenCalledTimes(1);
    expect(body).toMatchObject({ items: [], genre: null, guessed: false });
  });

  it("falls back to the plain result when Prism fails", async () => {
    h.search.mockReturnValue(page());
    h.call.mockRejectedValue(new Error("down"));
    const response = await get("q=dragons");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ items: [], guessed: false });
  });

  it("skips Prism when the daily limit is used up or Sarvam is not set up", async () => {
    h.search.mockReturnValue(page());
    h.limit = false;
    await get("q=dragons");
    h.limit = true;
    h.ready = false;
    await get("q=dragons");
    expect(h.call).not.toHaveBeenCalled();
  });

  it("does not guess on later pages", async () => {
    h.search.mockReturnValue(page());
    await get("q=dragons&cursor=20");
    expect(h.call).not.toHaveBeenCalled();
  });

  it("reports a search failure kindly", async () => {
    h.search.mockReturnValue({ data: null, error: { message: "boom" } });
    const response = await get("q=hi");
    expect(response.status).toBe(502);
    expect(JSON.stringify(await response.json())).not.toContain("boom");
  });
});
