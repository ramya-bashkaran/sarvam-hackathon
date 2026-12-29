import { answerParts, type Source } from "@/lib/bee/types";
import { detectLanguage } from "@/lib/books/text";
import { type Language, asLanguage } from "@/lib/languages";

export type ReplyLanguage = Language;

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
  if (/^(books?|புத்தகம்|புத்தகங்கள்|किताब|किताबें|పుస్తకం|పుస్తకాలు|ಪುಸ್ತಕ|ಪುಸ್ತಕಗಳು)$/i.test(text)) return { kind: "books" };
  if (/^(help|hi|hello|hey|start|உதவி|வணக்கம்|मदद|नमस्ते|సహాయం|నమస్తే|నమస్కారం|ಸಹಾಯ|ನಮಸ್ಕಾರ|ನಮಸ್ತೆ)[!. ]*$/i.test(text)) return { kind: "help" };
  if (/^(answer|பதில்|जवाब|సమాధానం|ಉತ್ತರ)[!. ]*$/i.test(text)) return { kind: "answer" };
  if (/^\d{1,2}$/.test(text)) return { kind: "pick", number: Number(text) };
  return { kind: "question", text };
}

/** The language a message is mostly written in, and English when it can't be told. */
export function replyLanguage(text: string): ReplyLanguage {
  return asLanguage(detectLanguage(text));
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

const FROM = { en: "From", ta: "மூலம்:", hi: "यहाँ से:", te: "ఇక్కడి నుంచి:", kn: "ಇಲ್ಲಿಂದ:" };
const CHAPTER = { en: ["chapter", "chapters"], ta: ["அத்தியாயம்", "அத்தியாயம்"], hi: ["अध्याय", "अध्याय"], te: ["అధ్యాయం", "అధ్యాయాలు"], kn: ["ಅಧ್ಯಾಯ", "ಅಧ್ಯಾಯಗಳು"] };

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
    hi: "नमस्ते, मैं BookieBee हूँ! पहले अपनी Readora लाइब्रेरी जोड़िए। Readora में Settings खोलिए, WhatsApp चुनिए और Link WhatsApp दबाइए। फिर मुझे यह भेजिए: link CODE",
    te: "నమస్తే, నేను BookieBee! ముందు మీ Readora లైబ్రరీని కలపండి. Readora లో Settings తెరిచి, WhatsApp ఎంచుకుని, Link WhatsApp నొక్కండి. తర్వాత నాకు ఇది పంపండి: link CODE",
    kn: "ನಮಸ್ಕಾರ, ನಾನು BookieBee! ಮೊದಲು ನಿಮ್ಮ Readora ಲೈಬ್ರರಿಯನ್ನು ಜೋಡಿಸಿ. Readora ದಲ್ಲಿ Settings ತೆರೆದು, WhatsApp ಆಯ್ಕೆ ಮಾಡಿ, Link WhatsApp ಒತ್ತಿ. ನಂತರ ನನಗೆ ಇದನ್ನು ಕಳುಹಿಸಿ: link CODE",
  },
  linked: {
    en: "Done! Your WhatsApp is linked. Ask me about your book, or send a voice note. Send \"book\" to change the book.",
    ta: "முடிந்தது! உங்கள் WhatsApp இணைக்கப்பட்டது. உங்கள் புத்தகத்தைப் பற்றி கேளுங்கள், அல்லது குரல் செய்தி அனுப்புங்கள். புத்தகத்தை மாற்ற \"book\" என்று அனுப்புங்கள்.",
    hi: "हो गया! आपका WhatsApp जुड़ गया। अपनी किताब के बारे में पूछिए, या वॉइस नोट भेजिए। किताब बदलने के लिए \"book\" भेजिए।",
    te: "అయిపోయింది! మీ WhatsApp కలిసింది. మీ పుస్తకం గురించి అడగండి, లేదా వాయిస్ నోట్ పంపండి. పుస్తకం మార్చడానికి \"book\" అని పంపండి.",
    kn: "ಆಯಿತು! ನಿಮ್ಮ WhatsApp ಜೋಡಣೆಯಾಗಿದೆ. ನಿಮ್ಮ ಪುಸ್ತಕದ ಬಗ್ಗೆ ಕೇಳಿ, ಅಥವಾ ವಾಯ್ಸ್ ನೋಟ್ ಕಳುಹಿಸಿ. ಪುಸ್ತಕ ಬದಲಾಯಿಸಲು \"book\" ಎಂದು ಕಳುಹಿಸಿ.",
  },
  linkFailed: {
    en: "That code didn't work. It may have expired or been used already. Get a new one in Readora and try again.",
    ta: "அந்தக் குறியீடு வேலை செய்யவில்லை. அது காலாவதியாகியிருக்கலாம் அல்லது ஏற்கனவே பயன்படுத்தப்பட்டிருக்கலாம். Readora-வில் புதிய குறியீட்டைப் பெற்று மீண்டும் முயலுங்கள்.",
    hi: "यह कोड काम नहीं किया। हो सकता है इसका समय निकल गया हो या यह पहले इस्तेमाल हो चुका हो। Readora में नया कोड लीजिए और फिर कोशिश कीजिए।",
    te: "ఆ కోడ్ పనిచేయలేదు. దాని సమయం అయిపోయి ఉండవచ్చు, లేదా ఇప్పటికే వాడి ఉండవచ్చు. Readora లో కొత్త కోడ్ తీసుకుని మళ్లీ ప్రయత్నించండి.",
    kn: "ಆ ಕೋಡ್ ಕೆಲಸ ಮಾಡಲಿಲ್ಲ. ಅದರ ಸಮಯ ಮುಗಿದಿರಬಹುದು, ಅಥವಾ ಈಗಾಗಲೇ ಬಳಸಿರಬಹುದು. Readora ದಲ್ಲಿ ಹೊಸ ಕೋಡ್ ಪಡೆದು ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  },
  thinking: {
    en: "Still thinking. Send \"answer\" in a moment and I'll tell you.",
    ta: "இன்னும் யோசிக்கிறேன். சிறிது நேரத்தில் \"answer\" என்று அனுப்புங்கள், சொல்கிறேன்.",
    hi: "अभी सोच रही हूँ। थोड़ी देर में \"answer\" भेजिए, मैं बता दूँगी।",
    te: "ఇంకా ఆలోచిస్తున్నాను. కాసేపటిలో \"answer\" అని పంపండి, చెప్తాను.",
    kn: "ಇನ್ನೂ ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ. ಸ್ವಲ್ಪ ಹೊತ್ತಿನಲ್ಲಿ \"answer\" ಎಂದು ಕಳುಹಿಸಿ, ಹೇಳುತ್ತೇನೆ.",
  },
  nothingWaiting: {
    en: "No answer is waiting. Ask me your question again.",
    ta: "காத்திருக்கும் பதில் எதுவும் இல்லை. உங்கள் கேள்வியை மீண்டும் கேளுங்கள்.",
    hi: "कोई जवाब बाकी नहीं है। अपना सवाल फिर से पूछिए।",
    te: "మీ కోసం ఎదురుచూస్తున్న సమాధానం ఏదీ లేదు. మీ ప్రశ్న మళ్లీ అడగండి.",
    kn: "ಕಾಯುತ್ತಿರುವ ಉತ್ತರ ಯಾವುದೂ ಇಲ್ಲ. ನಿಮ್ಮ ಪ್ರಶ್ನೆಯನ್ನು ಮತ್ತೆ ಕೇಳಿ.",
  },
  cantOpen: {
    en: "I can't open pictures or files here. Type your question, or send a voice note.",
    ta: "படங்களையும் கோப்புகளையும் என்னால் இங்கே திறக்க முடியாது. உங்கள் கேள்வியை எழுதுங்கள், அல்லது குரல் செய்தி அனுப்புங்கள்.",
    hi: "मैं यहाँ फ़ोटो या फ़ाइलें नहीं खोल सकती। अपना सवाल लिखिए, या वॉइस नोट भेजिए।",
    te: "ఫోటోలు, ఫైళ్లు నేను ఇక్కడ తెరవలేను. మీ ప్రశ్న రాయండి, లేదా వాయిస్ నోట్ పంపండి.",
    kn: "ಫೋಟೋ ಅಥವಾ ಫೈಲ್‌ಗಳನ್ನು ನಾನು ಇಲ್ಲಿ ತೆರೆಯಲಾರೆ. ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಬರೆಯಿರಿ, ಅಥವಾ ವಾಯ್ಸ್ ನೋಟ್ ಕಳುಹಿಸಿ.",
  },
  limitReached: {
    en: "You've reached today's limit for BookieBee on WhatsApp. It starts again tomorrow. You can keep reading in the app.",
    ta: "இன்றைய BookieBee WhatsApp வரம்பை அடைந்துவிட்டீர்கள். நாளை மீண்டும் தொடங்கும். செயலியில் தொடர்ந்து படிக்கலாம்.",
    hi: "WhatsApp पर BookieBee की आज की सीमा पूरी हो गई। यह कल फिर शुरू होगी। आप ऐप में पढ़ना जारी रख सकते हैं।",
    te: "WhatsApp లో BookieBee కి ఈరోజు పరిమితి అయిపోయింది. రేపు మళ్లీ మొదలవుతుంది. యాప్‌లో చదవడం కొనసాగించవచ్చు.",
    kn: "WhatsApp ನಲ್ಲಿ BookieBee ಯ ಇಂದಿನ ಮಿತಿ ಮುಗಿದಿದೆ. ನಾಳೆ ಮತ್ತೆ ಶುರುವಾಗುತ್ತದೆ. ಆ್ಯಪ್‌ನಲ್ಲಿ ಓದು ಮುಂದುವರಿಸಬಹುದು.",
  },
  voiceTooLong: {
    en: "That voice note is too long. Please keep it under 30 seconds.",
    ta: "அந்தக் குரல் செய்தி மிக நீளமாக உள்ளது. 30 வினாடிகளுக்குள் அனுப்புங்கள்.",
    hi: "यह वॉइस नोट बहुत लंबा है। इसे 30 सेकंड से छोटा रखिए।",
    te: "ఆ వాయిస్ నోట్ చాలా పొడవుగా ఉంది. 30 సెకన్ల లోపు ఉంచండి.",
    kn: "ಆ ವಾಯ್ಸ್ ನೋಟ್ ತುಂಬಾ ಉದ್ದವಾಗಿದೆ. 30 ಸೆಕೆಂಡಿನೊಳಗೆ ಇರಲಿ.",
  },
  nothingHeard: {
    en: "I couldn't hear anything in that voice note. Try again, or type your question.",
    ta: "அந்தக் குரல் செய்தியில் எதுவும் கேட்கவில்லை. மீண்டும் முயலுங்கள், அல்லது உங்கள் கேள்வியை எழுதுங்கள்.",
    hi: "उस वॉइस नोट में कुछ सुनाई नहीं दिया। फिर से कोशिश कीजिए, या अपना सवाल लिखिए।",
    te: "ఆ వాయిస్ నోట్‌లో ఏమీ వినిపించలేదు. మళ్లీ ప్రయత్నించండి, లేదా మీ ప్రశ్న రాయండి.",
    kn: "ಆ ವಾಯ್ಸ್ ನೋಟ್‌ನಲ್ಲಿ ಏನೂ ಕೇಳಿಸಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ, ಅಥವಾ ನಿಮ್ಮ ಪ್ರಶ್ನೆ ಬರೆಯಿರಿ.",
  },
  failed: {
    en: "Sorry, something went wrong. Please try again in a moment.",
    ta: "மன்னிக்கவும், ஏதோ தவறாகிவிட்டது. சிறிது நேரத்தில் மீண்டும் முயலுங்கள்.",
    hi: "माफ़ कीजिए, कुछ गड़बड़ हो गई। थोड़ी देर में फिर कोशिश कीजिए।",
    te: "క్షమించండి, ఏదో పొరపాటు జరిగింది. కాసేపటిలో మళ్లీ ప్రయత్నించండి.",
    kn: "ಕ್ಷಮಿಸಿ, ಏನೋ ತಪ್ಪಾಯಿತು. ಸ್ವಲ್ಪ ಹೊತ್ತಿನಲ್ಲಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.",
  },
  noBooks: {
    en: "You don't have any books in Readora yet. Add one in the app, then ask me about it.",
    ta: "Readora-வில் உங்களிடம் இன்னும் புத்தகங்கள் இல்லை. செயலியில் ஒன்றைச் சேர்த்து, பிறகு அதைப் பற்றிக் கேளுங்கள்.",
    hi: "Readora में अभी आपकी कोई किताब नहीं है। ऐप में एक किताब जोड़िए, फिर उसके बारे में पूछिए।",
    te: "Readora లో మీకు ఇంకా పుస్తకాలు లేవు. యాప్‌లో ఒకటి చేర్చి, తర్వాత దాని గురించి అడగండి.",
    kn: "Readora ದಲ್ಲಿ ನಿಮ್ಮ ಬಳಿ ಇನ್ನೂ ಪುಸ್ತಕಗಳಿಲ್ಲ. ಆ್ಯಪ್‌ನಲ್ಲಿ ಒಂದನ್ನು ಸೇರಿಸಿ, ನಂತರ ಅದರ ಬಗ್ಗೆ ಕೇಳಿ.",
  },
  noSuchBook: {
    en: "I don't have a book with that number.",
    ta: "அந்த எண்ணில் புத்தகம் இல்லை.",
    hi: "इस नंबर की कोई किताब नहीं है।",
    te: "ఆ నంబర్‌తో పుస్తకం లేదు.",
    kn: "ಆ ಸಂಖ್ಯೆಯ ಪುಸ್ತಕ ಇಲ್ಲ.",
  },
} as const satisfies Record<string, Record<ReplyLanguage, string>>;

