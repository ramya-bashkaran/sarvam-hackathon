// Makes 12 short clips, so you can hear how the podcast and the read-aloud voices sound with different settings.
//
//   node scripts/voice-samples.mjs
//
// It needs Node 22.18 or newer, and SARVAM_API_KEY in .env.local. It costs about Rs 6 of Sarvam credit.
// Then open voice-samples/index.html. To change how a voice sounds, edit lib/sarvam/expression.ts.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { READING, readingExpression, TONES } from "../lib/sarvam/expression.ts";

try {
  process.loadEnvFile(".env.local");
} catch {
  // The key may already be set.
}
const key = process.env.SARVAM_API_KEY;
if (!key) throw new Error("Add SARVAM_API_KEY to .env.local first.");

// The same voices as lib/sarvam/speech.ts.
const EN = { bee: "simran_en_conversation", friend: "dev_en_conversational", story: "chandrika_en_stories" };
const TA = { bee: "meenakshi_ta_narration", friend: "gokul_ta_narration", story: "vijay_ta_narration" };

const line = {
  en: "Wait, he built a wall, and then the spring stopped coming? The birds left, the flowers went back to sleep, and he still didn't see why. That is the part I can't stop thinking about.",
  ta: "என்ன, அவரே ஒரு சுவர் கட்டினாரா? அதற்குப் பிறகு வசந்தமே வரவில்லையா? பறவைகள் போய்விட்டன, பூக்களும் தூங்கிவிட்டன. ஆனாலும் ஏன் என்று அவருக்குப் புரியவில்லை.",
};
const story = {
  en: "The snow covered up the grass with her great white cloak, and the frost painted all the trees silver. Then they invited the North Wind to stay with them, and he came.",
  ta: "பனி தன் வெள்ளைப் போர்வையால் புல்லை மூடியது. மரங்கள் எல்லாம் வெள்ளி போல மின்னின. பிறகு வடக்குக் காற்றையும் தங்க அழைத்தார்கள். அதுவும் வந்தது.",
};

const clips = [["en", EN], ["ta", TA]].flatMap(([language, voice]) => [
  { name: "podcast-before", about: "Podcast as it was", speaker: voice.friend, text: line[language] },
  { name: "podcast-excited", about: "Podcast, excited", speaker: voice.friend, text: line[language], ...TONES.excited },
  { name: "podcast-hushed", about: "Podcast, hushed (BookieBee)", speaker: voice.bee, text: line[language], ...TONES.hushed },
  { name: "story-before", about: "Read aloud as it was", speaker: voice.story, text: story[language] },
  { name: "story", about: "Read aloud, story", speaker: voice.story, text: story[language], ...READING.story },
  { name: "story-sad", about: "Read aloud, sad scene", speaker: voice.story, text: story[language], ...readingExpression("fantasy", "sad") },
].map((clip) => ({ ...clip, language })));

const OUT = "voice-samples";
mkdirSync(OUT, { recursive: true });
let made = "";
for (const { language, name, about, ...voice } of clips) {
  const response = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": key },
    body: JSON.stringify({ language_code: `${language}-IN`, model: "bulbul:v4-flash", output_audio_codec: "mp3", enable_preprocessing: true, ...voice }),
  });
  if (!response.ok) throw new Error(`Sarvam answered ${response.status} for ${name}: ${(await response.text()).slice(0, 300)}`);
  const file = `${language}-${name}.mp3`;
  writeFileSync(join(OUT, file), Buffer.from((await response.json()).audios[0], "base64"));
  made += `<h2>${language === "ta" ? "Tamil" : "English"}: ${about}</h2><p>Pace ${voice.pace ?? "not set"}, temperature ${voice.temperature ?? "not set"}</p><audio controls src="${file}"></audio>\n`;
  console.log(`Made ${file}`);
}
writeFileSync(join(OUT, "index.html"), `<!doctype html><meta charset="utf-8"><title>Readora voice samples</title><body style="font-family:sans-serif;max-width:40rem;margin:2rem auto">\n${made}`);
console.log(`Open ${OUT}/index.html`);
