import type { Language } from "@/lib/languages";
/**
 * The passage an adult reads aloud before Readora copies their voice. It says they agree, and it ends with four words
 * chosen by the server each time, so a recording made earlier, or found somewhere, can't be used.
 */
export type SpokenIn = Language;
/** Someone agrees aloud to have their voice copied, so a language opens only once a fluent speaker has approved its words below. */
export const APPROVED: readonly SpokenIn[] = ["en", "ta"];
export const isSpoken = (value: unknown): value is SpokenIn => APPROVED.includes(value as SpokenIn);
export const asSpoken = (value: unknown): SpokenIn => (isSpoken(value) ? value : "en");

/** "Record in English", under each language's button. */
export const RECORD: Record<SpokenIn, string> = {
  en: "Record in English", ta: "தமிழில் பதிவு செய்யவும்", hi: "हिन्दी में रिकॉर्ड करें", te: "తెలుగులో రికార్డ్ చేయండి", kn: "ಕನ್ನಡದಲ್ಲಿ ರೆಕಾರ್ಡ್ ಮಾಡಿ",
};

const WORDS: Record<SpokenIn, string[]> = {
  en: ["mango", "river", "lamp", "window", "garden", "monkey", "silver", "basket", "thunder", "pocket", "candle", "elephant", "bridge", "pepper", "mountain", "button", "rabbit", "orange", "ladder", "feather", "kitchen", "market", "pencil", "blanket", "island", "carrot", "mirror", "village", "peacock", "summer", "banana", "hammer", "planet", "coconut", "library", "tiger", "umbrella", "doctor", "jasmine", "station"],
  ta: ["மாம்பழம்", "விளக்கு", "ஜன்னல்", "தோட்டம்", "குரங்கு", "வெள்ளி", "கூடை", "யானை", "பாலம்", "மிளகு", "முயல்", "ஏணி", "இறகு", "சந்தை", "பென்சில்", "போர்வை", "கண்ணாடி", "கிராமம்", "மயில்", "வாழைப்பழம்", "தேங்காய்", "நூலகம்", "புலி", "மல்லிகை", "கடல்", "மேகம்", "நட்சத்திரம்", "கதவு", "படகு", "சக்கரம்"],
  hi: ["आम", "नदी", "दीपक", "खिड़की", "बगीचा", "बंदर", "चाँदी", "टोकरी", "हाथी", "पुल", "मोमबत्ती", "खरगोश", "संतरा", "सीढ़ी", "पंख", "रसोई", "बाज़ार", "पेंसिल", "कंबल", "गाजर", "आईना", "गाँव", "मोर", "केला", "नारियल", "किताब", "छाता", "चमेली", "बादल", "सितारा"],
  te: ["మామిడి", "దీపం", "కిటికీ", "తోట", "కోతి", "వెండి", "బుట్ట", "ఏనుగు", "వంతెన", "మిరియాలు", "కుందేలు", "నిచ్చెన", "ఈక", "సంత", "పెన్సిల్", "దుప్పటి", "అద్దం", "గ్రామం", "నెమలి", "అరటిపండు", "కొబ్బరికాయ", "పుస్తకం", "పులి", "మల్లెపూవు", "సముద్రం", "మేఘం", "నక్షత్రం", "తలుపు", "పడవ", "చక్రం"],
  kn: ["ಮಾವು", "ದೀಪ", "ಕಿಟಕಿ", "ತೋಟ", "ಕೋತಿ", "ಬೆಳ್ಳಿ", "ಬುಟ್ಟಿ", "ಆನೆ", "ಸೇತುವೆ", "ಮೆಣಸು", "ಮೊಲ", "ಏಣಿ", "ಗರಿ", "ಸಂತೆ", "ಪೆನ್ಸಿಲ್", "ಕಂಬಳಿ", "ಕನ್ನಡಿ", "ಹಳ್ಳಿ", "ನವಿಲು", "ಬಾಳೆಹಣ್ಣು", "ತೆಂಗಿನಕಾಯಿ", "ಪುಸ್ತಕ", "ಹುಲಿ", "ಮಲ್ಲಿಗೆ", "ಸಮುದ್ರ", "ಮೋಡ", "ನಕ್ಷತ್ರ", "ಬಾಗಿಲು", "ದೋಣಿ", "ಚಕ್ರ"],
};

