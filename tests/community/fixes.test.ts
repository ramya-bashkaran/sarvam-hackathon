import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReadingRoomDetail, RoomSessionStatus } from "@/lib/community/rooms";

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  channels: [] as { topic: string; on: [string, { table?: string }, () => void][] }[],
  removed: 0,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/components/community/ChatRoom", () => ({ ChatRoom: () => null }));
const supabase = {
  rpc: h.rpc,
  channel(topic: string) {
    const made = { topic, on: [] as (typeof h.channels)[number]["on"] };
    h.channels.push(made);
    const chan = {
      on: (kind: string, filter: { table?: string }, hear: () => void) => { made.on.push([kind, filter, hear]); return chan; },
      subscribe: () => chan,
      presenceState: () => ({}),
    };
    return chan;
  },
  removeChannel: () => { h.removed++; },
};
vi.mock("@/lib/supabase/client", () => ({ createClient: () => supabase }));

const { ReadingRoomView } = await import("@/components/community/ReadingRoomView");
const { GuestGate } = await import("@/components/community/GuestGate");
const { CreateRoomModal } = await import("@/components/community/CreateRoomModal");
const { roomMessage } = await import("@/lib/community/rooms");
const { MAX_SUMMARY_TEXT, textToSummarise } = await import("@/lib/community/summary");

const room = (status: RoomSessionStatus, counted = false) => ({
  room: { id: "r1", name: "Quiet", about: "", isPublic: true, capacity: 5, genre: "general", inviteCode: null, bookId: null, bookTitle: null, bookAuthor: null, groupId: null, groupName: null, ownerId: "me", isHost: true, isMember: true, createdAt: "" },
  session: { id: "s1", hostId: "me", status, targetSeconds: 900, elapsedSeconds: 0, startedAt: null, pausedAt: null, completedAt: null },
  channelId: "c1", members: [], attendance: { secondsPresent: 0, counted }, weeklyStreak: 0,
}) as unknown as ReadingRoomDetail;

let root: Root;
let box: HTMLElement;
const show = (element: React.ReactElement) => act(async () => root.render(element));
const button = (words: string) => [...box.querySelectorAll("button")].find((b) => b.textContent!.includes(words))!;

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  h.rpc.mockReset().mockResolvedValue({ data: null, error: null });
  h.channels.length = 0;
  h.removed = 0;
  box = document.createElement("div");
  root = createRoot(box);
});
afterEach(() => act(async () => root.unmount()));

describe("a reading room", () => {
  it("keeps one live connection while the timer changes, and hears the next change", async () => {
    let status: RoomSessionStatus = "idle";
    h.rpc.mockImplementation(async (name: string) => {
      if (name === "room_timer_start") status = "running";
      return { data: name === "reading_room_home" ? room(status) : { ok: true, secondsPresent: 0 }, error: null };
    });
    await show(createElement(ReadingRoomView, { initialDetail: room("idle") }));
    await act(async () => button("Start the 15-minute sprint").click());
    expect(box.textContent).toContain("In Sprint");
    expect([h.channels.length, h.removed]).toEqual([1, 0]);
    status = "paused";
    await act(async () => h.channels[0].on.find(([, filter]) => filter.table === "room_sessions")![2]());
    expect(box.textContent).toContain("Sprint Paused");
  });
  it("says when the host has closed it", async () => {
    h.rpc.mockResolvedValue({ data: { ok: false, secondsPresent: 0, closed: true }, error: null });
    await show(createElement(ReadingRoomView, { initialDetail: room("idle") }));
    expect(box.querySelector("[role=alert]")!.textContent).toContain("closed this room");
  });
  it("shows a reward only to someone who earned it", async () => {
    vi.stubGlobal("confirm", () => true);
    let counted = false;
    h.rpc.mockImplementation(async (name: string) => ({ data: name === "reading_room_home" ? room("completed", counted) : { ok: true }, error: null }));
    await show(createElement(ReadingRoomView, { initialDetail: room("running") }));
    await act(async () => button("Complete Sprint").click());
    expect(box.textContent).toContain("Sprint Completed");
    expect(box.textContent).not.toContain("+50 XP");
    counted = true;
    await act(async () => h.channels[0].on.find(([, filter]) => filter.table === "room_sessions")![2]());
    expect(box.textContent).toContain("+50 XP");
    vi.unstubAllGlobals();
  });
  it("explains problems in plain words, and never shows a database error", () => {
    expect(roomMessage({ message: "room_full" })).toContain("full");
    expect(roomMessage({ message: 'relation "x" does not exist' })).toBe("Something went wrong. Try again.");
  });
});

describe("a new room", () => {
  const books = [{ id: "a", title: "Ready one", author: "", ready: true }, { id: "b", title: "My upload", author: "", ready: false }];
  it("offers a reader's own books only when it is private", async () => {
    await show(createElement(CreateRoomModal, { books, groups: [], onClose: () => {} }));
    const titles = () => [...box.querySelectorAll("#room-book option")].map((o) => o.textContent).join();
    expect(titles()).toContain("Ready one");
    expect(titles()).not.toContain("My upload");
    await act(async () => box.querySelectorAll<HTMLInputElement>("input[name=visibility]")[1].click());
    expect(titles()).toContain("My upload");
  });
});

describe("a guest", () => {
  it("is sent to the place that makes an account", async () => {
    await show(createElement(GuestGate));
    expect([...box.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/profile#account", "/profile#account"]);
  });
});

describe("a chat summary", () => {
  const said = (body: string, more = {}) => ({ name: "Dev", body, deletedAt: null, isSpoiler: false, isToxic: false, ...more });
  it("keeps the newest messages that fit, in order", () => {
    const text = textToSummarise([said("old " + "x".repeat(2000)), ...[1, 2, 3].map((n) => said(`${n} ` + "y".repeat(1900)))]);
    expect(text.length).toBeLessThanOrEqual(MAX_SUMMARY_TEXT);
    expect(text).not.toContain("old");
    expect(text.indexOf("Dev: 1 ")).toBeLessThan(text.indexOf("Dev: 3 "));
  });
  it("leaves out what was deleted, hidden or marked as a spoiler", () => {
    expect(textToSummarise([said("gone", { deletedAt: "2026-12-28" }), said("rude", { isToxic: true }), said("he dies", { isSpoiler: true }), said("Hello")])).toBe("Dev: Hello");
  });
});
