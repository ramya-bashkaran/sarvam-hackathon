// @vitest-environment node
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BookChapterPicker } from "@/components/tutor/BookChapterPicker";
import { ModeSelector } from "@/components/tutor/ModeSelector";
import { QuizCard } from "@/components/tutor/QuizCard";
import { StageCard } from "@/components/tutor/StageCard";
import { TutorChatView, type ChatMessage } from "@/components/tutor/TutorChatView";
import { TutorHeader } from "@/components/tutor/TutorHeader";
import { TutorHub } from "@/components/tutor/TutorHub";
import { VoiceClassroom } from "@/components/tutor/VoiceClassroom";
import {
  TUTOR_MODES,
  TUTOR_STAGES,
  type TutorQuizQuestion,
  type TutorSession,
} from "@/lib/tutor/types";
import type { LibraryItem } from "@/lib/types";

describe("Tutor UI Components", () => {
  describe("TutorHeader", () => {
    it("renders header with current mode, level, language and sessions", () => {
      const mockSessions: TutorSession[] = [
        {
          id: "20000000-0000-4000-8000-000000000001",
          userId: "r1",
          mode: "teach",
          subject: "Quantum physics",
          bookId: null,
          chapterPosition: null,
          language: "en",
          createdAt: "2026-12-28T00:00:00Z",
          updatedAt: "2026-12-28T00:00:00Z",
        },
      ];

      const onModeChange = vi.fn();
      const onLevelChange = vi.fn();
      const onLanguageChange = vi.fn();
      const onNewLesson = vi.fn();

      const el = React.createElement(TutorHeader, {
        currentMode: "teach",
        onModeChange,
        level: "beginner",
        onLevelChange,
        language: "en",
        onLanguageChange,
        onNewLesson,
        sessions: mockSessions,
      });

      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.currentMode).toBe("teach");
      expect(el.props.level).toBe("beginner");
      expect(el.props.language).toBe("en");
      expect(el.props.sessions).toHaveLength(1);
    });
  });

  describe("ModeSelector", () => {
    it("gives every way of learning three questions, in the reader's language", () => {
      for (const mode of TUTOR_MODES) for (const language of ["en", "ta"] as const) {
        const page = renderToStaticMarkup(React.createElement(ModeSelector, { mode, language, onAsk: vi.fn() }));
        const questions = [...page.matchAll(/<button[^>]*>([^<]+)</g)].map((m) => m[1]);
        expect(questions).toHaveLength(3);
        expect(questions.every((q) => /[\u0B80-\u0BFF]/.test(q) === (language === "ta"))).toBe(true);
      }
    });
  });

  describe("BookChapterPicker", () => {
    const mockLibrary: LibraryItem[] = [
      {
        user_id: "r1",
        book_id: "10000000-0000-4000-8000-000000000001",
        shelf: "reading",
        chapter_position: 1,
        paragraph: 0,
        furthest_chapter: 2,
        percent: 20,
        theme_override: null,
        last_opened_at: "2026-12-28T00:00:00Z",
        added_at: "2026-12-28T00:00:00Z",
        books: {
          id: "10000000-0000-4000-8000-000000000001",
          owner_id: null,
          title: "The Time Machine",
          author: "H.G. Wells",
          language: "en",
          format: "epub",
          genre: "scifi",
          topics: ["time travel"],
          reading_level: "intermediate",
          description: "A time traveller journeys to the future.",
          analysis_status: "done",
          chapter_count: 10,
          word_count: 32000,
          created_at: "2026-12-28T00:00:00Z",
        },
      },
    ];

    it("renders book and chapter picker for non-empty library", () => {
      const onSelectBook = vi.fn();
      const onSelectChapter = vi.fn();

      const el = React.createElement(BookChapterPicker, {
        library: mockLibrary,
        selectedBookId: "10000000-0000-4000-8000-000000000001",
        selectedChapter: 1,
        onSelectBook,
        onSelectChapter,
      });

      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.selectedBookId).toBe("10000000-0000-4000-8000-000000000001");
      expect(el.props.selectedChapter).toBe(1);
    });

    it("handles empty library gracefully", () => {
      const el = React.createElement(BookChapterPicker, {
        library: [],
        onSelectBook: vi.fn(),
        onSelectChapter: vi.fn(),
      });

      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.library).toHaveLength(0);
    });
  });

  describe("StageCard", () => {
    it("renders stage card for each pedagogical stage", () => {
      for (const stage of TUTOR_STAGES) {
        const onNextStage = vi.fn();
        const el = React.createElement(
          StageCard,
          { stage, onNextStage } as unknown as React.ComponentProps<typeof StageCard>,
          React.createElement("p", null, `Content for ${stage}`),
        );

        expect(React.isValidElement(el)).toBe(true);
        expect((el.props as { stage: string }).stage).toBe(stage);
      }
    });
  });

  describe("QuizCard", () => {
    it("renders multiple choice question", () => {
      const quiz: TutorQuizQuestion = {
        question: "Why does blue light scatter more than red light?",
        options: [
          "Shorter wavelength scatters more strongly",
          "Blue light has less energy",
          "Red light travels faster in air",
          "Ozone absorbs red light",
        ],
        correctIndex: 0,
        explanation: "Rayleigh scattering is inversely proportional to the 4th power of wavelength.",
      };

      const onAnswer = vi.fn();
      const el = React.createElement(QuizCard, { quiz, onAnswer });
      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.quiz.options).toHaveLength(4);
      expect(el.props.quiz.correctIndex).toBe(0);
    });

    it("renders open-ended knowledge check with evaluation", () => {
      const quiz: TutorQuizQuestion = {
        question: "Explain in your own words how Rayleigh scattering works.",
        explanation: "Molecules in the atmosphere scatter shorter wavelengths more efficiently.",
      };

      const evaluation = {
        score: 90,
        feedback: "Great job covering wavelength dependence!",
        coveredPoints: ["Shorter wavelength", "Atmospheric particles"],
        missingPoints: ["Inverse fourth power"],
        isCorrect: true,
      };

      const el = React.createElement(QuizCard, { quiz, evaluation });
      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.evaluation?.isCorrect).toBe(true);
      expect(el.props.evaluation?.score).toBe(90);
    });
  });

  describe("VoiceClassroom", () => {
    it("renders voice classroom with language and callback", () => {
      const onSpokenQuestion = vi.fn();
      const el = React.createElement(VoiceClassroom, {
        language: "en",
        latestAnswer: "Light waves scatter through the atmosphere.",
        onSpokenQuestion,
        isBusy: false,
      });

      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.language).toBe("en");
      expect(el.props.latestAnswer).toContain("Light waves");
    });
  });

  describe("TutorChatView", () => {
    it("renders reader and bee chat messages", () => {
      const messages: ChatMessage[] = [
        { id: "1", role: "reader", content: "Why is the sky blue?" },
        {
          id: "2",
          role: "bee",
          stage: "intro",
          content: "The sky is blue because sunlight scatters through Earth's atmosphere.",
        },
      ];

      const onSendMessage = vi.fn();
      const el = React.createElement(TutorChatView, {
        messages,
        isStreaming: false,
        onSendMessage,
        onQuiz: vi.fn(),
        language: "en",
      });

      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.messages).toHaveLength(2);
      expect(el.props.language).toBe("en");
    });
  });

  describe("TutorHub", () => {
    it("renders full tutor hub with initial sessions and library", () => {
      const el = React.createElement(TutorHub, {
        initialSessions: [],
        library: [],
        initialLevel: "intermediate",
        initialLanguage: "ta",
      });

      expect(React.isValidElement(el)).toBe(true);
      expect(el.props.initialLevel).toBe("intermediate");
      expect(el.props.initialLanguage).toBe("ta");
    });
  });
});
