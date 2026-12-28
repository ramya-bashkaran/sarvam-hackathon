import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const pages = (readdirSync("app", { recursive: true }) as string[]).filter((path) => path.endsWith("page.tsx"));

describe("Loading screens", () => {
  it("gives every page behind the menu its own bee, from its folder or the one above", () => {
    const inside = pages.filter((path) => path.startsWith("(shell)"));
    expect(inside.length).toBeGreaterThan(10);
    for (const page of inside) {
      let folder = dirname(page);
      while (folder !== "(shell)" && !existsSync(join("app", folder, "loading.tsx"))) folder = dirname(folder);
      expect(folder, `${page} has no loading screen`).not.toBe("(shell)");
    }
  });
  it("covers the way in, and opening a book", () => {
    expect(existsSync("app/loading.tsx") && existsSync("app/read/[bookId]/loading.tsx")).toBe(true);
  });
  it("has no layout behind the menu that waits, because it would hold the bee back", () => {
    for (const layout of (readdirSync("app/(shell)", { recursive: true }) as string[]).filter((path) => path.endsWith("layout.tsx") && path !== "layout.tsx")) {
      expect(readFileSync(join("app/(shell)", layout), "utf8"), layout).not.toContain("await ");
    }
  });
  it("runs the app next to its database, in Mumbai", () => {
    expect(JSON.parse(readFileSync("vercel.json", "utf8")).regions).toEqual(["bom1"]);
  });
});
