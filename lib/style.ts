import { ABOUT, type Language } from "./languages";
import { tamilStyle } from "./tamil";

/** How each language should sound. For Tamil, see tamil.ts. */
const STYLE: Record<Language, string> = {
  en: "",
  ta: tamilStyle,
  hi: " Use the simple words friends use, not bookish Hindi, and keep the English words people really say, such as फ़ोन and ऑफ़िस, in Devanagari. Say आप to the reader, and never guess whether they are a man or a woman. BookieBee speaks as a woman would (मैं सोचती हूँ).",
  te: " Use the simple words friends use, not bookish Telugu, and keep the English words people really say, such as ఫోన్ and ఆఫీస్, in Telugu script. Say మీరు to the reader.",
  kn: " Use the simple words friends use, not bookish Kannada, and keep the English words people really say, such as ಫೋನ್ and ಆಫೀಸ್, in Kannada script. Say ನೀವು to the reader.",
};

/** The end of an instruction such as "Write in …": "natural, everyday Tamil, in Tamil script." */
export const everyday = (language: Language, kind = "everyday") => `natural, ${kind} ${ABOUT[language].name}, in ${ABOUT[language].script} script.${STYLE[language]}`;
