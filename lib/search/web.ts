import "server-only";

/** Searches the web through DuckDuckGo's plain HTML page. It needs no key and no package. */

export interface WebResult {
  title: string;
  url: string;
  snippet: string;
}

const ENDPOINT = "https://html.duckduckgo.com/html/";
export const MAX_QUERY = 200;
const MOST_RESULTS = 8;
const MAX_SNIPPET = 400;
const MAX_PAGE = 500_000;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", hellip: "…", ndash: "–", mdash: "—" };

/** Plain text from a piece of HTML: no tags, no entities, no extra spaces. */
export function plain(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] === "#") {
        const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : " ";
      }
      return ENTITIES[name.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** DuckDuckGo wraps each link in a redirect. Only ordinary web addresses are kept. */
export function addressOf(href: string): string | null {
  try {
    const url = new URL(plain(href), "https://duckduckgo.com");
    const target = url.hostname.endsWith("duckduckgo.com") && url.pathname === "/l/" ? url.searchParams.get("uddg") : url.href;
    if (!target) return null;
    const real = new URL(target);
    return (real.protocol === "https:" || real.protocol === "http:") && !real.hostname.endsWith("duckduckgo.com") ? real.href : null;
  } catch {
    return null;
  }
}

/** Reads results out of DuckDuckGo's HTML page. */
export function parseResults(html: string, most = MOST_RESULTS): WebResult[] {
  const results: WebResult[] = [];
  // Each result is a block that starts at its title link.
  const blocks = html.slice(0, MAX_PAGE).split(/(?=<a\b[^>]*\bclass="[^"]*\bresult__a\b)/).slice(1);
  for (const block of blocks) {
    const link = /<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    const url = link && addressOf(link[1]);
    const title = link && plain(link[2]);
    if (!url || !title || results.some((r) => r.url === url)) continue;
    const found = /<a\b[^>]*\bclass="[^"]*\bresult__snippet\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    results.push({ title, url, snippet: found ? plain(found[1]).slice(0, MAX_SNIPPET) : "" });
    if (results.length >= most) break;
  }
  return results;
}

interface Options {
  most?: number;
  timeoutMs?: number;
  /** Wait before the second try, when DuckDuckGo is busy. */
  retryMs?: number;
  signal?: AbortSignal;
}

/** Searches the web. Answers with no results, never an error, when the query is empty or the search can't be reached. */
export async function searchWeb(query: string, { most = MOST_RESULTS, timeoutMs = 8_000, retryMs = 600, signal }: Options = {}): Promise<WebResult[]> {
  const words = query.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_QUERY);
  if (!words) return [];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const deadline = AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetch(`${ENDPOINT}?${new URLSearchParams({ q: words })}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Readora/1.0)", Accept: "text/html" },
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
        cache: "no-store",
      });
      // DuckDuckGo answers 202 or 429 when it is asked too often.
      if (response.ok && response.status !== 202) return parseResults(await response.text(), Math.min(Math.max(most, 1), MOST_RESULTS));
      console.error(`Web search answered ${response.status}`);
    } catch (error) {
      if (signal?.aborted) return [];
      console.error("Web search failed", (error as Error).name);
    }
    if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, retryMs));
  }
  return [];
}
