// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { suggestTraits } from "@/lib/avatar/suggest";
import { DEFAULT_TRAITS, toTraits, TRAIT_KEYS } from "@/lib/avatar/traits";

vi.mock("server-only", () => ({}));
const chat = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sarvam/client", () => ({ chatJson: chat }));
afterEach(() => chat.mockReset());

describe("avatar choices", () => {
  it("keeps what we can draw and fills in the rest", () => {
    expect(toTraits({ eyes: "sleepy", hair_colour: "green", extra: "x" })).toEqual({ ...DEFAULT_TRAITS, eyes: "sleepy" });
  });
  it("copes with anything saved", () => {
    for (const bad of [null, undefined, "text", 5, [], { eyes: "constructor" }, { eyes: ["happy"] }]) expect(toTraits(bad)).toEqual(DEFAULT_TRAITS);
  });
  it("leaves parts the reader didn't mention alone", () => {
    const now = { ...DEFAULT_TRAITS, mouth: "grin" as const };
    expect(toTraits({ glasses: "round" }, now)).toEqual({ ...now, glasses: "round" });
  });
  it("drops what the model says was not mentioned", async () => {
    chat.mockResolvedValue({ ...Object.fromEntries(TRAIT_KEYS.map((t) => [t, "not said"])), hair_style: "curly" });
    expect(await suggestTraits("curly hair")).toEqual({ hair_style: "curly" });
  });
  it("accepts only listed values from the model", async () => {
    chat.mockResolvedValue({});
    await suggestTraits("curly hair");
    const schema = chat.mock.calls[0][2];
    const reply = { ...DEFAULT_TRAITS };
    expect(schema.safeParse(reply).success).toBe(true);
    expect(schema.safeParse({ ...reply, hair_colour: "green" }).success).toBe(false);
  });
});
