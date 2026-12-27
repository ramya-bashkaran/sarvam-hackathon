/**
 * Reads JSON that a model wrote. The usual slip is a quotation mark inside a sentence,
 * such as "text": "She said "go" and left". Those get escaped, and the shape is still checked afterwards.
 */
export function readJson(raw: string): unknown {
  const text = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(repair(text));
  }
}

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
