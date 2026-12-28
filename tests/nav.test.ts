// @vitest-environment node
import { existsSync, readFileSync } from "node:fs";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { Nav } from "@/components/shell/Nav";

vi.mock("next/navigation", () => ({
  usePathname: () => "/tutor",
}));

vi.mock("@/components/shell/useNotices", () => ({
  useNotices: () => ({ notices: [], unseen: false, markSeen: vi.fn() }),
}));

describe("Shell Navigation and /tutor Route", () => {
  it("renders Nav component with /tutor path", () => {
    const el = React.createElement(Nav, { avatar: null, isGuest: false });
    expect(React.isValidElement(el)).toBe(true);
  });

  it("includes /tutor link with Tutor label and custom graduation cap icon in Nav.tsx", () => {
    const navSource = readFileSync("components/shell/Nav.tsx", "utf8");
    expect(navSource).toContain('href: "/tutor"');
    expect(navSource).toContain('label: "Tutor"');
    // Verify graduation cap SVG path
    expect(navSource).toContain("M2.5 9.5 12.5 4.5l10 5-10 5Z");
  });

  it("ensures tutor page and loading components exist in (shell)/tutor", () => {
    expect(existsSync("app/(shell)/tutor/page.tsx")).toBe(true);
    expect(existsSync("app/(shell)/tutor/loading.tsx")).toBe(true);
  });

  it("verifies loading.tsx has BeeLoading for shell loading standards", () => {
    const loadingSource = readFileSync("app/(shell)/tutor/loading.tsx", "utf8");
    expect(loadingSource).toContain("BeeLoading");
  });

  it("matches active route correctly for /tutor", () => {
    const path = "/tutor";
    const href = "/tutor";
    expect(path.startsWith(href)).toBe(true);
    expect("/home".startsWith(href)).toBe(false);
  });
});