export type ReplyName = keyof typeof REPLIES;

export const reply = (name: ReplyName, language: ReplyLanguage = "en"): string => REPLIES[name][language];

const shortTitle = (title: string) => (title.length > 60 ? `${title.slice(0, 59)}…` : title);

const LIST: Record<ReplyLanguage, { intro: string; now: string; outro: string }> = {
  en: { intro: "Your books:", now: "current", outro: "Reply with a number to switch." },
  ta: { intro: "உங்கள் புத்தகங்கள்:", now: "தற்போது", outro: "மாற்ற ஒரு எண்ணை அனுப்புங்கள்." },
  hi: { intro: "आपकी किताबें:", now: "अभी यही", outro: "बदलने के लिए एक नंबर भेजिए।" },
  te: { intro: "మీ పుస్తకాలు:", now: "ప్రస్తుతం", outro: "మార్చడానికి ఒక నంబర్ పంపండి." },
  kn: { intro: "ನಿಮ್ಮ ಪುಸ್ತಕಗಳು:", now: "ಈಗಿನದು", outro: "ಬದಲಾಯಿಸಲು ಒಂದು ಸಂಖ್ಯೆ ಕಳುಹಿಸಿ." },
};

/** The numbered list that "book" sends. A number reply picks from it. */
export function bookListText(titles: string[], current: number, language: ReplyLanguage = "en"): string {
  const { intro, now, outro } = LIST[language];
  const lines = titles.map((title, i) => `${i + 1}. ${shortTitle(title)}${i === current ? ` (${now})` : ""}`);
  return `${intro}\n${lines.join("\n")}\n\n${outro}`;
}

