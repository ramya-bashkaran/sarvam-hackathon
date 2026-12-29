/**
 * The languages Readora speaks, in one place. To add one, add it here first. The type checker then points to every place that still needs its words.
 * Keep this file free of server code, because the browser uses it too.
 */
export const LANGUAGES = ["en", "ta", "hi", "te", "kn"] as const;
export type Language = (typeof LANGUAGES)[number];
export type IndianLanguage = Exclude<Language, "en">;

interface About {
  name: string;
  /** Its name in its own letters, for the pickers. */
  own: string;
  script: string;
}
export const ABOUT: Record<Language, About> = {
  en: { name: "English", own: "English", script: "English" },
  ta: { name: "Tamil", own: "தமிழ்", script: "Tamil" },
  hi: { name: "Hindi", own: "हिन्दी", script: "Devanagari" },
  te: { name: "Telugu", own: "తెలుగు", script: "Telugu" },
  kn: { name: "Kannada", own: "ಕನ್ನಡ", script: "Kannada" },
};

/** The languages our voice agent at Sarvam speaks on a live call. Keep in step with docs/voice-agent.md. */
export const ON_CALLS: readonly Language[] = LANGUAGES;

export const isLanguage = (value: unknown): value is Language => LANGUAGES.includes(value as Language);
/** A saved or posted value as a language. English when it isn't one. */
export const asLanguage = (value: unknown): Language => (isLanguage(value) ? value : "en");

const SCRIPTS: Record<IndianLanguage, RegExp> = {
  ta: /\p{Script=Tamil}/gu, hi: /\p{Script=Devanagari}/gu, te: /\p{Script=Telugu}/gu, kn: /\p{Script=Kannada}/gu,
};
const INDIAN = /[\p{Script=Tamil}\p{Script=Devanagari}\p{Script=Telugu}\p{Script=Kannada}]/u;

/** Whether text holds any letters of the Indian languages here. They use more tokens for each character than English does. */
export const isIndian = (text: string) => INDIAN.test(text);
export const countIn = (text: string, language: IndianLanguage) => text.match(SCRIPTS[language])?.length ?? 0;

/** The language whose letters a text has most of. English when it has none of the others. */
export function lettersOf(text: string): Language {
  if (!isIndian(text)) return "en";
  return (Object.keys(SCRIPTS) as IndianLanguage[]).reduce((most, next) => (countIn(text, next) > countIn(text, most) ? next : most));
}

/** The language a text is mostly written in. An English lesson may quote a Tamil word, and a Tamil one may use English terms. */
export function mostlyIn(text: string): Language {
  const letters = lettersOf(text);
  return letters !== "en" && countIn(text, letters) < (text.match(/[a-z]/gi)?.length ?? 0) ? "en" : letters;
}

/** What a chapter is called when a book only numbers them. */
export const CHAPTER_WORD: Record<Language, string> = { en: "Chapter", ta: "அத்தியாயம்", hi: "अध्याय", te: "అధ్యాయం", kn: "ಅಧ್ಯಾಯ" };
/** Common letters, mixed in with a word's own in the games. */
export const EXTRA_LETTERS: Record<Language, string> = { en: "aeinorstl", ta: "கதபமரலனயவ", hi: "कतपमरलनसह", te: "కతపమరలనసవ", kn: "ಕತಪಮರಲನಸವ" };
