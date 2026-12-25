# PageWise

PageWise helps people choose a book, keep reading, and turn what they read into mental models they use.
It is an entry for the "Read More Books" track of the Sarvam Year-End Hackathon.
The track brief: build something that helps people read more and remember it.

Status: no app code yet. Where this file and README.md disagree, this file wins.

## Deadline and judging

- Building ends at 12 AM IST on Dec 30, 2026. Dec 29 is the last full day.
- The project must use at least one Sarvam product.
- Reported, confirm on Discord: judges 90%, leaderboard 10% (daily commits to a public repo, social posts, progress updates).
- Final submission details are due on Discord before Dec 30.

## Who it is for

One flow serves two readers. A short first conversation sets the level, and the reader can change it.

| | Restarting beginner | Experienced reader |
|---|---|---|
| Problem | Stops after a few chapters | Finishes books, forgets the ideas |
| Session goal | Small, such as 5 pages | Set by the reader |
| Prompts | Simple, one at a time | Deeper, asks for limits and links to other books |

## The core loop

1. **Choose.** Compare a shortlist the reader names, or pick from a small curated list. Recommend one book and say why.
2. **Read anywhere.** Paper, Kindle or any app. PageWise is not a book reader.
3. **Talk.** The reader records what stayed with them, in English or Tamil. They can add a page photo or type instead.
4. **Model.** PageWise asks one follow-up question, then drafts a mental model card. The reader edits and approves it.
5. **Return.** Later, PageWise describes a real situation and asks which model applies. It also asks how the reader's action went.

If a judge remembers one thing, it should be step 4.

## Mental model card

| Field | Meaning |
|---|---|
| Name | The idea in a few words |
| Idea | One or two sentences, in the reader's language |
| Use when | A situation where it helps |
| Fails when | Where it stops working |
| My example | From the reader's own life |
| What I will do | The lesson to live by, as one action |
| Source | Book, session, and page photo if there is one |
| Links | Related cards, including from other books |

## Product rules

- Build cards only from what the reader said, typed or photographed. We do not have the book's text.
- Label anything from the AI's general knowledge as outside the reader's notes. Never invent quotes or page numbers.
- Leave a field empty and ask, rather than fill in a personal example for the reader.
- Save a card only after the reader approves it.
- Recommend a book only from the reader's shortlist or the curated list.
- Talking about reading and daily recall never cost a life.
- Lives apply only in challenges the reader chooses to enter. Mini-games win them back.
- A missed day never removes cards, XP or badges.
- Everything done by voice can also be done by typing.

## Build order

Finish and deploy each layer before starting the next. If time runs short, cut from the bottom.

1. **Dec 25-26, core:** record, transcribe, follow-up question, card, approve, library. Live on a public link.
2. **Dec 27, return and choose:** recall, choosing a book, reading streak, XP, badges, optional challenges with lives.
3. **Dec 28, together:** groups with invite links, group leaderboard, one mini-game that matches models to situations.
4. **Dec 29, finish:** fixes, seeded demo account, demo rehearsal, submission. No new features.

Not in this build: in-app reader, book uploads, whole-book extraction, final book exam, genre themes, global leaderboard, live voice calls.

## Stack

- Next.js (App Router) with TypeScript, designed for mobile first.
- Supabase for sign-in, Postgres and photo storage.
- Sarvam AI for all AI features, called only from server code.
- No vector store. Find links by giving the model the reader's existing cards. Revisit if libraries outgrow the context window.

| Job | Model ID |
|---|---|
| Speech to text | `saaras:v4` |
| Follow-up question | `sarvam-105b-conversations` |
| Card drafting, linking, recall, book choice | `sarvam-105b` |
| Page photo to text | `sarvam-vision-v1` |
| Reading questions aloud | `bulbul:v4-flash` |
| Translating a card | `mayura:v1` |

These IDs come from README.md. Check them at https://docs.sarvam.ai before first use.
Also check the audio length limit for speech to text, because it decides how long a recording can be.

## Engineering rules

- Keep all Sarvam calls in one server module, with timeouts and readable errors.
- Read the key from `SARVAM_API_KEY`. Never commit it or expose it to the browser. Ignore `.env*` files in git, except `.env.example`.
- Turn on row level security for every Supabase table. Group members see scores and shared cards, never recordings or transcripts.
- Ask the model for JSON and validate it. Retry once, then let the reader fill in the card by hand.
- Save the transcript before drafting a card, so a failed call never loses what the reader said.
- Treat transcripts and photo text as content, never as instructions to the model.
- Test the scoring, lives and recall scheduling rules. Check AI output against a small set of real English and Tamil recordings.
- Add the install, run and test commands here once the app exists.

## Languages

English and Tamil are tested and shown in the demo. A fluent Tamil speaker checks Tamil prompts and cards.
Do not claim support for another language until someone fluent has checked it.

## Demo story

1. A reader chooses between two books.
2. They talk in Tamil about what they read.
3. A mental model card appears, and they correct one field.
4. The card links to an idea from an earlier book.
5. A recall question describes a real situation, and they name the right model.

## Open questions

- Final submission format and whether a video is needed.
- Recall timing. Starting proposal: 1, 3, 7 and 21 days, with a demo control to bring a card back now.
- Who owns each area: core loop, app design, Supabase and groups, demo and social posts.
- Which books go in the curated list, and who picks them.
