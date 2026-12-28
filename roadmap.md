# Readora --- Product Features & Game Design

**Tagline:** Read. Understand. Remember. Together.

Readora is an AI-powered social reading platform that makes reading
personalised, interactive and fun. Readers can upload their own books,
explore a genre-aware reading experience, learn with an AI companion,
play book-based mini-games and connect with other readers.

## 1. Accounts, onboarding and profiles

-   Sign in with Google, Apple, email/password or email OTP/magic link.
-   Optional guest mode to explore the app.
-   Create a reader profile with username, avatar and bio.
-   Select favourite genres, preferred languages and reading goals.
-   Public or private profiles.
-   Track reading history, completed books, streaks, XP and
    achievements.
-   Account settings, privacy controls and notification preferences.

## 2. Personal library and book uploads

-   Upload PDF, EPUB, TXT and DOCX books.
-   Keep each user's uploaded books in a private library.
-   Organise books into shelves and custom collections.
-   Search, sort and filter by title, author, genre, status or upload
    date.
-   Track reading position and chapter completion.
-   Bookmark pages, highlight passages and add personal notes.
-   View currently reading, want to read, completed and recently opened
    books.
-   Remove or replace uploaded books.

## 3. AI book analysis and automatic categorisation

When a book is uploaded, Readora analyses its content and automatically
generates useful metadata.

### Suggested genres and categories

-   **Fiction:** literary fiction, contemporary fiction, short stories.
-   **Science fiction:** space opera, time travel, dystopian, cyberpunk.
-   **Fantasy:** high fantasy, dark fantasy, urban fantasy, magical
    realism.
-   **Romance:** rom-com, contemporary romance, historical romance.
-   **Mystery and thriller:** detective, crime, psychological thriller,
    suspense.
-   **Horror:** gothic, supernatural, paranormal, psychological horror.
-   **Children's books:** nursery, picture books, fairy tales, early
    readers.
-   **Education:** school textbooks, exam preparation, academic texts,
    study guides.
-   **Medical and health:** anatomy, medicine, nursing, healthcare.
-   **Science and technology:** physics, chemistry, biology,
    engineering, AI.
-   **History and biography:** world history, memoirs, biographies.
-   **Self-help and personal development:** productivity, habits,
    motivation.
-   **Business and finance:** management, entrepreneurship, economics,
    finance.
-   **Philosophy and psychology:** ethics, reasoning, human behaviour.
-   **Poetry and drama:** poems, plays and literary collections.

### Analysis output

-   Primary genre and multiple secondary genres.
-   Topics, themes, keywords and subject areas.
-   Short description and suggested reading level.
-   Language and, where possible, chapter structure.
-   Suggested audience or prerequisite knowledge where appropriate.

Users can review and edit the suggested categories. Categorisation
should be based on the actual book content, not only its title or cover.

## 4. Genre-aware reading experience

The reader interface adapts to the book's category.

  Genre                   Possible visual direction
  ----------------------- -------------------------------------------
  Science fiction         Futuristic, galaxy-inspired, neon accents
  Fantasy                 Enchanted, illustrated, magical details
  Romance / rom-com       Warm, soft, floral or pastel styling
  Horror                  Gothic, atmospheric, dark styling
  Nursery / children's    Colourful, playful, illustrated
  Medical / educational   Clean, focused, structured layout
  Mystery / thriller      Suspenseful, high-contrast styling
  History                 Editorial, archival, classic styling

Reader controls: - Light, dark and automatic theme. - Genre-based theme
selected by default. - User override and per-book theme preferences. -
Adjustable font, font size, line spacing and margins. - Distraction-free
reading mode. - Responsive layout for mobile, tablet and desktop.

## 5. BookieBee --- AI reading companion

BookieBee is Readora's AI companion. Its avatar and visual styling can
change to match the selected book's genre.

Examples: - Science fiction: futuristic robotic bee. - Fantasy: magical
bee. - Horror: mysterious gothic bee. - Romance: heart-themed bee. -
Nursery: colourful, playful bee. - Medical: doctor bee. - School books:
smart bee with glasses and books.

### AI capabilities

