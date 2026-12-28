import { describe, expect, it } from "vitest";
import { noticesFrom, type NoticeFacts } from "@/lib/notices";

const quiet: NoticeFacts = { day: "2026-12-27", due: 0, streak: 0, activeToday: false, posts: [], chats: [], joins: [] };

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
  it("counts unread chat messages, and the key changes when more arrive", () => {
    const chats = [{ channel: "c1", group: "a", name: "Owls", unread: 2 }, { channel: "c2", group: null, name: "a private chat", unread: 1 }];
    const list = noticesFrom({ ...quiet, chats });
    expect(list.map((n) => n.text)).toEqual(["2 new messages in Owls.", "1 new message in a private chat."]);
    expect(list[0]).toMatchObject({ kind: "chat", key: "chat:c1:2", href: "/community/a" });
    expect(list[1].href).toBe("/community/chat");
    expect(noticesFrom({ ...quiet, chats: [{ ...chats[0], unread: 3 }] })[0].key).toBe("chat:c1:3");
  });
  it("tells admins who joined, and the key changes when someone newer joins", () => {
    const joins = [
      { group: "a", groupName: "Owls", name: "Asha", at: "2026-12-28T10:00:00Z" },
      { group: "b", groupName: "Bees", name: "Ravi", at: "2026-12-28T09:00:00Z" },
      { group: "b", groupName: "Bees", name: "Mina", at: "2026-12-27T09:00:00Z" },
    ];
    const list = noticesFrom({ ...quiet, joins });
    expect(list.map((n) => n.text)).toEqual(["Asha joined Owls.", "2 new members joined Bees."]);
    expect(list[0]).toMatchObject({ kind: "member", key: "member:a:2026-12-28T10:00:00Z", href: "/community/a" });
    expect(list[1].key).toBe("member:b:2026-12-28T09:00:00Z");
  });
  it("caps a long count", () => {
    expect(noticesFrom({ ...quiet, chats: [{ channel: "c", group: "a", name: "Owls", unread: 99 }] })[0].text).toBe("99+ new messages in Owls.");
  });
});