const HELP: Record<ReplyLanguage, (title: string) => string> = {
  en: (title) => `Hi, I'm BookieBee! Ask me anything about "${title}". Type it, or send a voice note. I only talk about what you've read so far.\n\nSend "book" to change the book.`,
  ta: (title) => `வணக்கம், நான் BookieBee! "${title}" பற்றி எதையும் கேளுங்கள். எழுதலாம், அல்லது குரல் செய்தி அனுப்பலாம். நீங்கள் படித்த இடம் வரை மட்டுமே சொல்வேன்.\n\nபுத்தகத்தை மாற்ற "book" என்று அனுப்புங்கள்.`,
  hi: (title) => `नमस्ते, मैं BookieBee हूँ! "${title}" के बारे में कुछ भी पूछिए। लिखिए, या वॉइस नोट भेजिए। जहाँ तक आपने पढ़ा है, मैं वहीं तक की बात करूँगी।\n\nकिताब बदलने के लिए "book" भेजिए।`,
  te: (title) => `నమస్తే, నేను BookieBee! "${title}" గురించి ఏదైనా అడగండి. రాయండి, లేదా వాయిస్ నోట్ పంపండి. మీరు చదివినంత వరకే మాట్లాడతాను.\n\nపుస్తకం మార్చడానికి "book" అని పంపండి.`,
  kn: (title) => `ನಮಸ್ಕಾರ, ನಾನು BookieBee! "${title}" ಬಗ್ಗೆ ಏನು ಬೇಕಾದರೂ ಕೇಳಿ. ಬರೆಯಿರಿ, ಅಥವಾ ವಾಯ್ಸ್ ನೋಟ್ ಕಳುಹಿಸಿ. ನೀವು ಓದಿದಷ್ಟರ ಬಗ್ಗೆ ಮಾತ್ರ ಮಾತನಾಡುತ್ತೇನೆ.\n\nಪುಸ್ತಕ ಬದಲಾಯಿಸಲು "book" ಎಂದು ಕಳುಹಿಸಿ.`,
};
export const helpText = (title: string, language: ReplyLanguage = "en"): string => HELP[language](shortTitle(title));

const SWITCHED: Record<ReplyLanguage, (title: string) => string> = {
  en: (title) => `Now talking about "${title}".`,
  ta: (title) => `இப்போது "${title}" பற்றிப் பேசுகிறோம்.`,
  hi: (title) => `अब हम "${title}" के बारे में बात कर रहे हैं।`,
  te: (title) => `ఇప్పుడు "${title}" గురించి మాట్లాడుకుంటున్నాం.`,
  kn: (title) => `ಈಗ "${title}" ಬಗ್ಗೆ ಮಾತನಾಡುತ್ತಿದ್ದೇವೆ.`,
};
export const switchedText = (title: string, language: ReplyLanguage = "en"): string => SWITCHED[language](shortTitle(title));
