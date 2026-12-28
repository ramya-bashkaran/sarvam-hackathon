import { answerParts, type Source } from "@/lib/bee/types";
import { detectLanguage } from "@/lib/books/text";

export type ReplyLanguage = "en" | "ta";

/** WhatsApp messages sent through Twilio can hold 1,600 characters. */
export const MAX_MESSAGE = 1600;

/** "whatsapp:+919800000001" becomes "+919800000001". Anything that isn't a phone number gives null. */
export function phoneFrom(sender: string | null | undefined): string | null {
  const phone = (sender ?? "").trim().replace(/^whatsapp:/i, "");
  return /^\+[1-9][0-9]{6,14}$/.test(phone) ? phone : null;
}

export type Command =
  | { kind: "link"; code: string }
  | { kind: "books" }
  | { kind: "help" }
  | { kind: "answer" }
  | { kind: "pick"; number: number }
  | { kind: "question"; text: string };

/** Reads what the reader sent. A bare number answers the list that "book" shows. */
export function parseCommand(body: string): Command {
  const text = body.trim();
  // A code, or one word that may be a mistyped one. "Link the two chapters for me" is a question.
  const link = text.match(/^link(?:\s+((?:[0-9a-f]\s*){8}|\S{1,12}))?$/i);
  if (link) return { kind: "link", code: (link[1] ?? "").replace(/\s+/g, "") };
  if (/^(books?|புத்தகம்|புத்தகங்கள்)$/i.test(text)) return { kind: "books" };
  if (/^(help|hi|hello|hey|start|உதவி|வணக்கம்)[!. ]*$/i.test(text)) return { kind: "help" };
  if (/^(answer|பதில்)[!. ]*$/i.test(text)) return { kind: "answer" };
  if (/^\d{1,2}$/.test(text)) return { kind: "pick", number: Number(text) };
  return { kind: "question", text };
}

/** Tamil when the text is mostly Tamil, and English when it can't be told. */
export function replyLanguage(text: string): ReplyLanguage {
  return detectLanguage(text) === "ta" ? "ta" : "en";
}

/** Cuts a message to fit, at a sentence or word end where it can. */
export function cutForWhatsApp(text: string, max = MAX_MESSAGE): string {
  if (text.length <= max) return text;
  const window = text.slice(0, max - 1);
  const sentence = Math.max(window.lastIndexOf(". "), window.lastIndexOf("? "), window.lastIndexOf("! "), window.lastIndexOf("। "));
  const space = window.lastIndexOf(" ");
  const cut = sentence > max / 2 ? sentence + 1 : space > max / 2 ? space : max - 1;
  return `${window.slice(0, cut).trimEnd()}…`;
}

const FROM = { en: "From", ta: "மூலம்:" };
const CHAPTER = { en: ["chapter", "chapters"], ta: ["அத்தியாயம்", "அத்தியாயம்"] };

