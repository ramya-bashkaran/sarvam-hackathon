/**
 * Reads JSON that a model wrote. The usual slip is a quotation mark inside a sentence,
 * such as "text": "She said "go" and left". Those get escaped, and the shape is still checked afterwards.
 */
export function readJson(raw: string): unknown {
  const text = unfence(raw);
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(repair(text));
  }
}

const unfence = (raw: string) => raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");

/** Whether a quotation mark here can end the string, judged by what follows it. */
function closes(text: string, at: number, isKey: boolean, inObject: boolean): boolean {
  const rest = text.slice(at + 1).trimStart();
  if (isKey) return rest.startsWith(":");
  if (rest === "" || /^[}\]]/.test(rest)) return true;
  // In an object, a comma ends the string only when another name comes next. The comma in "calm", "proud" is part of the sentence.
  if (inObject) return /^,\s*("[^"]*"\s*:|\})/.test(rest);
  return /^,\s*(["{[\d\-\]]|true\b|false\b|null\b)/.test(rest);
}

function repair(text: string): string {
  let out = "";
  let inside = false;
  let isKey = false;
  const open: string[] = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (!inside) {
      if (c === "{" || c === "[") open.push(c);
      if (c === "}" || c === "]") {
        open.pop();
        out = out.replace(/,\s*$/, "");
      }
      if (c === '"') {
        inside = true;
        isKey = open.at(-1) === "{" && /[{,]\s*$/.test(out);
      }
      out += c;
    } else if (c === "\\") {
      const next = text[++i] ?? "";
      out += /["\\/bfnrtu]/.test(next) ? c + next : next;
    } else if (c === '"') {
      if (closes(text, i, isKey, open.at(-1) === "{")) inside = false;
      else out += "\\";
      out += c;
    } else {
      out += c === "\n" ? "\\n" : c === "\t" ? "\\t" : c < " " ? "" : c;
    }
  }
  return out;
}

/** Junk after a number that never ended, such as 14.00000 and so on, or a long run of spaces. */
const RUNAWAY = /(:\s*-?\d{1,3})[\d.\s]*$/;

/**
 * What can be kept of an answer that ran out of room, fullest first. A model can get stuck writing one endless number,
 * with everything before it whole. If the last item can't be closed, it is left out and the finished ones stay.
 */
export function finished(raw: string): string[] {
  const text = repair(unfence(raw));
  const open: string[] = [];
  const close = (upTo: string, levels: string[]) => upTo + levels.map((c) => (c === "{" ? "}" : "]")).reverse().join("");
  let inside = false;
  let whole: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inside) {
      if (c === "\\") i++;
      else if (c === '"') inside = false;
    } else if (c === '"') inside = true;
    else if (c === "{" || c === "[") open.push(c);
    else if (c === "}" || c === "]") {
      open.pop();
      if (c === "}" && open.at(-1) === "[") whole = close(text.slice(0, i + 1), open);
    }
  }
  const ended = !inside && RUNAWAY.test(text) ? close(text.replace(RUNAWAY, "$1"), open) : null;
  return [ended, whole].filter((kept) => kept !== null);
}

/** The parts of JSON Schema that our answers use. */
export interface Shape {
  type?: string | string[];
  properties?: Record<string, Shape>;
  items?: Shape;
}

/**
 * The same shape, asking for every number as text. Where a model wants to list several numbers and only one is allowed,
 * it writes digits without end until its room runs out, because a comma isn't allowed there. Text can hold the list, and end.
 */
export function numbersAsText<T>(shape: T): T {
  if (Array.isArray(shape)) return shape.map(numbersAsText) as T;
  if (!shape || typeof shape !== "object") return shape;
  const { type } = shape as Shape;
  if (type === "number" || type === "integer") return { type: "string" } as T;
  return Object.fromEntries(Object.entries(shape).map(([key, value]) => [key, numbersAsText(value)])) as T;
}

/** Turns those texts back into numbers: the first one named, or 0 when there is none. */
export function withNumbers(value: unknown, shape: Shape): unknown {
  if (Array.isArray(value)) return shape.items ? value.map((item) => withNumbers(item, shape.items!)) : value;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape.properties?.[key] ? withNumbers(inner, shape.properties[key]) : inner]));
  }
  if (typeof value === "string" && (shape.type === "number" || shape.type === "integer")) return Number(/-?\d+(\.\d+)?/.exec(value)?.[0] ?? 0);
  return value;
}

/**
 * The last resort for JSON too broken to repair: finds each field by its name and takes what stands between two names.
 * It survives missing commas, curly quotation marks and "8-10" in place of a number. The caller checks the result like any other.
 */
export function salvage(text: string, shape: Shape): unknown {
  if (shape.properties) {
    const found: { name: string; from: number; to: number }[] = [];
    let at = 0;
    for (const name of Object.keys(shape.properties)) {
      const key = nameOf(name, "g");
      key.lastIndex = at;
      const match = key.exec(text);
      if (!match) continue;
      found.push({ name, from: match.index, to: key.lastIndex });
      at = key.lastIndex;
    }
    return Object.fromEntries(found.map(({ name, to }, i) => [name, salvage(text.slice(to, found[i + 1]?.from), shape.properties![name])]));
  }
  if (shape.type === "array") {
    const first = Object.keys(shape.items?.properties ?? {})[0];
    if (!first) return readJson(text.slice(text.indexOf("["), text.lastIndexOf("]") + 1));
    const starts = [...text.matchAll(nameOf(first, "g"))].map((m) => m.index);
    return starts.map((start, i) => salvage(text.slice(start, starts[i + 1]), shape.items!));
  }
  if (shape.type === "number" || shape.type === "integer") return Number(/-?\d+(\.\d+)?/.exec(text)?.[0] ?? NaN);
  if (shape.type === "boolean") return /^\W*true/.test(text);
  return text.replace(/^\s*["“]?/, "").replace(/\s*["”]?[\s,{}[\]]*$/, "").replace(/\\n/g, "\n").replace(/\\(["\\/])/g, "$1");
}

const nameOf = (name: string, flags: string) => new RegExp(`["“”]${name}["“”]\\s*:`, flags);

/** What is wrong with JSON that a model wrote, or null when it was good JSON from the start. */
export function faultIn(raw: string): string | null {
  const text = unfence(raw);
  try {
    JSON.parse(text);
    return null;
  } catch {
    const mended = repair(text);
    try {
      JSON.parse(mended);
      return "It could be read, but a field ran into the next one.";
    } catch (error) {
      const { message } = error as Error;
      return `${/position \d+/.exec(message)?.[0] ?? "cut short"}: ${around(mended, message)}`;
    }
  }
}

/** What stands around a fault, with every letter hidden, so a log can show the slip without showing anyone's book. */
export function around(text: string, message: string): string {
  const at = Number(/position (\d+)/.exec(message)?.[1] ?? 0);
  return text.slice(Math.max(0, at - 60), at + 40).replace(/[\p{L}\p{M}]+/gu, "x").replace(/\n/g, "\\n");
}