-   Explain selected paragraphs in simpler language.
-   Answer questions grounded in the uploaded book.
-   Explain unfamiliar words, concepts and references.
-   Summarise chapters and identify key takeaways.
-   Explain characters, relationships and storylines.
-   Generate examples and analogies.
-   Translate explanations into supported languages.
-   Support text and voice conversations.
-   Ask questions to check understanding.
-   Give hints before revealing answers.

### Context and spoiler controls

-   Use the reader's selected book and current chapter as context.
-   Retrieve relevant passages from the uploaded book before answering.
-   Respect the reader's progress and avoid future-chapter spoilers by
    default.
-   Let the reader explicitly request a full-book discussion.
-   Keep each user's books, notes and reading progress private.

## 6. Professor Bee --- AI Tutor & Web-Assisted Teaching

Professor Bee is Readora's independent AI tutor agent, distinct from BookieBee. While BookieBee guides readers through their current book, Professor Bee teaches any subject, concept or curiosity from scratch, with or without an uploaded book.

### Character identity

A cute robotic bee professor with a graduation cap, tiny holographic globe, glowing cyber wings and a magical teaching book. Intelligent, friendly, curious and encouraging.

### Key capabilities

-   **Web-assisted research:** Uses Sarvam 105B tool calling with real-time web search to find current discoveries, historical context and authoritative references.
-   **Multi-stage Socratic pedagogy:** Teaches topics in structured, digestible stages rather than dumping long answers:
    1. *Concept Intro:* Intuitive, everyday explanation.
    2. *Real-world Analogy:* Memorable metaphor.
    3. *Technical Breakdown:* Exact mechanisms and principles.
    4. *Example / Diagram:* Concrete step-by-step walkthrough.
    5. *Knowledge Check:* Reflection question testing intuition.
    6. *Quiz & Challenge:* Interactive multiple-choice or open-ended exercise.
    7. *Verified Sources:* Clickable external source citations.
-   **Proficiency adaptation:** Tailors explanations and questions for beginner, intermediate and advanced learners.
-   **Bilingual teaching:** Full conversational teaching and voice in English and Tamil.
-   **Citation integrity:** Clearly cites real retrieved sources with domain badges and never hallucinates references.

### The four tutor modes

1.  **Teach me anything:** Explore any subject, science, math, history, programming or general knowledge from zero.
2.  **Teach from my book:** Combines selected book chapters with live external research while strictly respecting spoiler boundaries.
3.  **Research a topic:** Deep exploration of recent discoveries, multi-perspective analysis and verifiable references.
4.  **Voice classroom:** Live hands-free spoken classroom powered by Sarvam Saaras speech recognition and Bulbul natural voice synthesis.

## 7. Interactive learning tools

-   Chapter summaries and key takeaways.
-   AI-generated chapter quizzes.
-   Multiple-choice, true/false and fill-in-the-blank questions.
-   Comprehension, recall, application and critical-thinking questions.
-   Vocabulary builder and saved word lists.
-   Flashcards for concepts, terms and characters.
-   Personal notes and highlighted passages.
-   Chapter and full-book assessments.
-   Revision suggestions and spaced repetition.
-   Difficulty that adapts to the reader's performance.

For medical and other high-stakes educational content, clearly
distinguish book-based learning from professional advice.

## 8. Gamification: lives, XP, streaks and achievements

-   A configurable starting number of hearts/lives.
-   XP for reading sessions, chapter completion, quizzes and games.
-   Daily and weekly reading streaks.
-   Daily missions and reading goals.
-   Levels and achievement badges.
-   Rewards for learning progress, not just time spent in the app.
-   Optional reminders and streak-rest features.

**Important:** Running out of lives must not lock the reader out of
their book. Lives should affect optional quizzes, challenges or bonus
activities---not access to reading.

## 9. Mini-games and life recovery

When a reader runs out of lives, offer short games that let them earn
lives or bonus XP. Questions and puzzles can be generated from the
current book, chapter or selected difficulty.

### Game 1 --- Memory Match

Flip cards and find matching pairs.

Possible pairs: - Character and description. - Word and definition. -
Concept and explanation. - Term and example. - Event and consequence.

### Game 2 --- Guess the Word

