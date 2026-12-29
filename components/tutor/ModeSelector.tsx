import { TUTOR_MODE_INFO, type TutorLanguage, type TutorMode } from "@/lib/tutor/types";
import styles from "./ModeSelector.module.css";

const SAMPLES: Record<TutorMode, Record<TutorLanguage, string[]>> = {
  teach: {
    en: ["Why is the sky blue?", "How do plants make food?", "What is quantum superposition?"],
    ta: ["வானம் ஏன் நீலமாக இருக்கிறது?", "செடிகள் எப்படி உணவு தயாரிக்கின்றன?", "மின்னல் எப்படி உருவாகிறது?"],
  },
  book: {
    en: ["What are the main ideas in this chapter?", "Why do the people in it act as they do?", "Which words here are hard, and what do they mean?"],
    ta: ["இந்த அத்தியாயத்தின் முக்கியக் கருத்துகள் என்ன?", "இதில் வருபவர்கள் ஏன் அப்படி நடந்துகொள்கிறார்கள்?", "இதில் உள்ள கடினமான சொற்களின் பொருள் என்ன?"],
  },
  research: {
    en: ["Where did the Tamil script come from?", "How was the telescope invented?", "What do people disagree on about gene editing?"],
    ta: ["தமிழ் எழுத்துகள் எப்படித் தோன்றின?", "தொலைநோக்கி எப்படிக் கண்டுபிடிக்கப்பட்டது?", "மரபணு திருத்தம் பற்றி என்ன கருத்து வேறுபாடுகள் உள்ளன?"],
  },
  voice: {
    en: ["What is relativity?", "Why do we dream?", "How do bees make honey?"],
    ta: ["நாம் ஏன் கனவு காண்கிறோம்?", "தேனீக்கள் எப்படித் தேன் தயாரிக்கின்றன?", "சார்பியல் கோட்பாடு என்றால் என்ன?"],
  },
};

/** What the chosen way of learning does, and three questions to start with. The ways themselves are in the header. */
export function ModeSelector({ mode, language, onAsk }: { mode: TutorMode; language: TutorLanguage; onAsk: (question: string) => void }) {
  return (
    <section className={styles.start} aria-labelledby="tutor-start">
      <h2 id="tutor-start">{TUTOR_MODE_INFO[mode].title}</h2>
      <p className="muted">{TUTOR_MODE_INFO[mode].description}</p>
      <ul className={styles.samples} aria-label="Questions to start with">
        {SAMPLES[mode][language].map((question) => (
          <li key={question}><button type="button" lang={language} onClick={() => onAsk(question)}>{question}</button></li>
        ))}
      </ul>
    </section>
  );
}
