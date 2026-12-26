// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const sent = vi.hoisted(() => ({ prompt: "" }));
vi.mock("@/lib/sarvam/client", () => ({
  chatJson: async (request: { messages: { content: string }[] }) => {
    sent.prompt = request.messages[1].content;
    return { genre: "mystery", topics: [" crime ", "crime", "", "a", "b", "c", "d", "e"], reading_level: "Easy", description: "x".repeat(2000) };
  },
}));
const { analyseBook } = await import("@/lib/bee/analyse");
const book = { title: "T", author: "" };
beforeEach(() => void (sent.prompt = ""));

it("reads only the first chapter when it is long enough", async () => {
  await analyseBook(book, ["One", "Two"], [["Start. ".repeat(300)], ["LATER"]]);
  expect(sent.prompt).not.toContain("LATER");
});
it("reads on past a title page", async () => {
  await analyseBook(book, ["Title", "One"], [["By A."], ["It began."]]);
  expect(sent.prompt).toContain("It began.");
});
it("fits the answer to what the database accepts", async () => {
  const details = await analyseBook(book, [], [["Text."]]);
  expect(details.topics).toEqual(["crime", "a", "b", "c", "d"]);
  expect(details.description).toHaveLength(1000);
});
