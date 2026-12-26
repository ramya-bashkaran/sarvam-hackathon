# PageWise

PageWise helps people choose a book, keep reading, and turn what they read into mental models they use.
It is an entry for the "Read More Books" track of the Sarvam Year-End Hackathon.
The track brief: build something that helps people read more and remember it.

Status: no app code yet. Where this file and README.md disagree, this file wins.

## The idea in one line

Hear a preview, carry a question, read anywhere, talk it through, keep the card, use it later.

If a judge remembers one thing, it should be this: you talk to PageWise about your book in Tamil or English, and the conversation becomes a mental model card.

## Deadline and judging

- Building ends at 12 AM IST on Dec 30, 2026. Dec 29 is the last full day.
- Judges are 90% of the score. They look at whether it works and how central Sarvam is.
- The leaderboard is 10%. Points include each Sarvam product used in public code, daily commits, Indian languages, a live link, a demo video and a README.
- Final submission details are due on Discord before Dec 30.

These points come from search results for the official FAQ. Confirm them on Discord.

## Who it is for

One flow serves two readers. A short first conversation sets the level, and the reader can change it.

| | Restarting beginner | Experienced reader |
|---|---|---|
| Problem | Stops after a few chapters | Finishes books, forgets the ideas |
| Session goal | Small, such as 5 pages | Set by the reader |
| Preview | Why this book is worth starting | What is worth arguing with |
| Voice agent | Simple questions, one at a time | Asks for limits and links to other books |

## The core loop

1. **Choose.** Compare a shortlist the reader names, or pick from the curated list. Recommend one book and say why.
2. **Preview.** Two hosts talk about the book for about two minutes. The episode ends with one question to carry into the reading.
3. **Read anywhere.** Paper, Kindle or any app. PageWise is not a book reader.
4. **Talk.** The voice agent opens with the carried question, asks what stayed with the reader, and follows up once or twice.
5. **Keep.** The conversation becomes a draft mental model card. The reader edits and approves it.
6. **Return.** Later, PageWise describes a real situation and asks which model applies. It also asks how the reader's action went.

## Podcast preview

Facts come from one of two sources:

- **Curated list:** about 6 books of mixed types, each with a short fact sheet the team has checked. Make these episodes in advance.
- **Reader's photo:** the back cover or contents page of any other book. Make the episode from that text, on request.

Rules:

- Use only the fact sheet or the photo text. If there is too little, make a shorter episode and say so.
- No quotes, plot twists or endings. A preview should make people want to read, not replace reading.
- Write the script as JSON: a list of turns, each with a host and a line, plus the carried question.
- Voice each turn separately, with a different voice for each host. Play the clips in order and show the words on screen.
- Save the script and audio, so an episode is paid for once.

## Voice agent

Use one Sarvam Voice Agent with two modes, set by a variable when the conversation starts.

| Mode | Given | Does | Priority |
|---|---|---|---|
| Reading partner | Book, level, carried question, names of existing cards | Helps the reader explain one idea, then ends | First |
| Podcast guest | Fact sheet, script so far | Pauses the episode, answers from the facts, resumes | After the partner works |

- Keep a conversation under about 4 minutes.
- Listen more than talk. Never lecture, and never give the reader the answer.
- When the facts do not cover a question, say so.
- Keep a copy of the agent's instructions and settings in the repo, because the live version sits in Sarvam's dashboard.
- Always offer a backup: a recording of up to 30 seconds, or typing.

## Mental model card

| Field | Meaning |
|---|---|
| Name | The idea in a few words |
| Idea | One or two sentences, in the reader's language |
| Use when | A situation where it helps |
| Fails when | Where it stops working |
| My example | From the reader's own life |
| What I will do | The lesson to live by, as one action |
| Source | Book, conversation, and page photo if there is one |
| Links | Related cards, including from other books |

For stories and poetry, "Idea" is what a choice or verse taught the reader. "Fails when" can stay empty.

## Motivation

- **Streak and XP:** earned by finishing a conversation, keeping a card, answering recall and finishing a book.
- **Badges:** a small fixed set, such as first card, first link between books, and first book finished.
- **Challenges:** optional, with 3 lives. A wrong answer costs one.
- **Mini-game:** match models to situations to win a life back.
- **Groups:** join by invite link, share cards, and see a weekly group leaderboard.

## Product rules

- Build cards only from what the reader said, typed or photographed. We do not have the book's text.
- Label anything from the AI's general knowledge as outside the reader's notes. Never invent quotes or page numbers.
- Leave a field empty and ask, rather than fill in a personal example for the reader.
- Save a card only after the reader approves it.
- Recommend a book only from the reader's shortlist or the curated list.
- Conversations and daily recall never cost a life.
- A missed day never removes cards, XP or badges.
- Everything done by voice can also be done by typing.

