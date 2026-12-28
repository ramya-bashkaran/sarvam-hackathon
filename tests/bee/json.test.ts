import { describe, expect, it } from "vitest";
import { around, faultIn, readJson, salvage, type Shape } from "@/lib/sarvam/json";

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

describe("Saving JSON that can't be repaired", () => {
  const shape: Shape = { type: "object", properties: { question: { type: "string" }, summary: { type: "string" }, ideas: { type: "array", items: { type: "object", properties: { idea: { type: "string" }, passage: { type: "number" } } } } } };
  const whole = { question: "ஏன் சுவர்?", summary: "A wall, and winter.", ideas: [{ idea: "Share.", passage: 8 }, { idea: "Be kind.", passage: 14 }] };
  it.each([
    ["missing commas", '{"question": "ஏன் சுவர்?"\n "summary": "A wall, and winter."\n "ideas": [{"idea": "Share." "passage": 8} {"idea": "Be kind.", "passage": 14}]}'],
    ["a curly closing mark", '{"question": "ஏன் சுவர்?”, "summary": "A wall, and winter.", "ideas": [{"idea": "Share.”, "passage": 8}, {"idea": "Be kind.", "passage": 14}]}'],
    ["a range in place of a number", '{"question": "ஏன் சுவர்?", "summary": "A wall, and winter.", "ideas": [{"idea": "Share.", "passage": 8-10}, {"idea": "Be kind.", "passage": 14, 15}]}'],
    ["a list closed too early", '{"question": "ஏன் சுவர்?"], "summary": "A wall, and winter.", "ideas": [{"idea": "Share.", "passage": 8}, {"idea": "Be kind.", "passage": 14}]'],
  ])("reads past %s", (_, text) => {
    expect(faultIn(text)).not.toBeNull();
    expect(salvage(text, shape)).toEqual(whole);
  });
  it("knows good JSON, and never shows the words of bad JSON", () => {
    expect(faultIn(JSON.stringify(whole))).toBeNull();
    expect(faultIn("```json\n{\"a\": 1}\n```")).toBeNull();
    expect(faultIn('{"question": "secret" "summary": "அவன்"}')).not.toMatch(/secret|அவன்/);
  });
  it("leaves out what isn't there", () => expect(salvage("Sorry, I can't do that.", shape)).toEqual({}));
  it("shows a fault without the words", () => expect(around('{"a": "அவன் secret" 5}', "at position 12")).toBe('{"x": "x x" 5}'));
});
