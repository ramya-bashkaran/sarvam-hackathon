import type { TutorLanguage, TutorStage } from "./types";
import type { IndianLanguage } from "@/lib/languages";

const ASKS: Record<IndianLanguage, Record<TutorStage, string>> = {
  ta: {
    intro: "இதை எளிமையாக விளக்குங்கள்.",
    analogy: "அன்றாட வாழ்க்கையிலிருந்து ஒரு ஒப்புமை சொல்லி விளக்குங்கள்.",
    depth: "இது எப்படி வேலை செய்கிறது என்று விரிவாக விளக்குங்கள்.",
    example: "ஒரு உதாரணத்தைப் படிப்படியாகச் சொல்லுங்கள்.",
    check: "எனக்குப் புரிந்ததா என்று பார்க்க ஒரு கேள்வி கேளுங்கள்.",
    quiz: "என்னை ஒரு கேள்வி கேளுங்கள்.",
    sources: "அடுத்து நான் என்ன கற்கலாம்?",
  },
  hi: {
    intro: "इसे आसान शब्दों में समझाइए।",
    analogy: "रोज़मर्रा की ज़िंदगी से एक मिसाल देकर समझाइए।",
    depth: "यह कैसे काम करता है, विस्तार से समझाइए।",
    example: "एक उदाहरण कदम-दर-कदम बताइए।",
    check: "मुझे समझ आया या नहीं, यह देखने के लिए एक सवाल पूछिए।",
    quiz: "मुझसे एक सवाल पूछिए।",
    sources: "अब आगे मैं क्या सीखूँ?",
  },
  te: {
    intro: "దీన్ని సులభంగా వివరించండి.",
    analogy: "రోజువారీ జీవితం నుంచి ఒక పోలిక చెప్పి వివరించండి.",
    depth: "ఇది ఎలా పనిచేస్తుందో వివరంగా చెప్పండి.",
    example: "ఒక ఉదాహరణను దశలవారీగా చెప్పండి.",
    check: "నాకు అర్థమైందో లేదో చూడటానికి ఒక ప్రశ్న అడగండి.",
    quiz: "నన్ను ఒక ప్రశ్న అడగండి.",
    sources: "తర్వాత నేను ఏం నేర్చుకోవచ్చు?",
  },
  kn: {
    intro: "ಇದನ್ನು ಸುಲಭವಾಗಿ ವಿವರಿಸಿ.",
    analogy: "ದಿನನಿತ್ಯದ ಜೀವನದಿಂದ ಒಂದು ಹೋಲಿಕೆ ಕೊಟ್ಟು ವಿವರಿಸಿ.",
    depth: "ಇದು ಹೇಗೆ ಕೆಲಸ ಮಾಡುತ್ತದೆ ಎಂದು ವಿವರವಾಗಿ ಹೇಳಿ.",
    example: "ಒಂದು ಉದಾಹರಣೆಯನ್ನು ಹಂತ ಹಂತವಾಗಿ ಹೇಳಿ.",
    check: "ನನಗೆ ಅರ್ಥವಾಯಿತೇ ಎಂದು ನೋಡಲು ಒಂದು ಪ್ರಶ್ನೆ ಕೇಳಿ.",
    quiz: "ನನಗೆ ಒಂದು ಪ್ರಶ್ನೆ ಕೇಳಿ.",
    sources: "ಮುಂದೆ ನಾನು ಏನು ಕಲಿಯಬಹುದು?",
  },
};

/** What a button says for the reader, in the language of the lesson. */
export function stageAsk(stage: TutorStage, language: TutorLanguage, english = stage === "quiz" ? "Quiz me on this." : `Let's focus on the ${stage} stage now.`): string {
  return language === "en" ? english : ASKS[language][stage];
}
