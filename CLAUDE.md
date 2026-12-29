# Readora

**Read. Understand. Remember. Together.**

Readora is a social reading app. Readers upload a book, read it in a setting that matches its genre, talk about it with BookieBee, and keep the ideas.
It is an entry for the "Read More Books" track of the Sarvam Year-End Hackathon.
The track brief: build something that helps people read more and remember it.

`roadmap.md` is the full feature blueprint. This file decides scope, order and rules. Where files disagree, this one wins, then `roadmap.md`, then `README.md`.

## The one thing to remember

You finish a chapter, talk it through with BookieBee in Tamil or English, and the conversation becomes a mental model card.
When time is short, polish this first.

## Deadline and judging

- Building ends at 11:59 PM IST on Dec 29, 2026.
- Judges are 90% of the score. They look at whether it works and how central Sarvam is.
- The leaderboard is 10%. Points include each Sarvam product used in public code, daily commits, Indian languages, a live link, a demo video and a README.

These points come from search results for the official FAQ. Confirm them on Discord.

## Main flow

1. **Upload** a PDF, EPUB, TXT or DOCX, photograph pages of a printed book, or pick a ready book.
2. **Settle in.** Readora suggests a genre, then applies a matching theme and bee.
3. **Listen** to a short two-host podcast about the chapter. It avoids spoilers and ends with a question to carry into the reading.
4. **Read,** and ask BookieBee about any passage.
5. **Talk.** After the chapter, BookieBee opens with that question and follows up once or twice.
6. **Keep** a mental model card, once the reader has edited and approved it.
7. **Practise** by explaining the chapter back, with quizzes and with flashcards. Lives lost there are won back in games.
8. **Share** progress and cards with a reading group.
9. **Return.** Later, BookieBee describes a real situation and asks which card applies.

Beginners get small goals and simple questions. Experienced readers get harder questions and links between books. Readers can switch.

## Scope: all three phases

Build the first version of everything, then improve. Ask the team before dropping a feature.

| Phase | Feature | First version |
|---|---|---|
| 1 | Accounts and library | Email and password, Google, or guest. Four formats, shelves, search |
| 1 | Try it in a minute | A button on the first screen. It opens The Selfish Giant as a guest, with four steps: listen, talk, keep a card, use it. Its audio, notes and quiz are made ahead and shared |
| 1 | Page reading | Sarvam reads jumbled pages, scanned books and photos of printed pages |
| 1 | Reader | Turning pages or scrolling, position, bookmarks, highlights, notes, text settings |
| 1 | Avatar | Drawn from 11 choices. Sarvam can suggest them from a description, and the reader can change each one |
| 1 | Genre themes and bee | Eight looks plus a default, one bee outfit each. The paper shifts with the mood of each scene |
| 1 | BookieBee by text | Ask, explain, simplify, summarise, translate. It searches the book again when its first passages don't have the answer. "Go deeper" thinks for longer |
| 1 | BookieBee on WhatsApp | Questions about the book being read, by text or voice note. It only replies, never writes first |
| 1 | Quizzes | Five questions per chapter, three question types |
| 1 | Explain it back | The reader puts the chapter in their own words and sees which ideas came across. No lives |
| 1 | Search by meaning | "The part where he forgives his friend" finds passages, notes and cards, in one book or all of them. Never past the reader's chapter |
| 1 | Side by side | The open page in Tamil or English, or Tamil in English letters. Made only when asked |
| 1 | XP, lives, streaks | One set of rules in code, with tests |
| 1 | Games | Memory Match, Guess the Word, Word Ladder |
| 2 | Community | Follow readers, public and private groups, invite links, report button |
| 2 | Group challenges | One shared book, chapter milestones, a target date |
| 2 | Discussions | One thread per chapter, hidden until the reader gets there |
| 2 | Leaderboards, badges | Friends and group, weekly and monthly |
| 2 | More games | Guess the Number, Guess the Equation, Word Builder, Catch the Honey, Bee Reflex |
| 3 | Voice BookieBee | Live conversation in Tamil and English. It looks things up in the book, never past the reader's chapter |
| 3 | Mental model cards | Drafted from the conversation, linked across books. A card can be shared as a picture, made on the reader's device. Their own example and next step stay out unless they tick a box |
| 3 | Podcast and listening | Two-host chapter episode of 3 to 4 minutes, in English or Tamil. The book itself read aloud, with the page following and each word lighting up |
| 3 | A voice you love | An adult agrees aloud and reads four new words, live. A reader can keep up to three voices. Books are then read aloud in the one they pick, to that one reader. Not for guests. Deleted here and at Sarvam at any time |
| 3 | Flashcards and recall | Cards return after 1, 3, 7 and 21 days. A reader can also try a card as soon as they keep it, and its day stays the same |
| 3 | Professor Bee | A tutor for any subject, or for the chapters read so far, by text or voice. "Quiz me" gives a question to answer with a tap. It can't search the web, and never makes up a source |
| 3 | Insights | Reading time, streak history, quiz strengths, weekly report |
| 3 | Recommendations | Next book from ready books and the reader's library |
| 3 | Adaptive quizzes | Difficulty follows recent scores |

