// Writes six answers in Tamil, each the way BookieBee writes now and in a more everyday way, so a fluent speaker can choose.
//
//   node scripts/tamil-samples.mjs
//
// It needs Node 22.18 or newer, and SARVAM_API_KEY in .env.local. It costs less than Rs 2 of Sarvam credit.
// Then open tamil-samples.html. To use the new way everywhere, set EVERYDAY to true in lib/tamil.ts.
import { readFileSync, writeFileSync } from "node:fs";
import { NATURAL } from "../lib/tamil.ts";

try {
  process.loadEnvFile(".env.local");
} catch {
  // The key may already be set.
}
const key = process.env.SARVAM_API_KEY;
if (!key) throw new Error("Add SARVAM_API_KEY to .env.local first.");

const NOW = "Write in natural, everyday Tamil, in Tamil script.";
const book = (file, chapter) => {
  const { title, paragraphs } = JSON.parse(readFileSync(new URL(`../supabase/ready-books/${file}.json`, import.meta.url))).chapters[chapter];
  return `${title}\n${paragraphs.join("\n").slice(0, 9000)}`;
};
const giant = book("the-happy-prince", 3);
const kural = book("thirukkural", 2);
const tasks = [
  ["Answer a question", giant, "Why did spring never come to the Giant's garden? Answer in at most 80 words."],
  ["Explain a passage", kural, "Explain the first couplet and why it matters, in at most 80 words."],
  ["Chapter summary", giant, 'Summarise the chapter in 4 short points, each starting with "- ".'],
  ["Opening question for a talk", giant, "Ask one warm, open question to start a conversation about this chapter. At most 25 words."],
  ["Idea on a card", kural, "Write one idea from this chapter in one or two sentences, as something the reader can use in daily life."],
  ["Podcast lines", giant, "Write four short lines of a chat between two friends about this chapter."],
];

const escape = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
async function write(style, chapter, task) {
  const response = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": key },
    body: JSON.stringify({
      model: "sarvam-105b", reasoning_effort: "none", temperature: 0.4, max_tokens: 900,
      messages: [{ role: "system", content: `You are BookieBee, a warm bee who helps people understand books. ${style} Use only the chapter. Write plain text.` }, { role: "user", content: `<chapter>\n${chapter}\n</chapter>\n${task}` }],
    }),
  });
  if (!response.ok) throw new Error(`Sarvam answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return (await response.json()).choices[0].message.content ?? "";
}

let made = "";
for (const [name, chapter, task] of tasks) {
  const [now, everyday] = await Promise.all([write(NOW, chapter, task), write(`${NOW} ${NATURAL}`, chapter, task)]);
  made += `<h2>${name}</h2><div class="two"><div><h3>A</h3><p lang="ta">${escape(now)}</p></div><div><h3>B</h3><p lang="ta">${escape(everyday)}</p></div></div>\n`;
  console.log(`Wrote: ${name}`);
}
writeFileSync("tamil-samples.html", `<!doctype html><meta charset="utf-8"><title>Tamil samples</title><style>body{font-family:sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem}.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(18rem,1fr));gap:2rem}p{white-space:pre-wrap;line-height:1.7}</style><h1>Which sounds more like real Tamil, A or B?</h1>\n${made}`);
console.log("Open tamil-samples.html");