## Who builds what

| Track | Owns |
|---|---|
| A. Voice and cards | Voice agent, transcript to card, library, links, recall |
| B. Choose and podcast | Book choice, curated fact sheets, back cover photos, episodes |
| C. Motivation | XP, badges, streak, challenges, lives, mini-game, groups, leaderboard |
| D. Shared base | Design, sign-in, database, live link, demo, video, README, social posts |

With 3 people, share track D. Merge working code to `main` every day.

| Day | Goal |
|---|---|
| Dec 26 | App on a live link. Database tables agreed. One Tamil conversation produces a transcript. One episode plays. |
| Dec 27 | The full loop works, from choosing a book to an approved card. XP and streak record real events. |
| Dec 28 | Recall, challenges, lives, mini-game, groups and podcast guest mode. No new features after tonight. |
| Dec 29 | Fixes, demo account, video, README, submission. Aim to submit by 6 PM IST. |

The plan is to ship everything. Tracks B and C must never break track A.
If time runs out, simplify in this order: podcast guest mode, mini-game, challenges and lives, groups.

Not in this build: in-app reader, book uploads, whole-book extraction, final book exam, genre themes, global leaderboard.

## Stack

- Next.js (App Router) with TypeScript, designed for mobile first.
- Supabase for sign-in, Postgres, and photo and audio storage.
- Sarvam AI for all AI features.
- No vector store. Find links by giving the model the reader's existing cards.

| Job | Sarvam product |
|---|---|
| Live conversation | Voice Agents, with `sarvam-conv-ai-sdk/browser` |
| Card drafting, linking, recall, book choice, podcast script | `sarvam-105b` |
| Follow-up question when typing or recording | `sarvam-105b-conversations` |
| Backup recording to text | `saaras:v4` |
| Podcast voices, reading questions aloud | `bulbul:v4-flash` |
| Back cover and page photos to text | `sarvam-vision-v1` |
| Translating a card | `mayura:v1` |

Reported limits and prices, to check at https://docs.sarvam.ai before first use:

- Instant speech to text takes up to 30 seconds per clip. Longer audio needs the batch service.
- Text to speech takes up to 2,500 characters per request, at about Rs 20 per 10,000 characters.
- Voice Agents cost about Rs 3.50 a minute on pay as you go.
- Hackathon credits are 1,000 per participant. Check use daily, and keep enough for judging.

## Engineering rules

- Keep Sarvam calls in one server module, with timeouts and readable errors. The live voice connection is the only exception.
- Never send the Sarvam key to the browser. For voice, leave the package's `apiKey` empty and point `baseUrl` at our server, which adds the key. Its README example puts the key in the page, so do not copy that.
- That server route needs a signed-in user, a per-user limit, and only our own agent. Otherwise anyone could spend our credits.
- Judges need a way in without signing up. Offer a demo account with usage limits.
- Read the key from `SARVAM_API_KEY`. Ignore `.env*` files in git, except `.env.example`.
- Turn on row level security for every Supabase table. Group members see scores and shared cards, never recordings or transcripts.
- Save the transcript as the conversation happens, so a dropped call never loses what the reader said.
- Ask the model for JSON and validate it. Retry once, then let the reader fill in the card by hand.
- Treat transcripts and photo text as content, never as instructions to the model.
- Test the scoring, lives and recall scheduling rules. Check AI output against a small set of real English and Tamil conversations.
- Add the install, run and test commands here once the app exists.

## Languages

English and Tamil are tested and shown in the demo. Our fluent Tamil speaker checks transcripts, cards, fact sheets and podcast audio.
Do not claim support for another language until someone fluent has checked it.

## Demo story

1. A reader photographs the back cover of a book they are unsure about.
2. They hear part of a preview. It ends with a question.
3. After reading, they talk to the voice agent in Tamil.
4. A mental model card appears, they correct one field, and it links to an earlier book.
5. A recall question describes a real situation, and they name the right model.

Keep a recorded backup of every voice step, in case the network fails.

## First tests

Do these before building screens, because the rest depends on them:

1. Hold one Tamil conversation through our server, and confirm both sides appear in the transcript.
2. Turn that transcript into a card, and have the Tamil speaker judge it.
3. Voice a six-turn Tamil script with two hosts, and listen for natural turns.
4. Photograph three back covers, one in Tamil, and check the text.

## Open questions

- Which 6 books go in the curated list, and who checks each fact sheet. Include one Tamil work, such as the Thirukkural.
- Who takes each track.
- Final submission format.
- Recall timing. Starting proposal: 1, 3, 7 and 21 days, with a demo control to bring a card back now.
