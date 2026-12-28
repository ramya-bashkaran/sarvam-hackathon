// Teaches Sarvam how to say the names in lib/sarvam/names.json, and makes clips so you can hear the difference.
//
//   node scripts/say-names.mjs
//
// It needs Node 22.18 or newer, and SARVAM_API_KEY in .env.local. It costs about Rs 2 of Sarvam credit.
// Then open say-names/index.html. Delete a name from the list if Sarvam already said it well, and run this again.
// The first time, it prints an ID. Save it as SARVAM_DICTIONARY_ID in .env.local and in Vercel, then redeploy.
// It also writes say-names/agent.json, the same list for the voice agent. docs/voice-agent.md says where to upload it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

try {
  process.loadEnvFile(".env.local");
} catch {
  // The key may already be set.
}
const key = process.env.SARVAM_API_KEY;
if (!key) throw new Error("Add SARVAM_API_KEY to .env.local first.");
const headers = { "api-subscription-key": key };
const base = process.env.SARVAM_API_URL || "https://api.sarvam.ai";

async function sarvam(path, options) {
  const response = await fetch(`${base}/text-to-speech${path}`, options);
  if (!response.ok) throw new Error(`Sarvam answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

const file = readFileSync(new URL("../lib/sarvam/names.json", import.meta.url), "utf8");
const { pronunciations } = JSON.parse(file);

const old = process.env.SARVAM_DICTIONARY_ID;
const form = new FormData();
// Sarvam refuses the file unless its type is named.
form.append("file", new Blob([file], { type: "application/json" }), "names.json");
const { dictionary_id: id } = await sarvam(`/pronunciation-dictionary${old ? `?dict_id=${encodeURIComponent(old)}` : ""}`, { method: old ? "PUT" : "POST", headers, body: form });

const OUT = "say-names";
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "agent.json"), JSON.stringify({ pronunciations: { English: pronunciations["en-IN"], Tamil: pronunciations["ta-IN"] } }, null, 2));

// The voices in lib/sarvam/speech.ts that say these names most.
const VOICE = { "en-IN": "chandrika_en_stories", "ta-IN": "vijay_ta_narration" };
let made = "";
for (const [language, names] of Object.entries(pronunciations)) {
  const text = `${Object.keys(names).join(". ")}.`;
  for (const [name, dictionary] of [["before", {}], ["after", { dict_id: id }]]) {
    const { audios } = await sarvam("", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ text, language_code: language, model: "bulbul:v4-flash", speaker: VOICE[language], output_audio_codec: "mp3", enable_preprocessing: true, pace: 0.9, ...dictionary }),
    });
    writeFileSync(join(OUT, `${language}-${name}.mp3`), Buffer.from(audios[0], "base64"));
    made += `<h2>${language === "ta-IN" ? "Tamil" : "English"}, ${name}</h2><p>${text}</p><audio controls src="${language}-${name}.mp3"></audio>\n`;
  }
}
writeFileSync(join(OUT, "index.html"), `<!doctype html><meta charset="utf-8"><title>Names in Readora</title><body style="font-family:sans-serif;max-width:40rem;margin:2rem auto">\n${made}`);
console.log(`Open ${OUT}/index.html`);
console.log(old ? "The list on Sarvam is updated. No setting to change." : `Add this to .env.local and to Vercel, then redeploy:\nSARVAM_DICTIONARY_ID=${id}`);
