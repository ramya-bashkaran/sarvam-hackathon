<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.png">
    <img src="docs/images/banner-light.png" alt="Readora. Read. Understand. Remember. Together. Nine bees stand in a row, each dressed for a different kind of book." width="100%">
  </picture>
</p>

<h3 align="center"><a href="https://sarvam-hackathon-five.vercel.app">Try it live</a></h3>

<p align="center">No sign-up needed. Four free classics are ready to open.<br>Built on <a href="https://docs.sarvam.ai">Sarvam AI</a>, in English and Tamil, for the "Read More Books" track of the Sarvam Year-End Hackathon.</p>

<!-- When the demo video is ready, add its link under "Try it live". -->

<p align="center">
  <img src="docs/images/demo.gif" alt="A reader opens The Selfish Giant, asks BookieBee about a passage, talks about the chapter by typing, and keeps a card called Sharing Brings Warmth Back." width="760">
</p>

<p align="center"><sub>The answers and the card above came from Sarvam, on the live site.</sub></p>

## Why Readora

We forget most of what we read. A summary doesn't help much, because somebody else did the thinking.

In Readora you finish a chapter and talk it through with **BookieBee**, a bee who has read it too. The conversation becomes a **mental model card**: the idea, when to use it, when it fails, and an example from your own life. Later, BookieBee describes a real situation and asks which of your cards fits.

When you want to learn something new from scratch or explore beyond a book, meet **Professor Bee** — an independent robotic AI tutor with web-assisted research and a spoken bilingual classroom.

## What you can do

<table>
  <tr>
    <td width="33%" align="center"><img src="docs/images/screen-read.png" alt="The first page of The Selfish Giant, with a rainbow and a bee in a party hat" width="230"></td>
    <td width="33%" align="center"><img src="docs/images/screen-listen.png" alt="A podcast player. BookieBee and an owl called Kavi talk about the chapter, with a transcript below" width="230"></td>
    <td width="33%" align="center"><img src="docs/images/screen-ask.png" alt="BookieBee explains why the garden stays cold, with small links to the lines in the book" width="230"></td>
  </tr>
  <tr>
    <td valign="top"><b>Read</b><br>Bring a PDF, EPUB, TXT or DOCX, photograph a printed page, or pick a free classic.</td>
    <td valign="top"><b>Listen first</b><br>A short podcast sets up the chapter without spoilers, and leaves you with a question.</td>
    <td valign="top"><b>Ask</b><br>Explain, simplify or translate any passage. Answers link to the lines they came from.</td>
  </tr>
  <tr>
    <td align="center"><img src="docs/images/screen-card.png" alt="A card called Sharing Brings Warmth Back, with when to use it, when it doesn't work, the reader's own example and what they will do" width="230"></td>
    <td align="center"><img src="docs/images/screen-quiz.png" alt="A quiz question answered wrongly. One of five hearts is empty, the right answer is shown, and a note explains why" width="230"></td>
    <td align="center"><img src="docs/images/screen-group.png" alt="A reading group. Asha and Kavin are on chapter 3 of 5, and Meera is on chapter 2" width="230"></td>
  </tr>
  <tr>
    <td valign="top"><b>Talk and keep</b><br>Speak with BookieBee or type. You edit the card before it is saved.</td>
    <td valign="top"><b>Practise and play</b><br>A wrong answer costs a life. Win it back in one of six small games. Reading never stops.</td>
    <td valign="top"><b>Read together</b><br>Share one book and a plan. Each chapter's discussion stays hidden until you get there.</td>
  </tr>
</table>

There is more inside: cards and words that come back after 1, 3, 7 and 21 days, streaks, eight badges, weekly rankings, a weekly reading report, and a suggestion for your next book.

## Professor Bee — AI Tutor & Web-Assisted Teaching

Professor Bee is Readora's AI tutor with a graduation cap, tiny holographic globe, glowing cyber wings and a magical teaching book. It teaches any concept, subject or book chapter from zero using Sarvam AI and server-side web research.

- **Four learning modes:**
  1. *Teach me anything:* General concepts, science, math, history and programming across beginner, intermediate and advanced levels.
  2. *Teach from my book:* Deepen reading with live external research while strictly respecting chapter spoiler boundaries.
  3. *Research a topic:* Explore current discoveries, multi-perspective insights and verifiable web citations.
  4. *Voice classroom:* Talk with Professor Bee hands-free in English and Tamil with live audio waveforms.
- **7-stage Socratic learning journey:** Concept Intro → Real-world Analogy → Technical Breakdown → Concrete Example / Diagram → Knowledge Check → Quiz & Challenge → Verified Sources.
- **Source citations:** Cites real retrieved web references with domain badges and never invents sources.

## Eight genres, eight looks

Sarvam works out the genre of a book you add. The colours, the lettering and the bee change to match, and you can always pick another look.

<img src="docs/images/genres.png" alt="The same chapter heading in eight styles: science fiction, fantasy, romance, horror, children's, study and health, mystery and thriller, and history" width="100%">

## Built on Sarvam

Every AI feature in Readora runs on Sarvam.