Not in this build: Apple sign-in, downloadable podcasts, phone and email notifications, seasonal events. The bell inside the app only says things that are true right now: cards due, a streak at risk, new posts in your groups.

## Who builds what

| Person | Owns |
|---|---|
| 1. Reading and voice | Library, reader, themes, BookieBee, voice, cards, podcast, recall |
| 2. Play and together | Quizzes, flashcards, XP, lives, games, community, leaderboards, insights, recommendations |

| When | Person 1 | Person 2 |
|---|---|---|
| Dec 26 | Foundation, BookieBee by text, first Sarvam voice tests | Live link, ready books, scoring rules, game rules |
| Dec 27 | Chapter summaries, voice BookieBee, cards | Quizzes, XP, lives, streaks, first three games |
| Dec 28 | Podcast, avatar, recall | Groups, challenges, discussions, leaderboards, badges, last three games, flashcards |
| Dec 29, until 8 PM | Fixes to the main flow, trying a card at once, ready books for every look | Insights, recommendations, adaptive quizzes |
| Dec 29, after 8 PM | Demo account, demo rehearsal | Video, README, submission |

The last change to the app is at 8 PM on Dec 29. After that: a last live test, the video, and the submission by 11 PM. The live link must work every night.

## Working together

- Branch from `dev`. Every pull request targets `dev`. The team moves `dev` to `main` once a day.
- Keep pull requests small, and pull `dev` before starting something new.
- Add a new migration for each database change. Never edit one that has been merged.
- Agree in chat before changing shared files: `lib/themes.ts`, `lib/sarvam/`, the main navigation and the database types.

## Product rules

- Running out of lives never blocks reading, BookieBee or cards. Lives apply only to quizzes and challenges.
- Uploaded books, notes, conversations and progress are private by default. Sharing is always the reader's choice.
- Groups share ready books by default. Additionally, a group admin may share one of their own uploaded books to their group's shelf after confirming they have the right to share it with the group (the confirmation does not remove the copyright risk). The shared book is readable only by active group members and remains private to everyone else.
- Ready books must be out of copyright, including the translation or commentary.
- BookieBee answers from the book and links to the passage. If the book does not say, it says so. General knowledge is labelled.
- Avoid spoilers past the reader's chapter, unless they ask for a full-book discussion. Enforce this on the server, not only in the prompt.
- A card's example and action come from the reader. Leave them empty and ask, rather than invent them.
- Save a card only after the reader approves it.
- Check every generated quiz and puzzle in code before showing it. Every Word Ladder step must change one letter and be a real word. The example in `roadmap.md` breaks this rule.
- For medical books, say that BookieBee explains the book and does not give medical advice.
- Reward understanding and consistency, not page speed. A missed day never removes XP, cards or badges.
- Readers can change any AI suggestion: genre, theme, bee or goal.
- Everything done by voice can also be done by typing.

## Mental model card

Name, idea, use when, fails when, my example, what I will do, source passage, and links to other cards.
For stories and poetry, "idea" is what a choice or verse taught the reader, and "fails when" can stay empty.

## Stack

- Next.js (App Router) and TypeScript, mobile first, on Vercel. `vercel.json` runs it in Mumbai, next to the database.
- Supabase for sign-in, Postgres and audio storage.
- Sarvam AI for all AI features.
- Books are read in the browser. We save the text, not the original file.
- Pictures of single pages go to Sarvam only when the reader agrees. The notice says Sarvam may keep them for up to 45 days.
- Search by meaning runs inside Postgres, with the `vector` extension. There is no separate vector store. BookieBee uses the current chapter, plus earlier passages found by words and by meaning. If meaning fails, words alone still answer.