export function pickWords(language: SpokenIn, random: () => number = Math.random): string[] {
  const left = [...WORDS[language]];
  return Array.from({ length: 4 }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
}

export function passage(language: SpokenIn, words: string[]): string {
  const list = words.join(", ");
  switch (language) {
    case "ta": return `நான் வயது வந்தவர். இது என் சொந்தக் குரல். எனக்குப் பிரியமான ஒருவருக்குப் புத்தகங்களை வாசித்துக் காட்ட, Readora இந்தக் குரலை நகலெடுக்க நான் சம்மதிக்கிறேன். இன்றைய என் நான்கு சொற்கள்: ${list}.`;
    case "hi": return `मैं वयस्क हूँ, और यह मेरी अपनी आवाज़ है। मेरी सहमति है कि Readora इस आवाज़ की नकल करे, ताकि मेरे किसी अपने को किताबें पढ़कर सुनाई जा सकें। आज के मेरे चार शब्द हैं: ${list}।`;
    case "te": return `నా వయసు పద్దెనిమిది ఏళ్లు దాటింది. ఇది నా సొంత గొంతు. నాకు ఇష్టమైన ఒకరికి పుస్తకాలు చదివి వినిపించడానికి, Readora ఈ గొంతును కాపీ చేయడానికి నేను ఒప్పుకుంటున్నాను. ఈరోజు నా నాలుగు పదాలు: ${list}.`;
    case "kn": return `ನನ್ನ ವಯಸ್ಸು ಹದಿನೆಂಟು ದಾಟಿದೆ. ಇದು ನನ್ನ ಸ್ವಂತ ಧ್ವನಿ. ನನಗೆ ಪ್ರಿಯರಾದ ಒಬ್ಬರಿಗೆ ಪುಸ್ತಕಗಳನ್ನು ಓದಿ ಹೇಳಲು, Readora ಈ ಧ್ವನಿಯನ್ನು ನಕಲು ಮಾಡಲು ನಾನು ಒಪ್ಪುತ್ತೇನೆ. ಇಂದಿನ ನನ್ನ ನಾಲ್ಕು ಪದಗಳು: ${list}.`;
    default: return `I am an adult, and this is my own voice. I agree that Readora may copy it, to read books aloud to one person I care about. My four words today are ${words.slice(0, 3).join(", ")} and ${words[3]}.`;
  }
}

/** What must be heard for the consent to count. */
const AGREES: Record<SpokenIn, RegExp[]> = { en: [/\badult\b/, /\bvoice\b/, /\bagree\b/], ta: [/வயது/, /குரல/, /சம்மதி/], hi: [/वयस्क/, /आवाज/, /सहमति/], te: [/వయ/, /గొంతు/, /ఒప్పుకుం|ఒప్పుకొం/], kn: [/ವಯ/, /ಧ್ವನಿ/, /ಒಪ್ಪುತ್ತೇ|ಒಪ್ಪಿ/] };
const REFUSES: Record<SpokenIn, RegExp> = { en: /\b(?:not|never|don't|dont|disagree|won't)\b/, ta: /வில்லை|மாட்டேன்|முடியாது/,
  hi: /नहीं|असहमत|(?<![\p{L}\p{M}])(?:मत|ना)(?![\p{L}\p{M}])/u, te: /లేదు|లేను|కాదు|వద్దు|ఒప్పుకోను/, kn: /ಇಲ್ಲ|ಬೇಡ|ಅಲ್ಲ|ಒಪ್ಪಲಾರೆ/,
};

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
