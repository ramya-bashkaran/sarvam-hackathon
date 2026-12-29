import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { keywords, budgetFor } from "@/lib/bee/context";
import { buildMessages } from "@/lib/bee/prompts";
import { splitAtNumbers } from "@/lib/books/frame";
import { detectLanguage, isChapterHeading } from "@/lib/books/text";
import { letters } from "@/lib/games/puzzles";
import { ABOUT, asLanguage, type IndianLanguage, isIndian, LANGUAGES, lettersOf, mostlyIn } from "@/lib/languages";
import { APPROVED, asSpoken, heardConsent, passage, pickWords } from "@/lib/loved/consent";
import { clipsOf } from "@/lib/narrate";
import { tidyScript } from "@/lib/podcast/script";
import { checkQuestion, TRUTH } from "@/lib/quiz/check";
import { STORYTELLERS, tellersFor, VOICES } from "@/lib/sarvam/speech";
import { everyday } from "@/lib/style";
import { greeting, replyMessages } from "@/lib/talk/prompts";
import { stageAsk } from "@/lib/tutor/asks";
import { checkTutorQuiz } from "@/lib/tutor/quiz";
import { TUTOR_STAGES } from "@/lib/tutor/types";
import { bookListText, helpText, parseCommand, REPLIES, replyLanguage, switchedText } from "@/lib/whatsapp/messages";

/** One small story in each language. */
const STORY: Record<IndianLanguage, string> = {
  ta: "சிறுவன் பழைய கதவைத் திறந்தான். உள்ளே இருட்டாக இருந்தது. அவன் விளக்கை ஏற்றினான்.",
  hi: "लड़के ने पुराना दरवाज़ा खोला। अंदर बहुत अँधेरा था। उसने दीपक जलाया और धीरे से आगे बढ़ा।",
  te: "అబ్బాయి పాత తలుపు తెరిచాడు. లోపల చాలా చీకటిగా ఉంది. అతను దీపం వెలిగించాడు.",
  kn: "ಹುಡುಗ ಹಳೆಯ ಬಾಗಿಲನ್ನು ತೆರೆದನು. ಒಳಗೆ ತುಂಬಾ ಕತ್ತಲೆಯಾಗಿತ್ತು. ಅವನು ದೀಪವನ್ನು ಹಚ್ಚಿದನು.",
};
const INDIAN = Object.keys(STORY) as IndianLanguage[];

describe.each(INDIAN)("%s", (language) => {
  const story = STORY[language];
  const other = INDIAN.filter((l) => l !== language);

  it("is recognised by its letters", () => {
    expect(lettersOf(story)).toBe(language);
    expect(detectLanguage(story)).toBe(language);
    expect(replyLanguage(story)).toBe(language);
    expect(detectLanguage(`${story} BookieBee`)).toBe(language);
    expect(budgetFor(story, "chat")).toBeLessThan(budgetFor("The door opened.", "chat"));
    expect(keywords(story).length).toBeGreaterThan(2);
  });

  it("is read aloud in its own voice, in short clips cut between sentences", () => {
    const clips = clipsOf([Array(12).fill(story).join(" ")]);
    expect(clips.length).toBeGreaterThan(2);
    expect(clips.every((c) => c.language === language && c.text.length <= 260)).toBe(true);
    expect(clips.every((c) => /[.।]\s*$/.test(c.text))).toBe(true);
    for (const voice of [STORYTELLERS[language], VOICES[language].bee, VOICES[language].friend]) expect(voice).toMatch(new RegExp(`^[a-z]+_${language}_`));
  });

  it("is asked for in every kind of answer", () => {
    expect(everyday(language)).toContain(`${ABOUT[language].name}, in ${ABOUT[language].script} script.`);
    const guide = { question: "?", notes: "n", ideas: [] };
    const talk = replyMessages({ book: { title: "T", genre: "fantasy" }, chapterTitle: "C", level: "beginner", language, guide, about: { marks: [], ideas: [] }, lines: [], text: "x" });
    expect(talk[0].content).toContain(`${ABOUT[language].name}, in ${ABOUT[language].script} script, unless the reader writes in English.`);
    expect(lettersOf(talk[1].content)).toBe(language);
    expect(lettersOf(greeting(language, ""))).toBe(language);
    const [system] = buildMessages({ request: { bookId: "", chapter: 0, paragraph: 0, action: "ask", question: "?", quote: "", language, wholeBook: false, think: false }, book: { title: "T", author: "", genre: "fantasy" }, chapterTitle: "C", lastChapter: 0, level: "beginner", passages: "", history: [] });
    expect(system.content).toContain(ABOUT[language].name);
    for (const stage of TUTOR_STAGES) expect(lettersOf(stageAsk(stage, language))).toBe(language);
  });

  it("has its own WhatsApp lines", () => {
    for (const lines of [...Object.values(REPLIES).map((r) => r[language]), bookListText(["A"], 0, language), helpText("A", language), switchedText("A", language)]) expect(lettersOf(lines)).toBe(language);
  });

  it("numbers chapters in its own words", () => {
    const long = Array(9).fill(Array(8).fill(story).join(" "));
    const chapters = splitAtNumbers(["1", ...long, "2", ...long, "3", ...long]);
    expect(lettersOf(chapters![0].title)).toBe(language);
    expect(isChapterHeading(chapters![1].title)).toBe(true);
  });

  it("checks quizzes in its own words", () => {
    const passages = new Map([[1, { paragraph: 0, text: story }]]);
    const words = story.split(" ");
    const raw = { type: "truth" as const, question: words.slice(0, 5).join(" "), options: [], passage: 1, why: story };
    expect(checkQuestion({ ...raw, answer: TRUTH[language][0] }, passages, language)).toMatchObject({ question: { options: TRUTH[language] }, key: { answer: 0 } });
    expect(checkQuestion({ ...raw, answer: TRUTH[language][1] }, passages, language)?.key.answer).toBe(1);
    const card = { question: story, options: ["1x", "2x", "3x", "4x"], answer: "1x", explanation: story };
    expect(checkTutorQuiz(card, language)).not.toBeNull();
    for (const l of [...other, "en" as const]) expect(checkTutorQuiz(card, l)).toBeNull();
  });

  it("only takes a podcast in the right language", () => {
    const lines = Array.from({ length: 12 }, (_, i) => ({ host: i % 2 ? "friend" as const : "bee" as const, tone: "warm" as const, text: `${story} ${i}` }));
    const script = tidyScript(lines, "?", language);
    expect(script).not.toBeNull();
    expect(lettersOf(script!.at(-1)!.text)).toBe(language);
    for (const l of [...other, "en" as const]) expect(tidyScript(lines, "?", l)).toBeNull();
  });

  it("copies a voice only after a clear yes", () => {
    const words = pickWords(language, () => 0.5);
    const said = passage(language, words);
    expect(new Set(words).size).toBe(4);
    expect(heardConsent(said, language, words)).toBe("yes");
    expect(heardConsent(said.replaceAll("।", "").replaceAll(".", ""), language, words)).toBe("yes");
    expect(heardConsent(words.join(" "), language, words)).toBe("no_consent");
    expect(heardConsent(said, language, pickWords(language, () => 0.99))).toBe("wrong_words");
  });
});

