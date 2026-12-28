// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  buildEvaluationPrompt,
  buildQuizPrompt,
  buildStageInstruction,
  buildTutorMessages,
  buildTutorSystemPrompt,
} from "@/lib/tutor/prompts";
import type { TutorPromptInput } from "@/lib/tutor/prompts";

vi.mock("server-only", () => ({}));

describe("Tutor System Prompts", () => {
  it("builds core prompt with Professor Bee persona and guidelines", () => {
    const input: TutorPromptInput = {
      mode: "teach",
      subject: "Black Holes",
      level: "beginner",
      language: "en",
    };
    const prompt = buildTutorSystemPrompt(input);
    expect(prompt).toContain("Professor Bee");
    expect(prompt).toContain('teaching the subject: "Black Holes"');
    expect(prompt).toContain("7-Stage Learning Journey");
    expect(prompt).toContain("Teach me anything");
    expect(prompt).toContain("simple everyday words");
  });

  it("customizes prompt for all 4 modes", () => {
    const modes = ["teach", "book", "research", "voice"] as const;
    for (const mode of modes) {
      const prompt = buildTutorSystemPrompt({
        mode,
        subject: "General Relativity",
        level: "intermediate",
        language: "en",
      });
      if (mode === "teach") expect(prompt).toContain("Teach me anything");
      if (mode === "book") expect(prompt).toContain("Teach from my book");
      if (mode === "research") expect(prompt).toContain("Research a topic");
      if (mode === "voice") expect(prompt).toContain("Voice classroom");
    }
  });

  it("adjusts explanations for learner level", () => {
    const begPrompt = buildTutorSystemPrompt({
      mode: "teach",
      subject: "DNA",
      level: "beginner",
      language: "en",
    });
    expect(begPrompt).toContain("simple everyday words");

    const advPrompt = buildTutorSystemPrompt({
      mode: "teach",
      subject: "DNA",
      level: "advanced",
      language: "en",
    });
    expect(advPrompt).toContain("rigorous technical depth");
  });

  it("includes Tamil language instructions", () => {
    const prompt = buildTutorSystemPrompt({
      mode: "teach",
      subject: "Solar System",
      level: "beginner",
      language: "ta",
    });
    expect(prompt).toContain("natural, everyday Tamil, in Tamil script");
  });

  it("includes book context and passages when provided", () => {
    const prompt = buildTutorSystemPrompt({
      mode: "book",
      subject: "Quantum Entanglement",
      level: "intermediate",
      language: "en",
      book: {
        title: "The Elegant Universe",
        author: "Brian Greene",
        chapterTitle: "Space and Time",
        genre: "study",
      },
      passages: "[1] Entangled particles exhibit non-local correlations.",
    });
    expect(prompt).toContain('Book: "The Elegant Universe" by Brian Greene');
    expect(prompt).toContain("<passages>");
    expect(prompt).toContain("[1] Entangled particles");
  });

  it("includes stage guidance when current stage is specified", () => {
    const prompt = buildTutorSystemPrompt({
      mode: "teach",
      subject: "Thermodynamics",
      stage: "analogy",
      level: "beginner",
      language: "en",
    });
    expect(prompt).toContain("Current Stage: Stage 2: Real-world Analogy");
    expect(prompt).toContain("vivid, memorable everyday analogy");
  });
});

describe("Tutor Message Builder", () => {
  it("builds chat messages including system prompt, history, and user request", () => {
    const messages = buildTutorMessages({
      mode: "teach",
      subject: "Machine Learning",
      message: "What is gradient descent?",
      level: "intermediate",
      language: "en",
      history: [
        { role: "reader", content: "Hi Professor Bee!", sources: [] },
        { role: "bee", content: "Hello! Ready to explore Machine Learning?", sources: [] },
      ],
    });

    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toContain("Professor Bee");
    expect(messages[1]).toEqual({ role: "user", content: "Hi Professor Bee!" });
    expect(messages[2]).toEqual({
      role: "assistant",
      content: "Hello! Ready to explore Machine Learning?",
    });
    expect(messages[3]).toEqual({ role: "user", content: "What is gradient descent?" });
  });

  it("supplies default prompt message when user message is empty", () => {
    const messages = buildTutorMessages({
      mode: "teach",
      subject: "Calculus",
      stage: "intro",
      level: "beginner",
      language: "en",
    });
    expect(messages.at(-1)?.content).toContain("Stage 1: Concept Intro");
    expect(messages.at(-1)?.content).toContain("Calculus");
  });
});

describe("Tutor Auxiliary Prompts", () => {
  it("generates stage instruction in English and Tamil", () => {
    const en = buildStageInstruction("analogy", "Gravity", "en");
    expect(en).toContain("Stage 2: Real-world Analogy");
    expect(en).toContain("Gravity");

    const ta = buildStageInstruction("analogy", "ஈர்ப்பு விசை", "ta");
    expect(ta).toContain("ஈர்ப்பு விசை");
    expect(ta).toContain("Real-world Analogy");
  });

  it("generates quiz prompts in English and Tamil", () => {
    const en = buildQuizPrompt("Cell Biology", "intermediate", "en");
    expect(en).toContain("Cell Biology");
    expect(en).toContain("4 clear options");

    const ta = buildQuizPrompt("உயிரியல்", "beginner", "ta");
    expect(ta).toContain("உயிரியல்");
    expect(ta).toContain("வினாடி-வினா");
  });

  it("generates evaluation prompts in English and Tamil", () => {
    const en = buildEvaluationPrompt(
      "Why do leaves look green?",
      "Because chlorophyll absorbs red and blue light and reflects green.",
      ["chlorophyll", "reflects green", "absorbs red and blue"],
      "en"
    );
    expect(en).toContain("Why do leaves look green?");
    expect(en).toContain("chlorophyll");
    expect(en).toContain("Evaluate the learner's answer");

    const ta = buildEvaluationPrompt(
      "இலைகள் ஏன் பச்சையாக உள்ளன?",
      "பச்சையம் இருப்பதால்",
      ["பச்சையம்", "ஒளிச்சேர்க்கை"],
      "ta"
    );
    expect(ta).toContain("இலைகள் ஏன் பச்சையாக உள்ளன?");
    expect(ta).toContain("மாணவரின் விடையை மதிப்பிட்டு");
  });
});
