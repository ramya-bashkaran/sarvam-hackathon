// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { addressOf, parseResults, plain, searchWeb } from "@/lib/search/web";

vi.mock("server-only", () => ({}));

const page = `
<div class="result"><h2><a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FPhotosynthesis&amp;rut=abc">Photo<b>synthesis</b> &amp; light</a></h2>
<a class="result__snippet" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fen.wikipedia.org%2Fwiki%2FPhotosynthesis">Plants turn <b>light</b> into sugar.&nbsp;It&#39;s <script>alert(1)</script>vital.</a></div>
<div class="result"><a class="result__a" href="https://example.com/a">Second</a><a class="result__snippet" href="x">Another snippet</a></div>
<div class="result"><a class="result__a" href="https://example.com/a">Duplicate</a></div>
<div class="result"><a class="result__a" href="javascript:alert(1)">Bad link</a></div>
<div class="result"><a class="result__a" href="https://example.com/c">No snippet</a></div>`;

afterEach(() => vi.restoreAllMocks());

describe("web search results", () => {
  it("turns HTML into plain text", () => {
    expect(plain("A <b>bold</b>&nbsp;idea &amp; &#x41;&#66; <style>p{}</style>done")).toBe("A bold idea & AB done");
  });
  it("unwraps DuckDuckGo links and keeps only web addresses", () => {
    expect(addressOf("//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fx%3Fa%3D1")).toBe("https://example.com/x?a=1");
    expect(addressOf("javascript:alert(1)")).toBeNull();
    expect(addressOf("https://duckduckgo.com/y.js?ad=1")).toBeNull();
  });
  it("reads titles, links and snippets, and skips duplicates and bad links", () => {
    expect(parseResults(page)).toEqual([
      { title: "Photosynthesis & light", url: "https://en.wikipedia.org/wiki/Photosynthesis", snippet: "Plants turn light into sugar. It's vital." },
      { title: "Second", url: "https://example.com/a", snippet: "Another snippet" },
      { title: "No snippet", url: "https://example.com/c", snippet: "" },
    ]);
  });
  it("returns no more than asked", () => {
    expect(parseResults(page, 1)).toHaveLength(1);
  });
});

describe("searchWeb", () => {
  it("sends a cleaned query and returns results", async () => {
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(page));
    const results = await searchWeb("  what is\n\tphotosynthesis? ");
    expect(String(fetch.mock.calls[0][0])).toBe("https://html.duckduckgo.com/html/?q=what+is+photosynthesis%3F");
    expect(results).toHaveLength(3);
  });
  it("does not search for an empty query", async () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    expect(await searchWeb(" \n\u0000 ")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("tries again when DuckDuckGo is busy", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(new Response("", { status: 202 })).mockResolvedValueOnce(new Response(page));
    expect(await searchWeb("bees", { retryMs: 0 })).toHaveLength(3);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("gives no results, not an error, when it can't be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));
    expect(await searchWeb("bees", { retryMs: 0 })).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("gives no results when the search takes too long", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("timed out", "TimeoutError")))));
    expect(await searchWeb("bees", { timeoutMs: 10, retryMs: 0 })).toEqual([]);
  });
  it("stops quietly when the reader leaves", async () => {
    const controller = new AbortController();
    controller.abort();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new DOMException("aborted", "AbortError"));
    expect(await searchWeb("bees", { signal: controller.signal })).toEqual([]);
  });
});