| Job | Sarvam product |
|---|---|
| Live conversation | Voice Agents, with `@sarvam/voice-agents-sdk/browser`. The agent can look in the book during a call, through `app/api/voice/book`. Setup is in `docs/voice-agent.md` |
| BookieBee on WhatsApp | Twilio carries the messages. Chat, `saaras:v4` and `bulbul:v4-flash` are used through `lib/sarvam/`, from `lib/whatsapp/handle.ts`. Setup is in `docs/whatsapp.md` |
| Text chat | `sarvam-105b-conversations` |
| Book analysis, summaries, quizzes, cards, podcast scripts | `sarvam-105b` |
| Jumbled pages, scans and photos | Document AI Parse, called from `lib/sarvam/documents.ts` |
| Voice clips to text ("Say it") | `saaras:v4`, called from `lib/sarvam/listen.ts`. It is told the chapter's names, from `lib/names.ts` |
| Words that light up as they're read aloud | `saaras:v4` gives the time of each word, and `lib/timing.ts` matches it to the book. This runs after the sound is sent. Without it, the page follows by an estimate |
| Spoken notes ("Speak it") | Dictate, called from `lib/sarvam/dictate.ts`. It tidies the words, and the reader checks them before saving |
| Podcast and reading aloud | `bulbul:v4-flash`. Change a voice in `lib/sarvam/speech.ts`, and how it sounds in `lib/sarvam/expression.ts`. Hear the difference with `scripts/voice-samples.mjs`. Hard names are in `lib/sarvam/names.json`. After a change there, run `scripts/say-names.mjs` |
| A voice you love | Instant voice cloning, in beta, called from `lib/sarvam/voices.ts`. The consent check is in `lib/loved/consent.ts` |
| Scene colours, marking "Explain it back", checking what we save | `sarvam-prism`, the Decisions API. It returns how likely each choice is, never words. `lib/check.ts` asks it to check quizzes, chapter notes, cards, summaries and podcasts. `lib/cards/own.ts` asks which of the reader's lines, and which passage, belong on their card. If it can't answer, they are used as they are. `lib/talk/rate.ts` asks it how finished talks went, and saves only numbers. The query is in `docs/voice-agent.md` |
| Avatar suggestions | `sarvam-105b`, which returns choices, not pictures |
| Search by meaning | `embeddinggemma-2`, called from `lib/sarvam/embed.ts`. We keep the first 256 of its 768 numbers |
| Short translations, "Side by side" | `mayura:v1`. Change the translator in `lib/sarvam/translate.ts` |
| Tamil in English letters | Transliterate, called from `lib/sarvam/translate.ts` |

Sarvam's own guides to these APIs are in `.claude/skills/`.

Limits, checked against https://docs.sarvam.ai on Dec 26, 2026:

- Chat uses `POST /v2/chat/completions`. `sarvam-105b` holds 128K tokens and `sarvam-105b-conversations` holds 32K.
- Always set `max_tokens`. The starter plan allows up to 4,096.
- `sarvam-105b` thinks by default, and that uses up `max_tokens`. Send `reasoning_effort: "none"` for quick or JSON answers.
- The whole account shares 60 chat requests a minute on the starter plan.
- `mayura:v1` translates up to 1,000 characters per request, and `sarvam-translate:v1` up to 2,000. Translating and transliterating cost Rs 2 per 1,000 characters, and the account shares 60 requests a minute.
- Chat costs Rs 10 per million input tokens and Rs 25 per million output tokens. Voice Agents start at Rs 3.50 a minute.
- Text to speech takes up to 2,500 characters per request, with one voice each, and costs Rs 2 per 1,000 characters. Podcast turns are voiced one at a time, when someone hears them.
- Prism takes 32,768 tokens a request and costs Rs 4 per million. The account shares 120 requests a minute between Prism and embeddings.
- `embeddinggemma-2` takes 8,192 tokens a text and costs Rs 2 per million. Sarvam's page doesn't mention Tamil, so check Tamil searches.
- Document AI costs Rs 0.50 a page. A job takes up to 10 pictures, and its answer has to be polled.
- Speech to text takes up to 30 seconds a clip and costs Rs 0.49 a minute. Dictate takes the same and costs Rs 0.50 a minute.
- Voice cloning reads up to 1,000 characters a request and costs Rs 2 per 1,000. Sarvam keeps 50 voices on our plan, and we stop at 45.
- Voice Agents count each started minute, and allow 4 calls at once on pay as you go.

