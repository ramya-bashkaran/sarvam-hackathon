import { describe, expect, it } from "vitest";
import { checkSituation, mix, pickOthers } from "@/lib/recall/check";
import { comesBack, today, type RecallCard } from "@/lib/recall/types";

const card = (id: string, name: string, language: "en" | "ta" = "en"): RecallCard => ({ id, name, idea: "", use_when: "", fails_when: "", my_example: "", language });
const right = card("1", "Ask why again");
const situation = "Your team fills in a long form every Friday. A new colleague wants to know what happens to it, and nobody can say.";

describe("choices", () => {
  it("prefers the same language, and never repeats a name", () => {
    const cards = [right, card("2", "கேள்வி கேள்", "ta"), card("3", "Quiet habits"), card("4", "quiet habits!"), card("5", "Ask why again."), card("6", "Slow down")];
    expect(pickOthers(right, cards, () => 0.5).map((c) => c.id)).toEqual(["3", "6", "2"]);
    expect(pickOthers(right, [right])).toEqual([]);
  });
  it("puts the right card at the place it says", () => {
    for (const r of [0, 0.3, 0.6, 0.99]) {
      const { options, answer } = mix("right", ["a", "b", "c"], () => r);
      expect(options).toHaveLength(4);
      expect(options[answer]).toBe("right");
    }
  });
});

describe("a situation", () => {
  const others = [card("3", "Quiet habits"), card("6", "Slow down")];
  it("fills missing choices with new names only", () => {
    expect(checkSituation({ situation, why: "**Nobody** asks [1].", other_names: ["Slow down", "ask WHY again", "Start small", "Finish first"] }, right, others)).toEqual({ situation, why: "Nobody asks.", made: ["Start small"] });
  });
  it("is refused when it names the card, is too short, or leaves too few choices", () => {
    expect(checkSituation({ situation: situation + " You could ask why, again.", why: "", other_names: ["Start small"] }, right, others)).toBeNull();
    expect(checkSituation({ situation: "A form.", why: "", other_names: ["Start small"] }, right, others)).toBeNull();
    expect(checkSituation({ situation, why: "", other_names: ["quiet habits"] }, right, others)).toBeNull();
  });
});

describe("recall days", () => {
  it("follow the calendar in India", () => {
    expect(today(new Date("2026-12-27T18:29:00Z"))).toBe("2026-12-27");
    expect(today(new Date("2026-12-27T18:31:00Z"))).toBe("2026-12-28");
  });
  it("read naturally", () => {
    expect(comesBack("2026-12-28", "2026-12-27")).toBe("tomorrow");
    expect(comesBack("2027-01-03", "2026-12-27")).toBe("in 7 days");
    expect(comesBack(null, "2026-12-27")).toBeNull();
  });
});