| What the reader sees | Sarvam product | Where to look |
|---|---|---|
| Talking out loud with BookieBee | Voice Agents | [`components/talk/useVoice.ts`](components/talk/useVoice.ts), [setup](docs/voice-agent.md) |
| BookieBee on WhatsApp, by text or voice note | Chat, `saaras:v4` and `bulbul:v4-flash`, through Twilio | [`lib/whatsapp`](lib/whatsapp), [setup](docs/whatsapp.md) |
| Chat, and talking by typing | `sarvam-105b-conversations` | [`lib/bee`](lib/bee), [`lib/talk`](lib/talk) |
| Professor Bee AI Tutor reasoning & web tool calling | `sarvam-105b` | [`lib/tutor`](lib/tutor), [`app/api/tutor`](app/api/tutor), [`components/tutor`](components/tutor) |
| Professor Bee Voice Classroom (STT & TTS) | `saaras:v4` and `bulbul:v4-flash` | [`app/api/tutor/voice`](app/api/tutor/voice), [`components/tutor/VoiceClassroom.tsx`](components/tutor/VoiceClassroom.tsx) |
| Genre, summaries, cards, quizzes, word games, recall, podcast scripts, avatar suggestions | `sarvam-105b` | [`lib/cards`](lib/cards), [`lib/quiz`](lib/quiz), [`lib/podcast`](lib/podcast) |
| Reading jumbled PDFs, scans and photos of pages | Document AI | [`lib/sarvam/documents.ts`](lib/sarvam/documents.ts) |
| The two podcast voices, and books read aloud | `bulbul:v4-flash` | [`lib/sarvam/speech.ts`](lib/sarvam/speech.ts) |
| "Say it": answering by voice | `saaras:v4` | [`lib/sarvam/listen.ts`](lib/sarvam/listen.ts) |
| Spoken notes, tidied up | Dictate | [`lib/sarvam/dictate.ts`](lib/sarvam/dictate.ts) |
| Books read aloud in a voice you love | Instant voice cloning | [`lib/sarvam/voices.ts`](lib/sarvam/voices.ts) |
| Translating a passage, and reading side by side | `mayura:v1` and Transliterate | [`lib/sarvam/translate.ts`](lib/sarvam/translate.ts) |
| Paper that follows the mood of a scene, and marking "Explain it back" | `sarvam-prism`, the Decisions API | [`lib/sarvam/decide.ts`](lib/sarvam/decide.ts) |
| Finding a passage by what it means | `embeddinggemma-2` | [`lib/sarvam/embed.ts`](lib/sarvam/embed.ts) |

We don't trust the model blindly. Code checks every quiz question before a reader sees it, and Sarvam Prism takes the quiz too, so questions it answers differently are left out. If the first passages don't answer a question, BookieBee searches the book again. The server leaves out later chapters to avoid spoilers, and BookieBee says so when the book doesn't have the answer.

## How it works

```mermaid
flowchart LR
    A[Read a chapter] --> B[Ask BookieBee]
    B --> C[Talk it through]
    C --> D[Keep a card]
    D --> E[Quiz and games]
    E --> F[Recall it later]
    F --> A
```

```mermaid
flowchart LR
    Reader["Reader's browser<br>reads PDF, EPUB, TXT and DOCX"] --> App["Readora on Vercel<br>Next.js and TypeScript"]
    App --> DB[("Supabase<br>sign-in, Postgres, audio")]
    App --> Sarvam["Sarvam AI<br>chat, documents, speech, translation"]
    Reader <-->|"live voice"| Voice["Sarvam Voice Agents"]
    App -->|"adds the key"| Voice
```

- **Your book stays yours.** The file is opened in your browser, and only its text is saved. Other readers can't see a book you add. Pictures of pages go to Sarvam only if you agree.
- **Fair scores.** The database works out XP, lives and streaks. The browser never sets them.
- **Nothing is paid for twice.** Quizzes, summaries and audio are saved after the first time.

## Run it yourself

You need Node.js 22 or newer, a [Supabase](https://supabase.com) project and a [Sarvam](https://docs.sarvam.ai) key.

1. Install the packages with `npm install`.
2. Copy `.env.example` to `.env.local` and fill it in. Keep that file private.
3. In Supabase, turn on anonymous sign-ins. Then create the tables with `npx supabase db push --db-url "$DATABASE_URL"`, using the connection string from your Supabase project.
4. Add the free classics: `node supabase/ready-books/sql.mjs | psql "$DATABASE_URL"`
5. Start with `npm run dev` and open http://127.0.0.1:3000.

Voice needs one more step, in [`docs/voice-agent.md`](docs/voice-agent.md). WhatsApp needs [`docs/whatsapp.md`](docs/whatsapp.md). Everything else works without them.

| Command | What it checks |
|---|---|
| `npm test` | Book reading, quizzes, games, cards, recall and groups |
| `npm run typecheck` and `npm run lint` | Types and code style |
| `npm run test:db` | That one reader can't see another's books |

## What's next

- Sign-in with Apple
- Reminders to read, and to go back to a card
- Podcasts you can download
- Seasonal reading events
- More Indian languages, each checked by a fluent speaker first

## Team and thanks

Built by [@ramya-bashkaran](https://github.com/ramya-bashkaran) and [@shankartce](https://github.com/shankartce).

The free classics are out of copyright. Thank you to [Project Madurai](https://www.projectmadurai.org/) for the Thirukkural, and to [Project Gutenberg](https://www.gutenberg.org/) for Sherlock Holmes, The Happy Prince and As a Man Thinketh. Our notes on each text are in [`supabase/ready-books`](supabase/ready-books/README.md).
