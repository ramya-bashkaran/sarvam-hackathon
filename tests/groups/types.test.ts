import { describe, expect, it } from "vitest";
import { groupChapters, milestones } from "@/lib/groups/types";

describe("a group's chapters", () => {
  it("use the reader's own titles only when their copy is split the same way", () => {
    expect(groupChapters(3, ["Before the book", "One", "Two"])).toEqual([{ position: 1, title: "One" }, { position: 2, title: "Two" }]);
    expect(groupChapters(2, ["One", "Two", "Three"]).map((c) => c.title)).toEqual(["Part 1", "Part 2"]);
    expect(groupChapters(2, null)).toHaveLength(2);
  });
});

describe("milestones", () => {
  it("spread the chapters over the days, and end on the last of both", () => {
    expect(milestones([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], "2026-12-28", "2027-01-11")).toEqual([
      { chapter: 3, by: "2027-01-01" }, { chapter: 5, by: "2027-01-04" }, { chapter: 8, by: "2027-01-08" }, { chapter: 10, by: "2027-01-11" },
    ]);
  });
  it("cope with short books and short plans", () => {
    expect(milestones([0, 1], "2026-12-28", "2027-01-11").map((m) => m.chapter)).toEqual([0, 1]);
    expect(milestones([0, 1, 2], "2026-12-28", "2026-12-28")).toEqual([{ chapter: 2, by: "2026-12-28" }]);
    expect(milestones([], "2026-12-28", "2027-01-01")).toEqual([]);
  });
});