Guess a word using clues, a definition, a sentence with a missing word
or a limited number of letters.

Possible modes: - Reveal one clue at a time. - Guess from a word
length. - Guess the vocabulary word from the current chapter. -
Genre-themed word guessing.

### Game 3 --- Guess the Number

Solve a number-based question by estimating or narrowing down the
answer.

Possible prompts: - Guess a number from clues. - Find the missing number
in a sequence. - Estimate a value based on a passage or problem. -
Answer a book-related numerical fact where the source provides the
answer.

Use hints such as "higher" or "lower" and a limited number of attempts.

### Game 4 --- Guess the Equation

Identify, complete or solve an equation.

Possible modes: - Fill in a missing number or operator. - Choose the
correct equation for a word problem. - Rearrange a simple equation. -
Match an equation to its answer. - Progress from easy arithmetic to more
advanced equations.

This game is especially useful for school, mathematics, science and
engineering books.

### Game 5 --- Word Builder

Give the player a set of letters and ask them to form as many valid
words as possible.

Possible rules: - Set a timer or move limit. - Require a minimum word
length. - Award extra points for longer or less common words. - Offer a
target word as a bonus challenge. - Use vocabulary from the uploaded
book where appropriate.

### Game 6 --- Word Ladder

Transform one word into another by changing one letter at a time. Every
intermediate step must be a valid word.

Example:

**JAIL → MAIL → MAIN → MANE → HOME**

The exact puzzle should be validated so every step changes only one
letter and every intermediate word is accepted by the chosen dictionary.
The example above is illustrative; a puzzle generator should verify each
ladder before showing it.

### Additional mini-game ideas

-   **Quick Quiz:** Answer a short set of questions from the current
    chapter.
-   **Concept Match:** Match terms with definitions or examples.
-   **Spot the Mistake:** Find the incorrect statement in a short
    explanation.
-   **Complete the Sentence:** Fill missing words in a book-related
    sentence.
-   **Character Match:** Match characters with their traits or actions.
-   **Sequence Builder:** Put story events or process steps in the
    correct order.

### Rewards and fairness

-   Award a life for completing a game or reaching a target score.
-   Set reasonable daily recovery limits.
-   Give partial XP for attempts and bonus XP for strong performance.
-   Offer hints and accessible difficulty levels.
-   Avoid making recovery dependent on paid purchases.
-   Keep puzzles relevant to the user's book and learning level.
-   Validate generated answers and puzzles before presenting them.

## 10. Community reading and social features

-   Create public and private reading groups.
-   Invite friends using shareable links or usernames.
-   Start group reading challenges with shared goals.
-   Read the same book with friends.
-   Set chapter milestones and target dates.
-   Create chapter-specific discussion threads.
-   Share quotes, highlights, reviews and reading updates.
-   Comment, react and follow other readers.
-   Discover communities by genre, language or interest.
-   Moderate groups and report inappropriate content.

### Spoiler-safe discussions

-   Tag posts and discussions with the relevant chapter.
-   Let readers hide discussions beyond their current chapter.
-   Show spoiler warnings before revealing marked content.
-   Give group organisers controls over reading schedules and discussion
    access.

## 11. Leaderboards and challenges

-   Friends leaderboard.
-   Community leaderboard.
-   Weekly and monthly leaderboard.
-   Reading streak leaderboard.
-   Quiz and mini-game leaderboard.
-   Group reading challenge rankings.
-   Optional seasonal events and themed challenges.

Use fair scoring that rewards meaningful reading, learning and
participation. Avoid rewarding page-turning speed alone.

## 12. Audio, voice and podcast mode

-   Listen to chapter text using available text-to-speech voices.
-   Ask BookieBee questions by voice.
-   Hear chapter summaries and explanations.
-   Generate podcast-style discussions about a book or topic.
-   Offer listening controls such as pause, resume and playback speed.
-   Support languages and voices available from the configured speech
    services.

A multi-speaker downloadable podcast may require generating a
conversation script, synthesising each speaker separately and combining
the audio.

## 13. Reading insights and recommendations

