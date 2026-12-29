// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  getNextStage,
  getPreviousStage,
  TUTOR_LANGUAGES,
  TUTOR_LEVELS,
  TUTOR_MODE_INFO,
  TUTOR_MODES,
  TUTOR_ROLES,
  TUTOR_STAGE_INFO,
  TUTOR_STAGES,
  tutorQuizEvaluationSchema,
  tutorQuizQuestionSchema,
  tutorRequestSchema,
  tutorSourceSchema,
} from "@/lib/tutor/types";

describe("Tutor Constants and Metadata", () => {
  it("defines all 4 learning modes with metadata", () => {
    expect(TUTOR_MODES).toEqual(["teach", "book", "research", "voice"]);
    for (const mode of TUTOR_MODES) {
      expect(TUTOR_MODE_INFO[mode]).toBeDefined();
      expect(TUTOR_MODE_INFO[mode].title.length).toBeGreaterThan(0);
      expect(TUTOR_MODE_INFO[mode].description.length).toBeGreaterThan(0);
    }
  });

  it("defines all 7 learning journey stages in pedagogical order", () => {
    expect(TUTOR_STAGES).toEqual([
      "intro",
      "analogy",
      "depth",
      "example",
      "check",
      "quiz",
      "sources",
    ]);
    for (let i = 0; i < TUTOR_STAGES.length; i++) {
      const stage = TUTOR_STAGES[i];
      expect(TUTOR_STAGE_INFO[stage]).toBeDefined();
      expect(TUTOR_STAGE_INFO[stage].step).toBe(i + 1);
      expect(TUTOR_STAGE_INFO[stage].title.length).toBeGreaterThan(0);
    }
  });

  it("navigates through 7 stages with getNextStage and getPreviousStage", () => {
    expect(getNextStage("intro")).toBe("analogy");
    expect(getNextStage("analogy")).toBe("depth");
    expect(getNextStage("depth")).toBe("example");
    expect(getNextStage("example")).toBe("check");
    expect(getNextStage("check")).toBe("quiz");
    expect(getNextStage("quiz")).toBe("sources");
    expect(getNextStage("sources")).toBeNull();

    expect(getPreviousStage("sources")).toBe("quiz");
    expect(getPreviousStage("quiz")).toBe("check");
    expect(getPreviousStage("check")).toBe("example");
    expect(getPreviousStage("example")).toBe("depth");
    expect(getPreviousStage("depth")).toBe("analogy");
    expect(getPreviousStage("analogy")).toBe("intro");
    expect(getPreviousStage("intro")).toBeNull();
  });

  it("defines supported levels, languages, and roles", () => {
    expect(TUTOR_LEVELS).toEqual(["beginner", "intermediate", "advanced"]);
    expect(TUTOR_LANGUAGES).toEqual(["en", "ta", "hi", "te", "kn"]);
    expect(TUTOR_ROLES).toEqual(["reader", "bee"]);
  });
});

describe("Tutor Zod Schemas", () => {
  it("validates valid tutor source", () => {
    const valid = {
      title: "Quantum Mechanics - Stanford Encyclopedia",
      url: "https://plato.stanford.edu/entries/qm/",
      snippet: "Overview of quantum mechanics principles.",
    };
    expect(tutorSourceSchema.parse(valid)).toEqual(valid);
  });

  it("rejects invalid tutor source", () => {
    expect(() => tutorSourceSchema.parse({ title: "", url: "not-a-url" })).toThrow();
  });

  it("validates quiz question and evaluation schemas", () => {
    const quiz = {
      question: "What is the primary carrier of the electromagnetic force?",
      options: ["Gluon", "Photon", "W Boson", "Graviton"],
      correctIndex: 1,
      explanation: "Photons mediate the electromagnetic interaction.",
    };
    expect(tutorQuizQuestionSchema.parse(quiz)).toMatchObject(quiz);

    const evaluation = {
      score: 95,
      feedback: "Excellent understanding of photon gauge bosons!",
      coveredPoints: ["photons", "electromagnetism"],
      missingPoints: [],
      isCorrect: true,
    };
    expect(tutorQuizEvaluationSchema.parse(evaluation)).toEqual(evaluation);
  });

  it("validates valid tutor requests for general teach mode", () => {
    const req = tutorRequestSchema.parse({
      mode: "teach",
      subject: "Photosynthesis",
      message: "Explain the light-dependent reactions.",
    });
    expect(req.mode).toBe("teach");
    expect(req.subject).toBe("Photosynthesis");
    expect(req.language).toBe("en");
    expect(req.level).toBe("beginner");
  });

  it("requires bookId when mode is book", () => {
    const validBookReq = {
      mode: "book" as const,
      subject: "Hamlet's Soliloquy",
      bookId: "123e4567-e89b-12d3-a456-426614174000",
      chapterPosition: 3,
    };
    expect(tutorRequestSchema.parse(validBookReq)).toMatchObject(validBookReq);

    const invalidBookReq = {
      mode: "book" as const,
      subject: "Hamlet's Soliloquy",
    };
    expect(() => tutorRequestSchema.parse(invalidBookReq)).toThrow(
      /bookId is required when mode is 'book'/
    );
  });
});
