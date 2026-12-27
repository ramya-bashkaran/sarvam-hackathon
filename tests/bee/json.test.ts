import { describe, expect, it } from "vitest";
import { readJson } from "@/lib/sarvam/json";

describe("Reading a model's JSON", () => {
  it("leaves good JSON alone", () => {
    const value = { a: 'She said "go", then left', b: ["x", 1, true, null], c: "line\nbreak" };
    expect(readJson(JSON.stringify(value))).toEqual(value);
    expect(readJson("```json\n{\"a\": 1}\n```")).toEqual({ a: 1 });
  });
  it.each([
    ['{"idea": "He calls it "the soul of the world" and waits.", "passage": 4}', { idea: 'He calls it "the soul of the world" and waits.', passage: 4 }],
    ['{"idea": "He calls it "home", and waits.", "passage": 4}', { idea: 'He calls it "home", and waits.', passage: 4 }],
    ['{"ideas": ["A "small" step", "Another "big" one"]}', { ideas: ['A "small" step', 'Another "big" one'] }],
    ['{"a": "அவன் "போ" என்றான்", "b": "two\nlines"}', { a: 'அவன் "போ" என்றான்', b: "two\nlines" }],
    ['{"a": "it\\\'s fine", "b": [1, 2,],}', { a: "it's fine", b: [1, 2] }],
    ['{"idea": "It ends with a "quote"", "passage": 2}', { idea: 'It ends with a "quote"', passage: 2 }],
    ['{"summary": "The giant is called "selfish", "proud" and "alone", until spring.", "passage": 4}', { summary: 'The giant is called "selfish", "proud" and "alone", until spring.', passage: 4 }],
    ['{"ideas": [{"idea": "He said "go", "now", or "never"", "passage": 2}, {"idea": "Rest", "passage": 3}]}', { ideas: [{ idea: 'He said "go", "now", or "never"', passage: 2 }, { idea: "Rest", passage: 3 }] }],
    ['{"a": "one", "b": ["x "y", 2, "z"], "c": null}', { a: "one", b: ['x "y', 2, "z"], c: null }],
  ])("repairs %s", (text, value) => expect(readJson(text)).toEqual(value));
  it("still refuses what isn't JSON", () => {
    expect(() => readJson("Sorry, I can't do that.")).toThrow();
    expect(() => readJson('{"a": "cut off in the mid')).toThrow();
  });
});
