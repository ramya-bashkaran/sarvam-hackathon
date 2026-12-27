import { describe, expect, it } from "vitest";
import { authProblem, nameFrom, safeNext } from "@/lib/account";

describe("where a reader lands after signing in", () => {
  it("allows only our own pages", () => {
    const invite = `/join/${"0a".repeat(10)}`;
    expect(safeNext(invite)).toBe(invite);
    expect(safeNext("/profile")).toBe("/profile");
    expect(safeNext("/library?drive=1")).toBe("/library?drive=1");
    expect(safeNext("/settings?reset=1")).toBe("/settings?reset=1");
    for (const bad of [undefined, "", "/settings", "/settings?reset=1&x=1", "https://evil.example", "//evil.example", "/join/../api", `${invite}?x=1`, `${invite}\nSet-Cookie: a=b`, "/library", "/library?drive=2", "/library?drive=1&next=x", "/library?drive=1//evil.example"]) expect(safeNext(bad)).toBe("/home");
  });
});

describe("a new reader's name", () => {
  it("uses the name they typed", () => expect(nameFrom({ display_name: " Meena Kumari " })).toBe("Meena Kumari"));
  it("keeps only the first name from Google, because groups see it", () => {
    expect(nameFrom({ full_name: "Meena Kumari", email: "m@example.com" })).toBe("Meena");
    expect(nameFrom({ name: "மீனா குமாரி" })).toBe("மீனா");
  });
  it("fits the database, and is empty when there is no name", () => {
    expect([...nameFrom({ display_name: "அ".repeat(60) })!]).toHaveLength(40);
    expect(nameFrom({ display_name: "  ", full_name: 5 })).toBeNull();
    expect(nameFrom(undefined)).toBeNull();
  });
});

describe("sign-in problems", () => {
  it("never shows a raw error", () => {
    expect(authProblem({ code: "invalid_credentials", status: 400 })).toBe("That email and password don't match.");
    expect(authProblem({ code: "anything", status: 429 })).toContain("Wait a few minutes");
    expect(authProblem({})).toContain("Check your connection");
  });
});
