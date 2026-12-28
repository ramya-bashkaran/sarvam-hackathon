/**
 * The passage an adult reads aloud before Readora copies their voice. It says they agree, and it ends with four words
 * chosen by the server each time, so a recording made earlier, or found somewhere, can't be used.
 */
export type SpokenIn = "en" | "ta";

const WORDS: Record<SpokenIn, string[]> = {
  en: ["mango", "river", "lamp", "window", "garden", "monkey", "silver", "basket", "thunder", "pocket", "candle", "elephant", "bridge", "pepper", "mountain", "button", "rabbit", "orange", "ladder", "feather", "kitchen", "market", "pencil", "blanket", "island", "carrot", "mirror", "village", "peacock", "summer", "banana", "hammer", "planet", "coconut", "library", "tiger", "umbrella", "doctor", "jasmine", "station"],
  ta: ["மாம்பழம்", "விளக்கு", "ஜன்னல்", "தோட்டம்", "குரங்கு", "வெள்ளி", "கூடை", "யானை", "பாலம்", "மிளகு", "முயல்", "ஏணி", "இறகு", "சந்தை", "பென்சில்", "போர்வை", "கண்ணாடி", "கிராமம்", "மயில்", "வாழைப்பழம்", "தேங்காய்", "நூலகம்", "புலி", "மல்லிகை", "கடல்", "மேகம்", "நட்சத்திரம்", "கதவு", "படகு", "சக்கரம்"],
};

export function pickWords(language: SpokenIn, random: () => number = Math.random): string[] {
  const left = [...WORDS[language]];
  return Array.from({ length: 4 }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
}

export function passage(language: SpokenIn, words: string[]): string {
  return language === "ta"
    ? `நான் வயது வந்தவர். இது என் சொந்தக் குரல். எனக்குப் பிரியமான ஒருவருக்குப் புத்தகங்களை வாசித்துக் காட்ட, Readora இந்தக் குரலை நகலெடுக்க நான் சம்மதிக்கிறேன். இன்றைய என் நான்கு சொற்கள்: ${words.join(", ")}.`
    : `I am an adult, and this is my own voice. I agree that Readora may copy it, to read books aloud to one person I care about. My four words today are ${words.slice(0, 3).join(", ")} and ${words[3]}.`;
}

/** What must be heard for the consent to count. */
const AGREES: Record<SpokenIn, RegExp[]> = { en: [/\badult\b/, /\bvoice\b/, /\bagree\b/], ta: [/வயது/, /குரல/, /சம்மதி/] };
const REFUSES: Record<SpokenIn, RegExp> = { en: /\b(?:not|never|don't|dont|disagree|won't)\b/, ta: /வில்லை|மாட்டேன்|முடியாது/ };

/** How many letters differ between two words. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export type Heard = "yes" | "no_consent" | "wrong_words";

/** Checks what was said against the passage. One of the four words may be misheard, because speech to text isn't perfect. */
export function heardConsent(transcript: string, language: SpokenIn, words: string[]): Heard {
  const said = transcript.normalize("NFC").toLowerCase().replaceAll("’", "'");
  if (REFUSES[language].test(said) || !AGREES[language].every((part) => part.test(said))) return "no_consent";
  const tokens = said.match(/[\p{L}\p{M}']+/gu) ?? [];
  let from = 0;
  let found = 0;
  for (const word of words) {
    const allowed = word.length > 5 ? 2 : 1;
    const at = tokens.findIndex((token, i) => i >= from && distance(token, word) <= allowed);
    if (at < 0) continue;
    found++;
    from = at + 1;
  }
  return found >= 3 ? "yes" : "wrong_words";
}