describe("Languages", () => {
  it("keeps English as the usual choice", () => {
    expect([undefined, null, "", "fr", "other", 3].map(asLanguage)).toEqual(Array(6).fill("en"));
    expect(LANGUAGES.map(asLanguage)).toEqual([...LANGUAGES]);
    expect(lettersOf("The door opened.")).toBe("en");
    expect(isIndian("Café, 12")).toBe(false);
  });
  it("doesn't take Marathi or Nepali for Hindi", () => {
    expect(detectLanguage("मुलगा घरी आला आणि त्याने दार उघडले. तो खूप थकला होता. आई घरात नाही आहे.")).toBe("other");
    expect(detectLanguage("केटा घर आयो र ढोका खोल्यो। ऊ धेरै थकेको थियो। आमा घरमा छन्।")).toBe("other");
  });
  it("still finds English and Tamil recordings from before the new voices", () => {
    expect(JSON.stringify(tellersFor(["en"]))).toBe('{"en":"chandrika_en_stories","ta":"vijay_ta_narration"}');
    expect(tellersFor(["ta"])).toEqual(tellersFor(["en"]));
    expect(Object.keys(tellersFor(["hi", "en"]))).toEqual(["en", "ta", "hi"]);
  });
  it("counts joined letters as one, in every browser", () => {
    expect(letters("दोस्त")).toEqual(["दो", "स्त"]);
    expect(letters("పుస్తకం")).toEqual(["పు", "స్త", "కం"]);
    expect(letters("ಪುಸ್ತಕ")).toEqual(["ಪು", "ಸ್ತ", "ಕ"]);
    expect(letters("புத்தகம்")).toEqual(["பு", "த்", "த", "க", "ம்"]);
  });
  it("refuses consent that says no", () => {
    expect(heardConsent("मैं वयस्क हूँ, यह मेरी आवाज़ है, मेरी सहमति नहीं है। आम नदी दीपक पुल", "hi", ["आम", "नदी", "दीपक", "पुल"])).toBe("no_consent");
    expect(heardConsent("నా వయసు పద్దెనిమిది. ఇది నా గొంతు. నేను ఒప్పుకుంటున్నాను అని చెప్పడం లేదు. తోట", "te", ["తోట"])).toBe("no_consent");
    expect(heardConsent("ನನ್ನ ವಯಸ್ಸು ಹದಿನೆಂಟು. ಇದು ನನ್ನ ಧ್ವನಿ. ನಾನು ಒಪ್ಪುವುದಿಲ್ಲ. ತೋಟ", "kn", ["ತೋಟ"])).toBe("no_consent");
  });
  it("opens voice copying only in approved languages", () => {
    expect(APPROVED).toEqual(["en", "ta"]);
    expect(asSpoken("hi")).toBe("en");
    expect(asSpoken("ta")).toBe("ta");
  });
  it("understands WhatsApp commands in each language", () => {
    for (const word of ["किताब", "పుస్తకం", "ಪುಸ್ತಕ"]) expect(parseCommand(word).kind).toBe("books");
    for (const word of ["नमस्ते", "నమస్తే", "ನಮಸ್ಕಾರ"]) expect(parseCommand(word).kind).toBe("help");
    for (const word of ["जवाब", "సమాధానం", "ಉತ್ತರ"]) expect(parseCommand(word).kind).toBe("answer");
  });
});

it("tells what a text is mostly written in, whatever it quotes", () => {
  expect(mostlyIn("The word தமிழ் is written with three letters.")).toBe("en");
  expect(mostlyIn("வானம் நீலமாகத் தெரிய Rayleigh scattering காரணம்.")).toBe("ta");
  expect(mostlyIn("ఆకాశం నీలంగా ఎందుకు ఉంటుంది?")).toBe("te");
  expect(mostlyIn("42")).toBe("en");
});
