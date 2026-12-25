# PageWise – Read. Understand. Remember.

PageWise is an AI-powered, gamified social reading platform designed to help people read more books, improve comprehension and retain knowledge.

Powered by [Sarvam AI](https://docs.sarvam.ai), PageWise turns traditional reading into an interactive experience through personalised AI assistance, adaptive reading environments, knowledge-based challenges and social competition.

**Our goal:** to transform reading from a passive activity into an engaging, personalised and social experience where people don't just finish books, but understand, remember and enjoy what they read.

---

## Table of contents

1. [What PageWise does](#what-pagewise-does)
2. [Business outcomes](#business-outcomes)
3. [Key features](#key-features)
4. [Sarvam AI integration](#sarvam-ai-integration)
5. [Architecture](#architecture)
6. [Core flows](#core-flows)
7. [Tech stack](#tech-stack)
8. [Configuration](#configuration)
9. [Notes and open points](#notes-and-open-points)

---

## What PageWise does

A reader uploads a book. PageWise then:

1. **Reads the book for them.** Extracts the text (including from scans), splits it into chapters and analyses the genre.
2. **Sets the scene.** Adapts the reading interface, colours and visual atmosphere to the book's genre.
3. **Sits beside them as they read.** An AI companion explains difficult concepts, simplifies paragraphs, answers questions and summarises chapters, in the reader's own language.
4. **Checks understanding.** At the end of every chapter, the AI generates a quiz that tests comprehension, recall and critical thinking.
5. **Keeps it fun.** Readers earn XP, points, badges and achievements. Wrong answers cost lives, and lives are regained through short knowledge-based mini-games.
6. **Makes it stick.** Scheduled revision tests bring back earlier chapters, and a final book examination evaluates understanding of the whole book.
7. **Makes it social.** Readers create or join communities, invite friends, pick a common book, take on group challenges and compete on leaderboards.

---

## Business outcomes

Each outcome below lists the features that deliver it and the measures to track. These are intended outcomes and the KPIs to monitor them. No targets are set here.

| Outcome | What the product does | KPIs to track |
|---|---|---|
| **Read more books** | Personal digital library, reading progress tracking, adaptive reading themes that make each book feel distinct | Books started and completed, reading streaks |
| **Understand better** | AI reading companion, chapter summaries, simplified paragraphs, multilingual and voice assistance | Companion usage, chapter quiz scores |
| **Remember longer** | Chapter-wise assessments, final book examination, scheduled revision tests, memory retention challenges | Revision pass rate, final exam score, retention over time |
| **Stay motivated** | XP, points, badges, achievements, lives, mini-games, leaderboards | Daily and weekly active readers, return rate |
| **Read together** | Reader communities, friend invites, common-book selection, collaborative challenges, community leaderboards | Communities created, invites accepted, challenge participation |
| **Reach more readers** | AI assistance in supported Indian languages (including Tamil) while reading books in their original language, responsive on desktop and mobile | Active users by language and by device |

---

## Key features

1. **Personal digital library** – Upload, store and manage multiple books in one place, with reading progress tracking.
2. **AI reading companion** – A personalised AI assistant powered by Sarvam AI that explains difficult concepts, simplifies paragraphs, answers questions and summarises chapters.
3. **Adaptive reading themes** – AI analyses each book's genre and automatically adapts the reading interface, colours and visual atmosphere.
4. **Chapter-wise assessments** – AI generates interactive quizzes at the end of every chapter to test comprehension, recall and critical thinking.
5. **Gamified reading** – Earn XP, points, badges and achievements by reading consistently and answering questions correctly.
6. **Lives and mini-games** – Incorrect answers cost lives. Readers regain lives by playing short knowledge-based games such as memory matching, word puzzles and concept matching.
7. **Final book examination** – Complete a comprehensive assessment covering the entire book to evaluate overall understanding and knowledge retention.
8. **Memory retention challenges** – Revisit previously completed chapters through scheduled revision tests to reinforce long-term memory.
9. **Reader communities** – Create or join reading groups, invite friends, select common books and take part in collaborative reading challenges.
10. **Leaderboards and competitions** – Compare individual and community scores through weekly, monthly and global leaderboards.
11. **Multilingual AI assistance** – Interact with the AI companion in supported Indian languages, including Tamil, while reading books in their original language.
12. **Cross-platform experience** – A responsive reading experience across desktop and mobile devices.

---

## Sarvam AI integration

Sarvam AI is the primary AI provider and is core to the product. Model IDs below were checked against the [Sarvam models documentation](https://docs.sarvam.ai/api/getting-started/models). Check that page again before building, because model IDs and statuses can change.

| Product capability | Sarvam technology | Model ID | Notes |
|---|---|---|---|
| AI reading companion | Sarvam 105B Conversations | `sarvam-105b-conversations` | 32K context, no reasoning, tuned for real-time dialogue |
| Book analysis (genre, themes, chapter structure) | Sarvam 105B | `sarvam-105b` | 128K context, reasoning on (`low` by default) |
| Chapter test generation | Sarvam 105B | `sarvam-105b` | |
| Adaptive explanations | Sarvam 105B | `sarvam-105b` | |
| Document extraction / OCR | Sarvam Vision | `sarvam-vision-v1` | Document AI, 23 languages. This is the only accepted value |
| Multilingual reading (short text) | Mayura | `mayura:v1` | 11 languages (10 Indian + English), including Tamil |
| Multilingual reading (wider coverage) | Sarvam-Translate | `sarvam-translate:v1` | 23 languages (22 Indian + English), formal mode only |
| Voice companion: speech to text | Saaras | `saaras:v4` | 23 languages |
| Voice companion: text to speech | Bulbul | `bulbul:v4-flash` | 11 languages (10 Indian + English) |
| Semantic retrieval | EmbeddingGemma 2 via Token Factory | `embeddinggemma-2` | 768-dimension vectors, 8K tokens per input, `POST /v2/embeddings` |

**Points to be aware of**

- **Two Sarvam 105B variants.** Use `sarvam-105b-conversations` for the chat companion and voice. Use `sarvam-105b` for heavier work such as book analysis and test generation.
- **Embedding model.** `embeddinggemma-2` is an open-weight model hosted on Sarvam Token Factory, not a Sarvam-built model. Sarvam does not publish its language coverage, so test retrieval quality in Tamil and other target languages. It also needs task prefixes on the input text. See the [Embeddings API](https://docs.sarvam.ai/api/token-factory/embeddings-api).
- **Language coverage differs by model.** `sarvam-105b`, Mayura and Bulbul cover 11 languages. Saaras, Sarvam Vision and Sarvam-Translate cover 23. Tamil is in all of them.

---

## Architecture

The backend, database and vector store are not yet decided. They are marked `TBD`.

```mermaid
flowchart TD
    subgraph Client
        UI[Reader app: desktop and mobile web]
    end

    subgraph Backend[Backend TBD]
        API[API and business logic]
        GAME[Gamification: XP, lives, badges, leaderboards]
        SOCIAL[Communities and challenges]
        SCHED[Revision scheduler]
    end

    subgraph Storage[Storage TBD]
        DB[(Database TBD)]
        FILES[(Book file storage TBD)]
        VEC[(Vector store TBD)]
    end

    subgraph Sarvam[Sarvam AI]
        VISION[Sarvam Vision: sarvam-vision-v1]
        LLM[Sarvam 105B: sarvam-105b]
        CHAT[Sarvam 105B Conversations: sarvam-105b-conversations]
        EMB[EmbeddingGemma 2: embeddinggemma-2]
        TRANS[Mayura and Sarvam-Translate]
        STT[Saaras: saaras:v4]
        TTS[Bulbul: bulbul:v4-flash]
    end

    UI --> API
    API --> GAME
    API --> SOCIAL
    API --> SCHED
    API --> DB
    API --> FILES
    API --> VEC

    API --> VISION
    API --> LLM
    API --> CHAT
    API --> EMB
    API --> TRANS
    API --> STT
    API --> TTS
```

---

## Core flows

### 1. Upload to analysis

```mermaid
flowchart LR
    A[Reader uploads book] --> B[Sarvam Vision extracts text]
    B --> C[Split into chapters and chunks]
    C --> D[EmbeddingGemma 2 embeds chunks]
    D --> E[Store vectors]
    C --> F[Sarvam 105B analyses genre, themes and chapters]
    F --> G[Reading theme applied and library updated]
```

1. The reader uploads a book to their library.
2. **Sarvam Vision** extracts the text, including from scanned pages.
3. The text is split into chapters and chunks.
4. **EmbeddingGemma 2** embeds each chunk and the vectors are stored for retrieval.
5. **Sarvam 105B** analyses the book's genre, themes and chapter structure.
6. The genre drives the adaptive reading theme: interface, colours and atmosphere.

### 2. Chapter quiz

```mermaid
flowchart LR
    A[Chapter finished] --> B[Retrieve chapter chunks]
    B --> C[Sarvam 105B generates quiz]
    C --> D[Reader answers]
    D --> E{Correct?}
    E -- Yes --> F[Award XP and points]
    E -- No --> G[Lose a life]
    G --> H[Mini-game to regain lives]
```

1. When a chapter ends, its chunks are retrieved.
2. **Sarvam 105B** generates questions covering comprehension, recall and critical thinking.
3. Correct answers earn XP, points, badges and achievements. Incorrect answers cost a life.
4. Readers regain lives by playing knowledge-based mini-games (memory matching, word puzzles, concept matching).

Revision tests and the final book examination use the same pattern. Revision tests are scheduled over earlier chapters, and the final examination covers the whole book.

### 3. Ask the companion (retrieval)

1. The reader selects a passage or asks a question while reading.
2. The question is embedded with **EmbeddingGemma 2** and the nearest chunks are retrieved from the book.
3. **Sarvam 105B Conversations** answers using those chunks. It can explain a concept, simplify a paragraph or summarise a chapter.
4. If the reader works in another language, the answer is delivered in that language (see flow 4).

### 4. Voice and multilingual reading

1. The reader speaks a question. **Saaras** (`saaras:v4`) transcribes it.
2. If needed, **Mayura** or **Sarvam-Translate** translates between the book's language and the reader's language.
3. The companion answers as in flow 3.
4. **Bulbul** (`bulbul:v4-flash`) reads the answer aloud.

---

## Tech stack

| Layer | Choice |
|---|---|
| AI provider | Sarvam AI (see above) |
| Frontend | TBD (responsive, desktop and mobile) |
| Backend | TBD |
| Database | TBD |
| Book file storage | TBD |
| Vector store | TBD |

---

## Configuration

Authenticate to Sarvam with an API key.

- Read the key from an environment variable, for example `SARVAM_API_KEY`. Never hardcode it or commit it.
- Keep `.env` files out of version control by listing them in `.gitignore`.
- Send the key in the `api-subscription-key` header.
- Call Sarvam over HTTPS and set request timeouts.
- Bind local services to `127.0.0.1`, not `0.0.0.0`.

---

## Notes and open points

- Model IDs and statuses come from the current Sarvam documentation. Re-verify before release.
- The backend, frontend, database and vector store choices are open.
- Retrieval quality for Tamil and other Indian languages with `embeddinggemma-2` needs testing.
- Business outcome KPIs are measures to track. Targets are not defined yet.