/** WhatsApp shows no markdown and can't open a passage, so "[3]" becomes a note of the chapters used. */
export function plainAnswer(text: string, sources: Source[], language: ReplyLanguage): string {
  const parts = answerParts(text, sources);
  const chapters = [...new Set(parts.flatMap((p) => ("source" in p ? [p.source.chapter + 1] : [])))].sort((a, b) => a - b);
  const body = parts
    .map((p) => ("text" in p ? p.text : ""))
    .join("")
    .replace(/^[ \t]*[-*][ \t]+/gm, "• ")
    .replace(/[*`]/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!chapters.length) return body;
  const [one, many] = CHAPTER[language];
  return `${body}\n\n${FROM[language]} ${chapters.length === 1 ? one : many} ${chapters.join(", ")}`;
}

export const REPLIES = {
  notLinked: {
    en: "Hi, I'm BookieBee! Link your Readora library first. In Readora, open Settings, choose WhatsApp and tap Link WhatsApp. Then send me: link CODE",
    ta: "வணக்கம், நான் BookieBee! முதலில் உங்கள் Readora நூலகத்தை இணைக்கவும். Readora-வில் Settings பகுதியைத் திறந்து WhatsApp என்பதைத் தேர்ந்தெடுத்து Link WhatsApp என்பதை அழுத்துங்கள். பிறகு இதை அனுப்புங்கள்: link CODE",
  },
  linked: {
    en: "Done! Your WhatsApp is linked. Ask me about your book, or send a voice note. Send \"book\" to change the book.",
    ta: "முடிந்தது! உங்கள் WhatsApp இணைக்கப்பட்டது. உங்கள் புத்தகத்தைப் பற்றி கேளுங்கள், அல்லது குரல் செய்தி அனுப்புங்கள். புத்தகத்தை மாற்ற \"book\" என்று அனுப்புங்கள்.",
  },
  linkFailed: {
    en: "That code didn't work. It may have expired or been used already. Get a new one in Readora and try again.",
    ta: "அந்தக் குறியீடு வேலை செய்யவில்லை. அது காலாவதியாகியிருக்கலாம் அல்லது ஏற்கனவே பயன்படுத்தப்பட்டிருக்கலாம். Readora-வில் புதிய குறியீட்டைப் பெற்று மீண்டும் முயலுங்கள்.",
  },
  thinking: {
    en: "Still thinking. Send \"answer\" in a moment and I'll tell you.",
    ta: "இன்னும் யோசிக்கிறேன். சிறிது நேரத்தில் \"answer\" என்று அனுப்புங்கள், சொல்கிறேன்.",
  },
  nothingWaiting: {
    en: "No answer is waiting. Ask me your question again.",
    ta: "காத்திருக்கும் பதில் எதுவும் இல்லை. உங்கள் கேள்வியை மீண்டும் கேளுங்கள்.",
  },
  cantOpen: {
    en: "I can't open pictures or files here. Type your question, or send a voice note.",
    ta: "படங்களையும் கோப்புகளையும் என்னால் இங்கே திறக்க முடியாது. உங்கள் கேள்வியை எழுதுங்கள், அல்லது குரல் செய்தி அனுப்புங்கள்.",
  },
  limitReached: {
    en: "You've reached today's limit for BookieBee on WhatsApp. It starts again tomorrow. You can keep reading in the app.",
    ta: "இன்றைய BookieBee WhatsApp வரம்பை அடைந்துவிட்டீர்கள். நாளை மீண்டும் தொடங்கும். செயலியில் தொடர்ந்து படிக்கலாம்.",
  },
  voiceTooLong: {
    en: "That voice note is too long. Please keep it under 30 seconds.",
    ta: "அந்தக் குரல் செய்தி மிக நீளமாக உள்ளது. 30 வினாடிகளுக்குள் அனுப்புங்கள்.",
  },
  nothingHeard: {
    en: "I couldn't hear anything in that voice note. Try again, or type your question.",
    ta: "அந்தக் குரல் செய்தியில் எதுவும் கேட்கவில்லை. மீண்டும் முயலுங்கள், அல்லது உங்கள் கேள்வியை எழுதுங்கள்.",
  },
  failed: {
    en: "Sorry, something went wrong. Please try again in a moment.",
    ta: "மன்னிக்கவும், ஏதோ தவறாகிவிட்டது. சிறிது நேரத்தில் மீண்டும் முயலுங்கள்.",
  },
  noBooks: {
    en: "You don't have any books in Readora yet. Add one in the app, then ask me about it.",
    ta: "Readora-வில் உங்களிடம் இன்னும் புத்தகங்கள் இல்லை. செயலியில் ஒன்றைச் சேர்த்து, பிறகு அதைப் பற்றிக் கேளுங்கள்.",
  },
  noSuchBook: {
    en: "I don't have a book with that number.",
    ta: "அந்த எண்ணில் புத்தகம் இல்லை.",
  },
} as const satisfies Record<string, Record<ReplyLanguage, string>>;

export type ReplyName = keyof typeof REPLIES;

export const reply = (name: ReplyName, language: ReplyLanguage = "en"): string => REPLIES[name][language];

const shortTitle = (title: string) => (title.length > 60 ? `${title.slice(0, 59)}…` : title);

/** The numbered list that "book" sends. A number reply picks from it. */
export function bookListText(titles: string[], current: number, language: ReplyLanguage = "en"): string {
  const lines = titles.map((title, i) => `${i + 1}. ${shortTitle(title)}${i === current ? (language === "ta" ? " (தற்போது)" : " (current)") : ""}`);
  const intro = language === "ta" ? "உங்கள் புத்தகங்கள்:" : "Your books:";
  const outro = language === "ta" ? "மாற்ற ஒரு எண்ணை அனுப்புங்கள்." : "Reply with a number to switch.";
  return `${intro}\n${lines.join("\n")}\n\n${outro}`;
}

export function helpText(title: string, language: ReplyLanguage = "en"): string {
  return language === "ta"
    ? `வணக்கம், நான் BookieBee! "${shortTitle(title)}" பற்றி எதையும் கேளுங்கள். எழுதலாம், அல்லது குரல் செய்தி அனுப்பலாம். நீங்கள் படித்த இடம் வரை மட்டுமே சொல்வேன்.\n\nபுத்தகத்தை மாற்ற "book" என்று அனுப்புங்கள்.`
    : `Hi, I'm BookieBee! Ask me anything about "${shortTitle(title)}". Type it, or send a voice note. I only talk about what you've read so far.\n\nSend "book" to change the book.`;
}

export function switchedText(title: string, language: ReplyLanguage = "en"): string {
  return language === "ta" ? `இப்போது "${shortTitle(title)}" பற்றிப் பேசுகிறோம்.` : `Now talking about "${shortTitle(title)}".`;
}
