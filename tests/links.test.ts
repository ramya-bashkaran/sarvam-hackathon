import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const under = (folder: string, end: RegExp) => (readdirSync(folder, { recursive: true }) as string[]).filter((path) => end.test(path)).map((path) => join(folder, path));

/** Every page's address, with "x" standing for anything in square brackets. */
const pages = new Set(under("app", /page\.tsx$/).map((path) => path.replace(/^app|\/\([^)]*\)|\/page\.tsx$/g, "").replace(/\[[^\]]+\]/g, "x") || "/"));

describe("links inside the app", () => {
  it("all lead to a page that exists", () => {
    const lost: string[] = [];
    let found = 0;
    for (const file of [...under("app", /\.tsx?$/), ...under("components", /\.tsx?$/)]) {
      for (const [, , address] of readFileSync(file, "utf8").matchAll(/(?:href=\{?|\bpush\(|\breplace\(|\bredirect\(|\bhref: )(["`])(\/[^"`]*)\1/g)) {
        const path = address.replace(/\$\{[^}]*\}/g, "x").replace(/[?#].*$/, "");
        found++;
        // One part of an address, such as group_x, stands for a whole one.
        if (!pages.has(path.replace(/\/[a-z]+_x\b/g, "/x"))) lost.push(`${file}: ${address}`);
      }
    }
    expect(found).toBeGreaterThan(50);
    expect(lost).toEqual([]);
  });
});
