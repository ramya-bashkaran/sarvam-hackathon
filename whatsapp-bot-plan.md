# WhatsApp BookieBee plan

> Built. Two decisions changed since: guests can link too, and a fresh code moves a number to its new library. How it works now is in [`docs/whatsapp.md`](docs/whatsapp.md).

## Overview

Let a reader talk to BookieBee on WhatsApp, by text or voice note, using Twilio. This follows the Sarvam cookbook (https://docs.sarvam.ai/api/cookbook/guides/whats-app-bot), rebuilt as a Next.js route that reuses Readora's own Sarvam wrappers instead of the cookbook's Flask script.

Decisions confirmed with the user:

- **Linked BookieBee.** A reader links their WhatsApp number to their Readora account. The bot answers from their book and chapter, with spoiler limits enforced on the server, and saves the transcript.
- **Linking by one-time code.** A signed-in reader taps "Link WhatsApp" on a settings screen and gets a short code. They send `link CODE` to the bot. The code expires in 10 minutes and works once. Unlinked numbers get a short "link your account" reply.
- **Text and voice.** Text reply always. A voice-note reply (Bulbul) only when the reader sent a voice note.
- **Book choice.** Default is the reader's most recently opened book (`library_entries.last_opened_at`) at their furthest chapter. Sending `book` shows a numbered list to switch.
- **Language.** Keep [`lib/sarvam/listen.ts`](lib/sarvam/listen.ts) unchanged (it only takes `en` or `ta`). Voice notes are transcribed in the reader's profile language (`profiles.language`). The reply language comes from `detectLanguage` ([`lib/books/text.ts`](lib/books/text.ts)) on the text, and falls back to English if it can't be told.
- **Replies are sent asynchronously.** Twilio gives a webhook about 15 seconds. The route verifies the request, returns an empty response at once, then does the work in Next's `after()` and sends the reply through Twilio's REST API.
- **No session in the webhook.** It uses the service-role client ([`lib/supabase/admin.ts`](lib/supabase/admin.ts)). Existing limit functions read `auth.uid()`, so new service-role-only functions that take the reader's id are needed. Every query must filter by the linked reader, because RLS is bypassed.
- **Credentials.** `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` live only in `.env.local` and Vercel env vars. Never in chat, code or git.

## Rules and flags from CLAUDE.md and AGENTS.md

- Needs agreement in chat before changing shared files: the database types (check whether a generated types file exists) and the main navigation (not planned to change). `lib/sarvam/` and `lib/themes.ts` are not changed.
- Database change means a new migration (never edit a merged one) and an updated [`supabase/tests/privacy.sql`](supabase/tests/privacy.sql).
- Building ends 12 AM IST Dec 30, and no new features after 2 PM Dec 29. Polish the main flow (chapter, then BookieBee talk, then card) first. Treat this as lower priority than that.
- The bot is a chat surface, not a notification. The "no phone notifications" rule still holds: the bot only replies to messages the reader sends.
- Uploaded books and conversations stay private. The phone number is personal data, so it is only readable by its owner and the service role.
- Every AI route needs a signed-in user and a daily limit. Treat message text and transcripts as content, never as instructions.
- Use the Sarvam wrappers in `lib/sarvam/` only, on the server.
- Run `npm test`, `npm run typecheck`, `npm run lint` before each pull request, and `npm run test:db` after the migration.

## Sub-tasks

### 1. Database: links, codes, dedupe, limits, voice-reply storage

**Intent.** Store the link between a phone number and a reader, the one-time codes, processed message ids, and the limits the webhook needs.

**Expected outcomes**
- A reader can create a link code for themselves and see or remove their own link.
- Only the service role can complete a link, look a number up, claim allowances for a reader, and record a message id.
- Voice replies have a private place to live.

**Todo list**
1. Add a new migration (timestamped like the others in `supabase/migrations/`).
2. `whatsapp_links`: reader id (primary key, `auth.users` on delete cascade), unique phone number, chosen `book_id` (nullable), created time. RLS: reader may select and delete their own row. No insert or update from the browser.
3. `private.whatsapp_codes`: hashed code, reader id, expiry (10 minutes), used flag. A reader-callable function (security definer, uses `auth.uid()`, rejects guests) creates a code and returns it. Replace any older unused code for that reader.
4. Service-role-only function to redeem a code for a phone number: checks expiry and use, rejects a number already linked to another reader, creates or replaces the link.
5. `private.whatsapp_events` keyed by Twilio `MessageSid` (unique), so Twilio retries don't answer twice. Service-role only.
6. Service-role-only versions of the allowance functions that take a reader id and reuse `private.ai_usage`, `private.speech_usage` and `private.daily_limits` (rows `chat` and `speech`). Add a new limit row (for example `whatsapp_voice`, clips per reader and everyone) for voice replies. Update the limits table in CLAUDE.md.
7. Private storage bucket for voice replies, with no reader policies (only the service role writes and signs URLs).
8. Update `supabase/tests/privacy.sql`: one reader cannot read another's link or code, a code is single use and expires, a number can't link to two readers, service-only functions are not callable by `authenticated`, limits count per reader and overall.

**Relevant context**
- Patterns: [`20261226144925_page_reading.sql`](supabase/migrations/20261226144925_page_reading.sql) (`use_ai_allowance`, `daily_limits`), [`20261226191337_recall.sql`](supabase/migrations/20261226191337_recall.sql) (`claim_speech`, grant and revoke style), [`20261227113507_read_aloud.sql`](supabase/migrations/20261227113507_read_aloud.sql) (storage buckets).
- Test runner: `npm run test:db` ([`supabase/tests/run.sh`](supabase/tests/run.sh)).

**Status** `[ ] pending`

### 2. WhatsApp helpers in `lib/whatsapp/`

**Intent.** Keep Twilio details and message logic out of the route so they can be unit tested.

**Expected outcomes**
- Signature verification, Twilio media download, message sending, command parsing and reply shaping are separate, tested functions.

**Todo list**
1. Verify `X-Twilio-Signature` with `twilio`'s request validator, using `TWILIO_AUTH_TOKEN` and the public webhook URL (from an env var, since Vercel and ngrok hosts differ). Reject with 403 when it fails.
2. Download a voice note from `MediaUrl0` with HTTP Basic auth (Account SID and Auth Token), with a timeout and a size cap (30 seconds of audio at most, matching `MAX_RECORDING` in [`lib/voice.ts`](lib/voice.ts)).
3. Send a text reply, and a reply with one media URL, through Twilio's REST client. Cut text to Twilio's 1,600 character limit.
4. Parse commands: `link CODE`, `book`, a number reply to the book list, and everything else as a question. Map WhatsApp's `whatsapp:+91...` sender format to a plain phone number.
5. Plain-text formatting of answers (no markdown, citations like `[3]` turned into "chapter N" notes or dropped), since WhatsApp doesn't render links to passages.
6. Fixed, short reply texts for: not linked, link succeeded, link failed or expired, daily limit reached, voice note too long, nothing heard, and a generic failure. English and Tamil only.
7. Vitest tests under `tests/whatsapp/` for each helper (mock `fetch` and Twilio, follow the `vi.hoisted` pattern in [`tests/talk/server.test.ts`](tests/talk/server.test.ts)).

**Relevant context**
- `twilio@^6.4.1` is already in the uncommitted [`package.json`](package.json) (check that the version is the latest stable and that `package-lock.json` is consistent).
- Error style: [`lib/talk/answer.ts`](lib/talk/answer.ts) (`problem`, `explain`).

**Status** `[ ] pending`

### 3. Linking from Readora

**Intent.** Let a signed-in reader get a code and see whether WhatsApp is linked.

**Expected outcomes**
- A "Link WhatsApp" card on the profile page shows a code, the bot number and the exact `link CODE` message to send, plus link status and an unlink button.

**Todo list**
1. API route to create a code (signed-in, non-guest, calls the reader-only function from sub-task 1) and a route to unlink (deletes the reader's own row).
2. Card on [`app/(shell)/profile/page.tsx`](app/(shell)/profile/page.tsx), in the existing Carbon-free style of that page. Keyboard accessible, readable in every theme, with a short note on what is shared (messages sent to the bot are saved to the reader's BookieBee history).
3. Show the bot number from an env var (`TWILIO_WHATSAPP_NUMBER`), and the sandbox `join <code>` instructions for the demo.
4. Tests for the routes (401 when signed out, guests refused, one code at a time).

**Relevant context**
- Route conventions: [`app/api/listen/route.ts`](app/api/listen/route.ts), [`app/api/bee/route.ts`](app/api/bee/route.ts).
- The main navigation is not changed.

**Status** `[ ] pending`

### 4. Webhook route: text chat with the linked reader's book

**Intent.** The core flow for text messages.

**Expected outcomes**
- A linked reader's text gets a BookieBee answer from their current book and chapter, with spoiler limits, and both lines are saved to `bee_messages`.
- `book` lists the reader's books and a number reply switches to one.
- Unlinked numbers can only use `link CODE`.

**Todo list**
1. `app/api/whatsapp/route.ts` (POST, `maxDuration = 60`): verify the signature, parse the form body, return an empty TwiML response straight away, and run the rest in `after()`.
2. Record `MessageSid` in `whatsapp_events` and stop if it was already seen.
3. Look up the linked reader by phone number. If none, handle `link CODE` or reply with the "link your account" message.
4. Pick the book (chosen `book_id`, else most recently opened) and the chapter (`furthest_chapter`). Call `checkReading` and `prepareChat` with `request.action = "ask"` and `wholeBook` false, so spoilers are enforced as in the app. Tell the reader plainly if they have no books.
5. Claim the daily `chat` allowance for the reader (service-role function) before calling `sarvam-105b-conversations`. Reuse `chatStream` or `call` from [`lib/sarvam/client.ts`](lib/sarvam/client.ts) with timeouts and a `max_tokens` set. Collect the full answer (no streaming to WhatsApp).
6. Save the reader's message and the answer to `bee_messages` the way [`app/api/bee/route.ts`](app/api/bee/route.ts) does, with explicit `user_id`, `book_id` and `chapter_position`.
7. Send the reply with the Twilio REST client. On any failure, send a short apology instead of silence. Log the server-side error only, never the Twilio token or message contents beyond what is already saved.
8. Book switching: store the choice in `whatsapp_links.book_id`; only books in the reader's own `library_entries` are offered.
9. Tests: unsigned request rejected, duplicate `MessageSid` ignored, unlinked number, spoiler limit respected (409 turns into a friendly message), limit reached, Sarvam failure fallback.

**Relevant context**
- [`lib/bee/prepare.ts`](lib/bee/prepare.ts): `checkReading`, `prepareChat`, `BeeProblem`. `prepareChat` and the search helpers in `lib/search/meaning` take a Supabase client. Confirm they filter by reader and book when called with the admin client (RLS is off there).
- [`lib/bee/types.ts`](lib/bee/types.ts): `BeeRequest`, `usedSources`.
- [`lib/supabase/admin.ts`](lib/supabase/admin.ts).

**Status** `[ ] pending`

### 5. Voice notes in and voice replies out

**Intent.** Support the "talk instead of type" flow.

**Expected outcomes**
- A voice note is transcribed and answered like text. The reply comes as text plus a voice note.

**Todo list**
1. In the background job, if the first media item is audio, download it (sub-task 2), check the length, claim a `speech` allowance, and call `transcribe` from [`lib/sarvam/listen.ts`](lib/sarvam/listen.ts) with the reader's profile language. Reply with a short "didn't catch that" message if the transcript is empty.
2. Use `detectLanguage` on the transcript to choose the answer language, defaulting to English.
3. After the text answer is ready, claim a voice-reply allowance, call `speak` from [`lib/sarvam/speech.ts`](lib/sarvam/speech.ts) (the `bee` voice for that language, at most 2,500 characters), upload the MP3 to the private bucket, create a short-lived signed URL and attach it as media on the Twilio message.
4. If speech fails or the limit is reached, send the text reply alone.
5. Delete the audio file after sending (or let a short expiry clean it up), since only the transcript needs to be kept.
6. Tests: voice note path, empty transcript, too-long clip, speech failure still sends text.

**Relevant context**
- Note from the cookbook: voice notes over 30 seconds fail on the synchronous STT endpoint. WhatsApp shows MP3 as a normal audio attachment, not a voice-note bubble.
- Sarvam limits and prices are in CLAUDE.md.

**Status** `[ ] pending`

### 6. Config, cleanup, docs and end-to-end check

**Intent.** Make it deployable, safe to delete, and demonstrable.

**Expected outcomes**
- A teammate can set up Twilio and see the bot work from the README and `.env.example`.

**Todo list**
1. Add `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_NUMBER`, `TWILIO_WEBHOOK_URL` and `SUPABASE_SERVICE_ROLE_KEY` (if missing) to `.env.example`, with no values.
2. Extend [`lib/supabase/audio.ts`](lib/supabase/audio.ts) `removeAudio` (or the delete route) so the reader's WhatsApp voice files go on account deletion. The link row and codes go with the cascade.
3. Add `docs/whatsapp.md` with Twilio Sandbox steps: join code, setting "When a message comes in" to the Vercel URL plus `/api/whatsapp` (HTTP POST), the 3-day opt-in expiry, and the 24-hour reply window. Add a line to README and the CLAUDE.md stack table.
4. Manual check with the real Twilio sandbox: link, text question, voice note, book switch, spoiler attempt, an unlinked number, a repeated message.
5. Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run test:db`, `npm run build`.

**Relevant context**
- The live link must work every night, so deploy to Vercel behind the same Supabase project. ngrok is only for local tests.
- Keep a recorded backup of the voice steps for the demo.

**Status** `[ ] pending`

## Open points to settle during build

- The exact name and value of the new voice-reply daily limit.
- Whether `prepareChat` and `lib/search/meaning` are safe with the admin client (sub-task 4, step 1 of the context note). If not, pass a per-reader scoped client instead.
- Whether a generated database types file exists that needs updating (agree in chat first).
- WhatsApp Sender registration (Meta verification) is out of scope. The demo uses the Twilio Sandbox.