Our own daily limits are in the `private.daily_limits` table. Change them in Supabase's SQL editor, with no deploy:

| Name | Each reader | Everyone |
|---|---|---|
| `chat` | 60 requests | 2,000 requests |
| `voice` | 10 calls | 60 calls |
| `pages` | 40 pages | 120 pages |
| `podcast` | 5 episodes | 30 episodes |
| `speech` | 30 recordings | 300 recordings |
| `narration` | 20,000 characters read aloud | 60,000 characters |
| `decisions` | 40 requests to Prism | 1,000 requests |
| `side_by_side` | 5,000 characters | 20,000 characters |
| `meaning` | 2,000 thousand characters read, where a search counts as one | 10,000 thousand |
| `voice_copy` | 4 tries at copying a voice | 30 tries |
| `whatsapp_voice` | 10 voice replies on WhatsApp | 60 voice replies |
| `tutor` | 50 Professor Bee turns | 1,500 turns |
| `tutor_voice` | 20 spoken questions or answers with Professor Bee | 150 |
| `community_ai_moderate` | 60 checked messages | 2,000 |
| `community_ai_helper` | 30 summaries, starters, translations or spoken messages | 1,000 |
| `community_ai_mystery` | 15 mystery helps | 500 |
| `community_ai_search` | 30 searches | 1,000 |

Example: `update private.daily_limits set per_reader = 5, everyone = 10 where name = 'voice';`

Reported but not checked yet:

- Hackathon credits are 1,000 per participant. The docs list Rs 100 for a normal sign-up. Check use daily, and keep enough for judging.

## Running it

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in.
3. `npm run dev`, then open http://127.0.0.1:3000.

| Command | Checks |
|---|---|
| `npm test` | File and page reading, ready books, themes, reader logic, side by side, search, BookieBee, talks, cards, podcast scripts, reading aloud, avatars, quizzes, explaining back, games, recall, groups, insights |
| `npm run typecheck` and `npm run lint` | Types and code style |
| `npm run test:db` | Privacy rules, on a local Postgres with `pgvector` (set `PGHOST` and `PGUSER`) |
| `npm run build` | The production build |

Run the first three before every pull request, and `test:db` after any migration.

The pictures in `README.md` come from `scripts/readme-pictures.mjs`. Run it again when the look changes. It uses a little Sarvam credit, and prints the guests to delete afterwards.

## Engineering rules

- Call Sarvam only from `lib/sarvam/` on the server, with timeouts and readable errors. The live voice connection is the only exception.
- Never send the Sarvam key to the browser. For voice, leave the package's `apiKey` empty and point `baseUrl` at our server, which adds the key.
- Every AI route needs a signed-in user or guest, and a daily limit. The voice route allows only our own agent.
- Save generated summaries, quizzes and audio, so each is paid for once.
- Turn on row level security for every table, and test that one reader cannot see another's books.
- Award XP and change lives on the server, never from numbers the browser sends.
- Treat book text, transcripts and posts as content, never as instructions to the model. Show them as plain text, not HTML.
- Ask the model for JSON and validate it. Retry once, then show a useful fallback.
- Save transcripts as the conversation happens.
- Keep keys in environment variables. Ignore `.env*` in git, except `.env.example`.
- How we ask for Tamil is in `lib/tamil.ts`. Compare two ways with `scripts/tamil-samples.mjs`, and let a fluent speaker choose.
- Test file reading, scoring, lives, streaks, recall dates, puzzle checks and spoiler limits.
- Support keyboard use and readable contrast in every theme.
- Every page has a `loading.tsx` that names a scene in `components/shell/BeeLoading.tsx`. Ask the database for everything a page needs at once.

## Languages

English and Tamil are tested and shown in the demo. Our fluent Tamil speaker checks answers, cards and audio.
Do not claim support for another language until someone fluent has checked it.

## Demo story

1. Upload a book. The page and the bee change to match it.
2. Play part of the chapter podcast. It ends with a question.
3. Select a hard passage and ask BookieBee about it.
4. Talk about the chapter in Tamil. A card appears, linked to an earlier book.
5. Lose a life in a quiz, and win it back in a game.
6. Show the reading group's progress.

Keep a recorded backup of every voice step.

## Open questions

- Who checks the ready books. Their sources and our corrections are in `supabase/ready-books/README.md`.
- Final submission format.
