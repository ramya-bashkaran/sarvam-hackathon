import { expect, it } from "vitest";
import { pageList } from "@/lib/books/pages";

it.each([
  [[4], "Page 4"], [[4, 9], "Pages 4 and 9"], [[1, 2, 3, 8, 12], "Pages 1–3, 8 and 12"], [[1, 3, 5, 7, 9, 11, 13], "7 pages"],
])("names pages %j", (pages, words) => expect(pageList(pages)).toBe(words));
