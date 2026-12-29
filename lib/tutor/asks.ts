import type { TutorLanguage, TutorStage } from "./types";

const TAMIL: Record<TutorStage, string> = {
  intro: "இதை எளிமையாக விளக்குங்கள்.",
  analogy: "அன்றாட வாழ்க்கையிலிருந்து ஒரு ஒப்புமை சொல்லி விளக்குங்கள்.",
  depth: "இது எப்படி வேலை செய்கிறது என்று விரிவாக விளக்குங்கள்.",
  example: "ஒரு உதாரணத்தைப் படிப்படியாகச் சொல்லுங்கள்.",
  check: "எனக்குப் புரிந்ததா என்று பார்க்க ஒரு கேள்வி கேளுங்கள்.",
  quiz: "என்னை ஒரு கேள்வி கேளுங்கள்.",
  sources: "அடுத்து நான் என்ன கற்கலாம்?",
};

/** What a button says for the reader, in the language of the lesson. */
export function stageAsk(stage: TutorStage, language: TutorLanguage, english = stage === "quiz" ? "Quiz me on this." : `Let's focus on the ${stage} stage now.`): string {
  return language === "ta" ? TAMIL[stage] : english;
}
