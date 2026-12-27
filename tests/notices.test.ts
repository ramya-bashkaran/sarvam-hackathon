import { describe, expect, it } from "vitest";
import { noticesFrom, type NoticeFacts } from "@/lib/notices";

const quiet: NoticeFacts = { day: "2026-12-27", due: 0, streak: 0, activeToday: false, posts: [] };

describe("the bell", () => {
  it("says nothing when there is nothing to say", () => {
    expect(noticesFrom(quiet)).toEqual([]);
    expect(noticesFrom({ ...quiet, streak: 4, activeToday: true })).toEqual([]);
  });
  it("mentions a streak only while it can still be lost", () => {
    expect(noticesFrom({ ...quiet, streak: 4 })[0]).toMatchObject({ kind: "streak", text: expect.stringContaining("4-day streak") });
  });
  it("counts cards that are due", () => {
    expect(noticesFrom({ ...quiet, due: 1 })[0].text).toBe("1 card is ready to practise.");
    expect(noticesFrom({ ...quiet, due: 3 })[0].text).toBe("3 cards are ready to practise.");
  });
  it("gives one line for each group, and a new key when someone posts again", () => {
    const posts = [{ id: 9, group: "a", name: "Owls" }, { id: 8, group: "b", name: "Bees" }, { id: 7, group: "a", name: "Owls" }];
    const list = noticesFrom({ ...quiet, posts });
    expect(list.map((n) => n.text)).toEqual(["2 new posts in Owls.", "A new post in Bees."]);
    expect(list[0]).toMatchObject({ key: "group:9", href: "/community/a" });
  });
});
