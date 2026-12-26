import { describe, expect, it } from "vitest";
import { hear, type TalkLine } from "@/lib/talk/types";

const greeting: TalkLine[] = [{ position: 0, role: "bee", content: "Hi, I'm BookieBee! Why did the hare lose?" }];
const play = (...heard: [TalkLine["role"], string][]) => heard.reduce((lines, [role, text]) => hear(lines, role, text).lines, greeting);

describe("hear", () => {
  it("does not repeat the greeting when BookieBee says it", () => {
    expect(hear(greeting, "bee", "Hi, I'm BookieBee! Why did the hare lose?").changed).toBeNull();
    expect(play(["bee", "Hi, I'm BookieBee!"], ["bee", "Why did the hare lose?"])).toEqual(greeting);
  });
  it("gives each speaker their own turn", () => {
    const lines = play(["reader", "He slept."], ["bee", "Why?"], ["reader", "Pride."]);
    expect(lines.map((l) => [l.position, l.role])).toEqual([[0, "bee"], [1, "reader"], [2, "bee"], [3, "reader"]]);
  });
  it("joins pieces from the same speaker, and replaces a piece that grows", () => {
    expect(play(["reader", "He was"], ["reader", "too proud."]).at(-1)?.content).toBe("He was too proud.");
    expect(play(["reader", "He was"], ["reader", "He was too proud."]).at(-1)?.content).toBe("He was too proud.");
  });
  it("keeps Tamil words whole", () => {
    expect(play(["reader", "அவன் தூங்கினான்"], ["reader", "அதனால் தோற்றான்"]).at(-1)?.content).toBe("அவன் தூங்கினான் அதனால் தோற்றான்");
  });
  it("ignores silence and stays within what the database accepts", () => {
    expect(hear(greeting, "reader", "   ").changed).toBeNull();
    expect(hear(greeting, "reader", "x".repeat(9000)).changed?.content).toHaveLength(4000);
    expect(hear([{ position: 199, role: "bee", content: "a" }], "reader", "b").changed).toBeNull();
  });
});