-   Total reading time and reading activity.
-   Books started, completed and abandoned.
-   Chapters and pages completed.
-   Reading streak history.
-   Quiz accuracy and topic-level performance.
-   Vocabulary learned.
-   Strengths and topics to revisit.
-   Weekly and monthly reading reports.
-   Recommendations based on declared interests and reading history.
-   Suggested next reading goals.

## 14. Main app navigation

Primary navigation:

1.  **Home:** Continue reading, daily goal, recent activity and
    recommendations.
2.  **My Library:** Uploaded books, shelves, categories and reading
    status.
3.  **Community:** Groups, reading rooms, discussions, friends and challenges.
4.  **Leaderboard:** Rankings, achievements and competitions.
5.  **Tutor:** Professor Bee AI Tutor with web-assisted learning, 4 modes and voice classroom.
6.  **Practise:** Flashcards, mental model cards and spaced recall.
7.  **Games:** Arcade mini-games to recover lives and earn bonus XP.
8.  **Profile & Settings:** Reading stats, avatar customisation and preferences.

BookieBee is accessible directly from the reader screen for in-book questions.

## 15. Suggested end-to-end user journey

1.  User creates an account and selects reading interests.
2.  User uploads a PDF, EPUB, TXT or DOCX book.
3.  Readora extracts the content and analyses the book.
4.  AI assigns genres, topics, reading level and a description.
5.  Readora applies a matching reader theme and BookieBee avatar.
6.  User reads and asks BookieBee questions about the current chapter.
7.  User completes chapter activities, quizzes and flashcards.
8.  User earns XP, maintains streaks and collects achievements.
9.  If lives run out, the user can play a mini-game to recover lives.
10. User joins a reading group, discusses chapters and joins challenges.
11. User reviews reading insights and continues to the next book.
12. User opens Tutor to learn new concepts or research topics with Professor Bee.

## 16. Recommended implementation phases

### Phase 1 --- Hackathon MVP

-   Authentication and reader profiles.
-   Book upload and private library.
-   Text extraction and chapter detection.
-   AI genre and topic categorisation.
-   Genre-based reader themes.
-   BookieBee avatar variations.
-   Book-aware AI chat and chapter summaries.
-   Chapter quizzes.
-   Basic XP, lives and streaks.
-   Three polished mini-games: Memory Match, Guess the Word and Word
    Ladder.

### Phase 2 --- Social reading

-   Friends and reader profiles.
-   Public and private communities.
-   Group reading challenges.
-   Chapter discussions and spoiler controls.
-   Leaderboards and achievements.
-   More mini-games, including Guess the Number, Guess the Equation and
    Word Builder.

### Phase 3 --- Advanced AI and personalisation

-   Voice-enabled BookieBee.
-   Professor Bee --- AI Tutor with web-assisted tool calling and 4 modes.
-   Bilingual Voice Classroom with Sarvam Saaras STT and Bulbul TTS.
-   Podcast mode with dual-host discussions.
-   Mental model cards and cross-book concept linking.
-   Flashcards and spaced repetition recall.
-   Advanced reading insights and quiz strengths.
-   Personalised recommendations.
-   Adaptive quizzes and game generation.

## 17. Product principles

-   **Reader-first:** Never block access to a user's book because they
    ran out of lives.
-   **Grounded AI:** Answers about a book should be supported by its
    uploaded content.
-   **Privacy:** A user's uploaded books, notes and progress are private
    by default.
-   **Spoiler-aware:** Respect the reader's current chapter.
-   **Accessible:** Support readable typography, keyboard navigation and
    adjustable difficulty.
-   **Fair gamification:** Reward consistency and understanding, not
    compulsive usage.
-   **User control:** Allow readers to change genres, themes, avatars
    and goals when AI suggestions are wrong.

## Readora's signature combination

The strongest product identity comes from bringing these features
together:

1.  **Genre-aware reading:** The reading interface adapts to the book.
2.  **Living AI companion:** BookieBee changes its look and helps with
    the actual book.
3.  **Play to recover:** Readers earn lives through book-related puzzles
    and games.
4.  **Social reading:** Friends and communities make reading a shared
    activity.
5.  **Read, learn and remember:** Chapters become summaries, quizzes,
    flashcards and audio discussions.

**Readora is more than an e-book reader. It is a personalised reading,
learning and community experience.**
