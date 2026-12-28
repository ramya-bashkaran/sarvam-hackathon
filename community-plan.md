# Readora Community: implementation plan

## Top-level overview

**Goal.** Add five Community modules to Readora: Virtual Reading Rooms, Reading Quest, Mystery Challenges, Competition, and Discussions and Chat Rooms. Add group roles (the creator is admin, and admins can make other admins), a way for a group admin to add a book to their own group, and a genre-based Community search. Every button does a real thing and saves to Supabase.

**Decisions made with the user** (the latest message replaces the earlier "separate tables" decision)
- **Phased order:** shared foundations first (XP and points ledger, Realtime, hub navigation), then Discussions and Chat, Reading Rooms, Reading Quest, Mystery Challenges, Competition.
- **Extend the existing groups tables.** A club is a row in `groups`. Membership is `group_members`. Chapter threads are `group_posts`. Followers stay in `follows`. New tables are added only where nothing exists yet.
- **Group admins.** The person who creates a group is its admin by default. An admin can make another member an admin. Anyone who joins an existing group is a plain member, never an admin. There is no platform-wide admin and no shared Community library.
- **Group books.** A group admin can add a book to their own group only. It is visible to that group's members and not to everyone else. (This is the user's explicit choice. It changes a product rule in `CLAUDE.md`, and the user agreed to that: see Decisions.)
- **Community search by genre.**
- **CSS Modules**, not Tailwind. Tailwind is not in `package.json`.
- **A separate community XP ledger.** `xp_events`, `reader_days`, `badges` and the current leaderboard are untouched. Community XP does not show on the existing leaderboard.
- **Guests are blocked** from every Community feature and see a sign-up prompt.
- **Sarvam stays server-side.** The existing `call()` in `lib/sarvam/client.ts` already reaches Sarvam Token Factory, so no new integration is needed. Prism goes through the existing `decide()`. The Sarvam skills in `.claude/skills/` are the rulebook (see Sarvam usage).

**What the codebase gives us (checked in the repo)**
- Browser writes go through `security definer` functions in the `private` schema, wrapped by thin `public` functions. Tables are read-only to `authenticated`. Pattern: `supabase/migrations/20261226192621_groups.sql`.
- Spoiler protection is enforced in Postgres through `library_entries.furthest_chapter`, via `private.member_reach` and `private.can_see_post`.
- **Who can read a book today.** A row in `books` is readable only by its owner, or by everyone when `owner_id` is null (a ready book). The same two rules guard `chapters`. Both come from `20261226102846_foundation.sql`. `lib/library.ts` loads `library_entries` joined with `books`, so a member can only see a group's book if the books policy lets them.
- **Today a group shares no uploaded text.** `private.create_group` sets `groups.book_id` only for ready books, and `private.link_copy` lets each member link their own copy of an uploaded book. A group admin sharing an uploaded book with members is therefore a new capability, and it needs a new read policy.
- Books are parsed in the browser by `parseBook` (`lib/books/`) and saved with `public.create_book`, which always makes an owned book and a library entry. `app/api/books/[bookId]/analyse/route.ts` only works for the owner.
- Genre is an enum on `books.genre`: general, scifi, fantasy, romance, horror, children, study, mystery, history. `groups.genre` already copies it. `components/groups/GroupSearch.tsx` filters 20 public groups in the browser by name, book and genre text.
- Groups limits already in code: 50 members per group, 30 groups per member, 10 groups per owner, and removing a member deletes their posts. Every group needs a book, a chapter count and a target date.
- `private.today()` is the India calendar day. Daily limits live in `private.daily_limits`, spent through `private.spend()`.
- `lib/supabase/client.ts` is a cookie-session browser client, which works for Realtime. `config.jsonc` has Realtime enabled. **Nothing uses Realtime today.**
- The Bee `outfit` prop is typed as `ThemeKey` from `lib/themes.ts`, which is protected.
- Tests: vitest under `tests/`, and Postgres privacy tests in `supabase/tests/privacy.sql`, run with `npm run test:db`.

**Architecture**
- A shared **community core** holds guest gating, the reward ledger, blocks and reports, AI moderation, and Realtime helpers. Group admin checks live with the groups code.
- **Clubs are groups.** Club chat, club quests and club-vs-club competitions all point at `groups.id`.
- **Chapter threads stay in `group_posts`**, extended with replies, edits and reactions. New chat tables hold everything else: club general chat, public book rooms, reading-room chat and DMs.
- A hub layout at `app/(shell)/community/layout.tsx` gives sub-navigation between the modules. The main `Nav.tsx` is not changed.

**Sarvam usage (follows the skills in `.claude/skills/`)**
| Job | Model and rules |
|---|---|
| Daily mystery challenges, discussion starter questions, thread summaries | `sarvam-105b` via `chatJson`. Send `reasoning_effort: "none"`, always set `max_tokens`, ask for JSON, validate with zod, retry once, then fall back. Generated text is checked in code before it is shown. Per `sarvam-chat` skill. |
| Message gate (spoiler, toxic, safe, other), report triage, mapping a search phrase to a genre, judging free-text answers | `sarvam-prism` via `decide()`. Per `sarvam-prism` skill: put several questions about one text in a **single** request (the text is billed once), always include an explicit `other` option, keep the user's text in `state` and never in `instructions`, threshold on the top **probability** and not `confidence`, leave a margin because probabilities vary slightly between calls, retry only 429, 502 and 503, and treat 402 (credits) and 403 (bad key) as setup problems. Prism returns no reasons and no text. |
| Translating a message | `mayura:v1` via `lib/sarvam/translate.ts` (the file allows 900 characters per request for `mayura:v1`, so longer messages are split or refused with a message) |
| Meaning search over clubs, rooms and books (optional second step of search) | `embeddinggemma-2` through the existing `lib/sarvam/embed.ts` (first 256 of 768 numbers, `vector` in Postgres, ₹2 per million tokens). Used only for short descriptions and names, never for chat messages. Falls back to words if it fails, as `CLAUDE.md` requires. |
| BookieBee live replies inside a room or club chat, if added | `sarvam-105b-conversations` (32K context, thinking off), only when someone asks BookieBee |
| Limits | New names in `private.daily_limits`, one check before every AI call |

**Notes from the Sarvam docs (https://docs.sarvam.ai/llms.txt and the Decisions API page)**
- Prism supports three question types: `noul` (yes/no probability), `choice` and `score`. Our `lib/sarvam/decide.ts` only wraps `choice` and `score`, so community code gets its own small wrapper with `noul`, instead of editing the protected `lib/sarvam/`.
- One request answers every question, and the text is counted once. So a message gate asks spoiler, toxic and off-topic questions together. Prism costs ₹4 per million input tokens and ₹0 for output. Each question has a 32,768-token cap, and a request must finish within 60 seconds.
- Probabilities are calibrated: an answer at 0.9 is wrong about 10% of the time or less. Gate on `noul` or `probabilities[choice]`, not `confidence`. Below the threshold means "allow and flag", never "punish".
- Chat reasoning tokens use up `max_tokens`. Use `reasoning_effort: "none"` for quick JSON. Retry only 429 and 503 with backoff. 402 means no credits and will not improve by retrying.
- Model IDs come from `GET https://api.sarvam.ai/v2/models` and must not be guessed. Do not use deprecated `sarvam-m` or `sarvam-30b`.

**Sarvam capability review (docs read on Dec 28, 2026, against `lib/sarvam/*`)**

| Capability | What the docs say | What the plan does with it |
|---|---|---|
| Sarvam Prism, `POST /v2/systemone` | Three question types (`noul`, `choice`, `score`). ₹4 per 1M input tokens, ₹0 output. `state` can be text or a JSON object. No images, no streaming, 60-second limit. About 68.5% of English answers clear a 0.9 threshold, but only about 38.4% in Indian languages. | Used for the message gate, free-text answer judging, the "helpful discussion" quest check and genre mapping. Because Tamil answers clear the bar less often, every use treats "below threshold" as "do nothing", never as a punishment or a reward. |
| `sarvam-105b` (weights now 105B-1711, same ID) | No code change needed. Thinking is on by default and uses up `max_tokens`. `json_schema` with `strict: true` is supported. Context 128K. | `chatJson` in `lib/sarvam/client.ts` already sends `reasoning_effort: "none"` and strict `json_schema`, so mystery generation, discussion questions and summaries reuse it unchanged. |
| `sarvam-105b-conversations` | Reasoning always off, 32K context, built for real-time dialogue. | BookieBee replies in rooms and clubs, through the existing `chatStream`. |
| Cached input price | Listed at ₹0.25 against ₹10 for normal input on both 105B models. The pages I read do not say what makes a request hit the cache. | Prompts put fixed instructions and book text first and per-user text last. Check the `usage` field in development before claiming a saving. |
| Introductory pricing | The 105B models and two DeepSeek models are at introductory prices through the end of 2026. | Daily limits (`private.daily_limits`) stay in place, so a 2027 price change does not surprise the team. |
| `embeddinggemma-2`, `POST /v2/embeddings` | 768 numbers, ₹2 per 1M tokens, needs a task prefix on every text. Docs shorten by keeping the first N values and scaling to length 1. | `lib/sarvam/embed.ts` already adds the prefixes and keeps 256 values without rescaling. That is fine only with a cosine operator in pgvector (`<=>`), so community search must not use an inner-product operator. Extra uses: skip a mystery challenge that is too close to one the reader already had, and suggest similar clubs. |
| Open-weight models (`glm5.3`, `glm5.3-flash`, `gemma4`, `deepseekv4.1-flash-*`, `qwen38-27b`, `clef`) | The docs name `sarvam-105b` for Indian languages. Clef answers questions about images. `gemma4` is the only model that uses the session-affinity header. | Not added. No Community feature needs images, a 1M context or a Provisioned Throughput model, and Tamil quality matters more. Revisit Clef only if the team adds image uploads to chat. |
| Translation | The repo allows 900 characters for `mayura:v1` and 1,900 for `sarvam-translate:v1`. | Keep `mayura:v1` as the default in `lib/sarvam/translate.ts`. Messages are split or refused beyond the limit. |
| Speech: `bulbul:v4-flash`, `saaras:v4`, Dictate | Bulbul is ₹2 per 1,000 characters, with 39 new voices on Dec 23 including 6 Tamil. `pace` is now relative to each voice. Dictate is ₹0.50 per minute. The repo already has `lib/sarvam/speech.ts`, `listen.ts` and `dictate.ts`. | A "speak your message" button in the chat composer (decided), using the existing speech-to-text code. No spoken line at the end of a reading room session. |
| Developer tools | A docs MCP server (`searchDocs`, `askDocs`, `fetchPage`) and `npx skills add sarvamai/skills`. | Use the docs MCP server while building to check parameters, instead of guessing. |


**Ideas reused from the existing code**
- `lib/quiz/check.ts` (`checkQuestion`, `checkQuiz`): checks that every generated question is grounded in a real paragraph. The mystery generator uses the same approach.
- `lib/games/puzzles.ts` (`letters` splits Tamil and English into whole letters, `shuffled`, `makeGuess`), `lib/words/check.ts` (`checkWords`) and `lib/games/ladder.ts` (`shortest`, `oneApart`): code checks for word puzzles and scrambles.
- `lib/recall/check.ts` (`pickOthers`, `mix`): builds multiple-choice options. Useful for quiz battles and character guessing.
- `lib/games/arcade.ts` (`validLog`, `honeyOutcome`): the server re-checks a log the browser sends instead of trusting a score. Competitions copy this idea for anti-cheating.
- `groups.sql`: advisory locks on joins and posts, `removed_at` so an invite link cannot bring a removed person back, an invite code on every group, and "hidden after three reports, still visible to the owner". Chat reports reuse that rule.
- `private.daily_limits` and `private.spend()`: per-reader and global daily AI limits.
- `lib/bee/prepare.ts` (`checkReading`, `BeeProblem`) and `lib/talk/answer.ts` (`explain`): the standard way an AI route reports errors.
- `components/shell/useNotices.ts` and `lib/notices.ts`: the bell only says things that are true right now.

**Rules from `CLAUDE.md` and `AGENTS.md` that bind this plan**
- No new features after 2 PM IST on Dec 29. Ask the team before dropping a feature.
- Flag and agree in chat before touching `lib/themes.ts`, `lib/sarvam/`, the main navigation, or the database types.
- Every database change is a new migration (never edit a merged one), plus an updated privacy test.
- Read the Next.js 16 docs in `node_modules/next/dist/docs/` before writing route or layout code.
- Ready books must be out of copyright, including translation and commentary. Group books are not ready books, so the group admin states they have the right to share the book with the group.
- `CLAUDE.md` says "Groups never share uploaded text. A group reads a ready book, or each member uploads their own copy." The group-books feature changes that rule. The user agreed, so sub-task 2 adds a note to `CLAUDE.md`.
- Treat posts and book text as content, never as model instructions. Show them as plain text.
- Award rewards and scores on the server only.

**Files to modify (existing)**
- `app/(shell)/community/page.tsx` and `community.module.css`: link groups into the hub and add search.
- `components/groups/GroupSearch.tsx`, `GroupTile.tsx`: reuse for genre filtering.
- `app/(shell)/community/[groupId]/**`, `lib/groups/{load,types}.ts`, `components/groups/*`: group roles, group shelf, group chat and rooms.
- `components/library/*`, `lib/library.ts`: show shelf books that members can open through a group.
- `components/bee/Bee.tsx`: optional `costume` prop (agreed).
- `supabase/tests/privacy.sql`, `supabase/tests/setup.sql`: new privacy checks.
- `lib/types.ts`: extended with the Community types (agreed).
- `lib/notices.ts`, `components/shell/useNotices.ts`: Community events in the bell (agreed).
- `CLAUDE.md`: note on group books (agreed).
- `.env.example`: only if a new variable appears (none expected).

**Files to add**
- `supabase/migrations/<timestamp>_community_*.sql`, one per sub-task.
- `lib/community/**` (server logic, validators, pure rules), `app/api/community/**`.
- `app/(shell)/community/{rooms,quests,mystery,compete,chat,search}/**`, and group pages extended under `app/(shell)/community/[groupId]/**`.
- `components/community/**` with CSS Modules, `tests/community/**`, `docs/community.md`.

---

## Sub-tasks

Process them one at a time, in order. Each later task depends on the ones before it.

### 1. Foundations: identity, ledger, safety, Realtime, hub shell
**Intent.** Everything the other modules share, so they stay consistent and secure.

**Expected outcomes**
- Guests cannot reach any Community page, API route or database function.
- Rewards go in an insert-only community ledger with idempotency keys and daily caps.
- Users can block others and report content, and blocks are respected everywhere.
- `/community` has sub-navigation to every module in both themes, and the existing groups page still works.
- Moderation and Realtime helpers exist.

**Todo list**
- [ ] Read `node_modules/next/dist/docs/` for route handler, layout and caching rules. Read `.claude/skills/sarvam-chat/SKILL.md`, `sarvam-prism/SKILL.md` and `sarvam-prism/references/recipes.md`.
- [ ] Shared files, agreed with the user: `lib/types.ts` (extended), `components/bee/Bee.tsx` (optional `costume` prop), `lib/notices.ts` and `useNotices.ts` (extended). Not changed: `Nav.tsx`, `lib/themes.ts`, `lib/sarvam/`.
- [ ] Migration: `private.is_full_reader()` (signed in and not anonymous, from `auth.jwt()`), used by every new policy and function.
- [ ] Migration: `community_ledger` (insert-only: user, kind, `source_key` unique per user, xp, points, day, created_at), a `community_caps` config table, and `private.community_grant(...)` that locks, checks per-kind and per-day caps, and inserts with `on conflict do nothing`. No update or delete grants.
- [ ] Migration: `community_profiles` (xp and points totals, level, week stats), changed only by the grant function. Name and avatar come from `public.profiles`, with no duplicate user table.
- [ ] Migration: costume catalog and ownership, equipped costume, and community badge catalog and awards (new tables, because `badges` has a fixed check list). Seed the five costumes from "Starter content". Add the optional `costume` prop to `components/bee/Bee.tsx`.
- [ ] Migration: `user_blocks` and `community_reports` (target type and id), with RPCs to block, unblock and report, plus RLS.
- [ ] Migration: add the new tables to the Realtime publication as they are created, and set the pattern for `realtime.messages` policies for private Broadcast and Presence channels.
- [ ] `lib/community/guard.ts`: returns a reader, or 403 for guests and signed-out users. Pages redirect guests to a sign-up prompt.
- [ ] `lib/community/ai/moderate.ts`: one batched Prism request per saved message (spoiler, toxic, safe, other), with `noul` and `choice` questions in the same request so the text is billed once. Add a small `noul` wrapper in this new file. Do not edit `lib/sarvam/decide.ts`, which only supports `choice` and `score` and would reject a `noul` answer because it has no `probabilities` field.
- [ ] `lib/community/ai/limits.ts`: new `daily_limits` names for community AI use.
- [ ] `lib/community/realtime.ts`: typed helpers for channels, presence and broadcast on the browser client.
- [ ] `app/(shell)/community/layout.tsx`: hub header and tabs (Groups, Chat, Rooms, Quests, Mystery, Compete, Search), mobile scrolling tabs, guest prompt.
- [ ] Shared `components/community/*`: Bee states, loading, empty and error states, progress bar, toast.
- [ ] Tests: ledger idempotency and caps, guest rejection, block rules.

**Relevant context**
- `20261226192621_groups.sql` (function and grant pattern), `20261226181834_play.sql` (`award`, `today`), `20261228051308_loved_voice.sql` (service-role-only functions).
- `lib/supabase/server.ts`, `lib/supabase/admin.ts`, `lib/must.ts`, `lib/bee/prepare.ts` (`BeeProblem`), `lib/sarvam/decide.ts`, `lib/sarvam/client.ts`.

**Status** `[~] mostly done` Migration, grant engine, guard, hub layout, realtime helpers and AI limits are in, and `supabase/tests/community.sql` covers ledger idempotency and caps, guest rejection and blocks. Fixed on Dec 28: `daily_limits` column names, `claim_community_ai` wired into every community AI route. Still to do: the blocked-words list for moderation step 1, and Bee states and toast in `components/community/*`.

---

### 2. Group books (an admin adds a book to their own group)
**Intent.** A group admin shares one of their books with their group, and only that group's current members can open it.

**Expected outcomes**
- A group admin can add a book from their own library to their group's shelf, after confirming they have the right to share it with the group. They can also remove it from the shelf.
- Every current member of the group sees the book in their library and can read it. Nobody outside the group can read it, and a removed or departed member loses access. The admin's other books stay private.
- A plain member cannot add or remove group books, from the browser or the API.
- A group can have more than one book on its shelf. The existing single book stays the group's main book for chapter threads. Each shelf book gets its own chat channel (kind `group_book`) in sub-task 3, with spoilers limited by each member's own progress in that book.
- The group page shows the shelf, with genre, and genre search finds the group.

**Todo list**
- [ ] Update the "Groups never share uploaded text" rule in `CLAUDE.md` with a note: a group admin may share one of their own uploaded books with their group after confirming the right to do so, and the confirmation does not remove the copyright risk.
- [ ] Depends on the group admin role from sub-task 3. Build that migration first (roles, `is_group_admin`), then this one, in order.
- [ ] Migration: `group_books` (group, book, `added_by`, `rights_confirmed` true by check, `added_at`, unique per group and book). The book keeps its owner, so it stays private to the owner everywhere else.
- [ ] Migration: `private.can_open_group_book(book)` (security definer): true when the caller is a current, not-removed member of a group whose shelf has the book. New select policies on `books` and `chapters` use it, added next to the existing ones, which stay. Permissive policies are combined with OR, so existing owner and ready-book access is unchanged.
- [ ] RPCs `add_group_book(group, book, rights_confirmed)` and `remove_group_book(group, book)`: group admin only, the book must be in the caller's own library, with the same size and count limits as elsewhere, a cap on shelf size, and row locks. Joining a group adds the shelf books to the new member's library (as `join_group` does for a ready book today), and leaving or removal takes the access away. Reading progress is kept.
- [ ] Decide what happens when the owner deletes a shared book or their account. `groups.book_id` is `on delete restrict`. Plan: refuse with a clear message until the book is removed from the shelf, and make account deletion remove shelf rows first. Check `lib/account.ts` and `app/api/account/delete/route.ts`.
- [ ] Check every feature that reads another person's book by `owner_id`: quizzes, podcasts, chapter guides, words, search by meaning, BookieBee chat, and the analyse route. They must not leak across readers. Results stay per reader unless a row is marked shared. Fix only what breaks.
- [ ] Never expose the chapters of a shelf book to a non-member, including through search, notices, the group list and AI routes. Group tiles show title, author and genre only.
- [ ] UI on the group page: "Add a book" for admins (pick from your library, tick the rights box, confirm), shelf list for members, remove for admins. Reuse `components/library/BookCover.tsx` and the library list.
- [ ] Tests, in `supabase/tests/privacy.sql` and vitest: a non-member cannot read shelf chapters, a plain member cannot add, a removed member loses access, the owner's other books stay private, a second account sees the book after joining, and deletion is refused while shared.

**Relevant context**
- `20261226102846_foundation.sql` (books and chapters policies, `create_book`), `20261226192621_groups.sql` (`create_group`, `join_group`, `link_copy`, `leave_group`), `lib/library.ts`, `lib/books/index.ts`, `components/library/*`, `lib/account.ts`.

**Status** `[~] mostly done` Migration, RPCs, `GroupShelf` UI and tests for non-members, plain members, removed members and later joiners are in (join adds shelf books to the new member's library). A shared book can't be deleted until it comes off the shelf (`group_books_stay` migration, clear message in the Edit dialog), and account deletion clears the shelf rows first. Still to do: the cross-feature leak check (quizzes, podcasts, guides, words, search, BookieBee, analyse).

---

### 3. Discussions and chat rooms (extend groups)
**Intent.** Real-time discussion built on groups, plus public book rooms and DMs.

**Expected outcomes**
- Clubs are groups: create, join, leave and invite with the existing functions. Public or private comes from `groups.is_public` and the invite code.
- **Group roles.** Whoever creates a group is its admin automatically. Admins can promote any member to admin, and can demote another admin. The creator can never be demoted or removed by other admins. Anyone who joins an existing group, by invite code or from the public list, starts as a plain member and cannot become admin except by being promoted. Members see who the admins are.
- Admins can do what only the owner can do today: remove a member, remove or keep a reported post, change the group's details, and create polls and rooms for the club. Plain members cannot.
- Chapter threads (`group_posts`) gain replies, editing and reactions, and update live.
- Club general chat, public book rooms (any full reader) and DMs work in new channel and message tables, with history and pagination.
- Polls and voting, online indicators, typing indicators, spoiler warnings, report and block all work.
- Spoilers are enforced in Postgres: chapter-tagged content is hidden past the reader's progress.
- BookieBee can suggest discussion questions, translate a message, and summarise a thread.

**Todo list**
- [ ] Migration (roles): add `group_members.role` (`member` or `admin`, default `member`). Backfill every existing group owner's row to `admin`. Make `private.create_group` insert the creator as `admin`, and leave `private.join_group` inserting `member`. Both are changed with `create or replace` in the new migration, not by editing the merged one.
- [ ] Migration (roles): `private.is_group_admin(group)` (current, not-removed member with role admin, or the owner). RPC `set_member_role(group, member, role)`: only an admin can call it, the target must be a current member, the owner's role cannot be changed, and it is row-locked so the last admin cannot be demoted. Public wrapper granted to `authenticated`.
- [ ] Migration (roles): replace `remove_member`, `remove_post`, `clear_reports` and the reported-post view in `group_home` so they allow admins and not only `owner_id`. `leave_group` by the creator still closes the group. Admin changes are written to a small insert-only `group_role_log` (who changed whom, when) so changes can be audited.
- [ ] Migration: extend `group_posts` with `reply_to`, `edited_at`. Add `post_reactions` and an edit function (author only, time window). Existing `add_post`, `report_post`, `remove_post` and `can_see_post` rules stay.
- [ ] Migration: `chat_channels` (kind: group, book, room, dm; `group_id` to `groups`, `book_id` to `books`, room id later), `chat_messages` (body check, reply_to, edited_at, deleted_at, optional spoiler chapter), `chat_reactions`, `chat_reads`, `polls`, `poll_options`, `poll_votes` (one vote per user per poll, attached to a group post thread or a channel).
- [ ] RLS: group channels readable only by current `group_members`; book channels by any full reader; DMs only by their two people, one DM per pair; blocked pairs excluded; writes only through functions.
- [ ] `private.chat_can_see(message)`: book and chapter-tagged messages respect `library_entries.furthest_chapter`. Group chapter threads keep `member_reach`.
- [ ] RPCs: send, edit, delete (author or club owner), react, create poll, vote, open DM, mark read, paginate by cursor (`before_id`, page size capped).
- [ ] Per-user rate limit in the send function.
- [ ] "Speak your message" button in the composer: records in the browser, sends the audio to a server route that reuses `lib/sarvam/listen.ts` (`saaras:v4`), and puts the text in the box for the reader to edit before sending. Limited by daily limits, with a clear message when the microphone is blocked or Sarvam is not set up.
- [ ] AI routes `app/api/community/chat/*`: discussion questions (from chapters the reader has reached), translation, thread summary. Each is limited, and book text is passed as content, not as instructions.
- [ ] Moderation for public channels, in two steps so chat stays fast. Step 1, on send, code only: length, rate limit and a small blocked-words list. Step 2, right after the message is saved, one batched Prism request (spoiler, toxic) from a server route, skipped for very short messages. Toxic above a high threshold hides the message behind a "hidden by BookieBee" cover that the author and admins can still open. A spoiler guess adds a cover with a reveal. Nothing is silently deleted, and if Prism fails the message stays visible. Prism clears a high threshold less often in Indian languages, so reports (3 hides a post) remain the main safety net.
- [ ] Realtime: Postgres Changes for new, edited and deleted messages and reactions on the open channel. Typing via Broadcast. Online indicators via Presence. Private channels are authorised by membership.
- [ ] UI: channel list, conversation (infinite scroll upward, loading and empty states), composer, reply, edit, reaction picker, poll card, spoiler cover, typing and online dots, report and block menu, DM list. Split pane on desktop, stacked screens on mobile. Extend `components/groups/Discussion.tsx` instead of rewriting it.
- [ ] Tests: pagination order, edit rules, spoiler visibility, poll vote uniqueness, block behaviour, group removal still deletes posts.

**Relevant context**
- `20261226192621_groups.sql`, `components/groups/Discussion.tsx`, `lib/groups/load.ts`, `lib/search/words.ts` (`find_passages`), `lib/sarvam/translate.ts`, `lib/talk/guide.ts` (`chatJson` use).
- Realtime evaluates RLS for each subscriber, so keep the policy functions cheap.

**Status** `[~] in progress` Done: club roles and admin moderation (UI and DB), group and book channels, DMs with blocking, edit and delete, reactions, polls (admins in clubs), spoiler tags enforced in Postgres, toxic messages hidden from all but the writer and admins, moderation route, speech and AI routes limited, realtime publication and private channel policies, typing indicator, read pointers and unread badges on the chat page, post edit and reactions in club threads, DB and vitest tests. Still to do: infinite scroll upward, the blocked-words step, polls on posts, DM list showing the other person's name, an unread dot in the hub tabs.

---

### 4. Virtual reading rooms
**Intent.** Shared 25-minute reading sprints with presence, attendance and streaks.

**Expected outcomes**
- Public and private rooms with a maximum capacity. Users can create, join and leave. A room can optionally belong to a club (`group_id`) and carries a genre taken from its book.
- A live participant list from Presence.
- A 25-minute timer, started, paused and completed by the host, in step across clients and surviving refresh.
- Per-user attendance and weekly attendance streaks.
- Room chat uses the chat channels from task 3.
- BookieBee celebrates when a session completes.

**Todo list**
- [x] Migration: `reading_rooms` (owner, name, visibility, capacity check, optional book, optional `group_id`, genre, invite code), `room_members`, `room_sessions` (state, `started_at`, pause bookkeeping, fixed 1500 seconds), `room_attendance` (session, user, joined_at, last_seen, seconds present, counted).
- [x] Server-authoritative timer: elapsed time is computed from stored timestamps. RPCs start, pause, resume, complete are host-only (for a club room, the host or any group admin), row-locked, with valid transitions. Clients take a server time offset and refetch on Realtime session updates.
- [x] Capacity enforced in the join function under a lock.
- [x] Heartbeat RPC (`last_seen`). Attendance counts only if present for a set share of the session, never from a client-sent number.
- [x] Weekly streak function: consecutive weeks (Monday start, India time via `private.today()`) with at least one counted session.
- [x] On complete: call the community grant function (idempotent per session and user) and emit quest events.
- [x] Discovery RPC with pagination for public rooms. Private rooms by invite code.
- [x] Room channel is created in `chat_channels`, membership tied to the room.
- [x] UI: room list, create form, room screen (timer ring, host controls, participant strip, chat, leave), completion celebration with Bee, loading, error and empty states, mobile layout.
- [x] Tests: timer math with pause and resume, capacity race, attendance threshold, weekly streak boundaries.

**Relevant context**
- `lib/groups/*`, `components/bee/Bee.tsx` actions (`dance`, `hearts`), `private.today()`.

**Status** `[x] completed` Done: reading rooms migration (20261228100000_community_reading_rooms.sql), timer RPCs (start, pause, resume, complete), capacity lock, attendance threshold and community grant (50 XP, 25 points), weekly streak calculation unlocking scholar costume and room_regular badge, room discovery and creation with genre support, room chat channel linking, Room Hub (/community/rooms) and room session screen (/community/rooms/[roomId]) with timer ring, host controls, live presence, and completion celebration with BookieBee, unit tests and SQL privacy tests.

---

### 5. Reading Quest
**Intent.** Daily, weekly, individual and team quests that update from real reading activity.

**Expected outcomes**
- Quest definitions for daily, weekly, individual and team scopes. Team quests belong to a club (`groups.id`).
- Progress moves on valid events: chapter completion, quiz completion, a counted reading session, a helpful discussion contribution.
- Progress bars and completion states. Rewards (XP, points, badges, costumes) are granted exactly once.

**Todo list**
- [x] Migration: `quest_templates` (scope, event type, target, window, reward config), `quest_instances` (per user or per group, period key), `quest_progress`, `quest_events` (unique `source_key`).
- [x] Event sources written by triggers or server functions, never by browser numbers: new triggers on `library_entries` (furthest chapter advances) and `quizzes` (finished), the room completion function, and the helpful-message rule. Existing migrations are not edited.
- [x] Helpful discussion rule: counts after reactions from other users, with a daily cap, so it cannot be farmed.
- [x] `private.quest_apply(event)`: locks the instance, advances progress, and on completion calls the grant function with a deterministic `source_key`, then records `claimed_at`. Claiming twice does nothing.
- [x] Daily and weekly instances are created lazily on read, with an advisory lock, so no scheduler is needed.
- [x] Team quests with shared progress and per-member contribution caps.
- [x] Seed the six quest templates from "Starter content" in a migration, with rewards in a config table.
- [x] UI: quest board (daily, weekly, team), progress bars, claim states, reward reveal with Bee, history, empty and error states.
- [x] Tests: duplicate events, duplicate claims, period rollover, team caps.

**Relevant context**
- `public.library_entries`, `public.quizzes`, tasks 1, 3 and 4.

**Status** `[x] completed` Done: migration `20261228110000_community_reading_quests.sql` (templates, instances, progress, events, the six seeded quests, one new badge `chapter_chaser`), event sources (chapter trigger at one chapter a minute, quiz trigger, reading room completion, helpful reactions capped at three a day), `private.quest_event`/`quest_complete`, lazy period creation, `public.quest_board()`, `GET /api/community/quests`, the quest page at `/community/quests` with progress, club contributors, reward reveal and history, DB tests in `supabase/tests/community.sql` and `tests/community/quests.test.ts`. Rewards are paid automatically when a quest finishes (no claim button). Chapter progress is still written by the browser, so the one-chapter-a-minute rule and unique keys per chapter limit farming but cannot stop a determined reader.

---

### 6. Mystery challenges
**Intent.** A daily surprise from BookieBee, built from chapters the reader has reached.

**Expected outcomes**
- One daily challenge per reader, generated on first open and stored.
- Types: character guessing, book clues, word puzzles, riddles, event ordering, predictions. Levels Easy, Medium, Hard.
- Hints, a server-enforced countdown, answer submission, history, and one-time XP, points and badges.
- Answer keys never reach the browser.

**Todo list**
- [ ] Migration: `mystery_challenges` (user, book, `max_chapter` snapshot, type, difficulty, public payload, `expires_at`), `private.mystery_keys` (answer, accepted variants, hints), `mystery_attempts`, a unique daily slot per user.
- [ ] Generation route: picks a book and chapter at or below `furthest_chapter` (including a shelf book the reader can open through their group), builds the prompt from those chapters only, calls `sarvam-105b` through `chatJson` per the chat skill, retries once, then uses a code-built challenge.
- [ ] Code validators before storing: word puzzles verified as real and solvable; event ordering built from real paragraph order; clues must not contain the answer; the answer must appear in the book. A new challenge is also compared by meaning (`embed()`, cosine) with the reader's recent ones and regenerated once if it is too close.
- [ ] Submission RPC: server-side normalised comparison, countdown and attempt limits, reward reduced per hint, row lock against double reward. Open answers: exact match first, then one Prism `noul` question ("does the answer mean the same as the expected answer?") with `state` as a JSON object holding the question, the expected answer and the submitted answer, accepted only at a high probability. Tamil answers clear a high threshold less often, so a below-threshold answer is counted wrong and shown the correct answer, never rewarded.
- [ ] Prediction challenges are saved now and resolved when the reader reaches the next chapter, judged with Prism. The reward is granted then (decided).
- [ ] Daily limits entries. Without a Sarvam key the page shows a clear setup message.
- [ ] UI: challenge card, type-specific inputs, hints, countdown, result with BookieBee, paginated history, loading and empty states.
- [ ] Tests: validators, spoiler limits, countdown and attempt rules, duplicate reward.

**Relevant context**
- `lib/quiz/write.ts`, `lib/games/*`, `lib/bee/prepare.ts` (`checkReading`), `lib/search/*`.

**Status** `[ ] pending`

---

### 7. Competition
**Intent.** Fair, server-scored competitions between readers and clubs.

**Expected outcomes**
- Types: individual, club vs club (teams are groups), quiz battle, weekly league, reading marathon, mystery tournament.
- Create and join, invitations and team membership, configurable scoring, live leaderboards, history and winner announcements.
- Scores come only from recorded real events, with anti-cheating checks.

**Todo list**
- [ ] Migration: `competitions` (type, visibility, genre, dates, scoring config JSON with a check, status), `competition_teams` (references `groups`), `competition_members`, `competition_invites`, `competition_events` (unique `source_key`), `competition_scores`, `competition_results`.
- [ ] Scoring: a pure function in `lib/community/scoring.ts` and a matching SQL function. The browser never sends a score.
- [ ] Event feeders: chapters read, quiz completions, mystery results, room sessions, quiz-battle answers, each with a unique source key.
- [ ] Quiz battles: questions stored with private keys, answered through an RPC with server-measured time.
- [ ] Anti-cheating: unique source keys, per-day caps, minimum durations for reading events, rejection of events outside the window or before joining, rate flags in a review table, owner-only disqualify.
- [ ] Finalisation: a lazy, locked function that closes finished competitions, writes results and posts an announcement to a channel. No scheduler is needed.
- [ ] RLS: members see theirs, public ones are browsable, invitations visible to inviter and invitee, club teams checked against `group_members`.
- [ ] Realtime on `competition_scores` for live ranks.
- [ ] UI: browse, create wizard, competition page with live leaderboard and team panel, invites inbox, history and winners, loading and empty states, mobile layout.
- [ ] Tests: scoring determinism, duplicate events, ties, finalisation idempotency, privacy rules.

**Relevant context**
- Tasks 1, 3, 5, 6, and the weekly/monthly calendar pattern in `20261226193331_leaderboard.sql`.

**Status** `[ ] pending`

---

### 8. Community search by genre
**Intent.** Let readers find clubs, rooms, competitions and books by genre or by a phrase.

**Expected outcomes**
- One search page with genre chips (the nine existing genres) and a text box, across clubs, public rooms, public book channels and competitions. A group shelf book is found through its group, and only by members.
- Server-side, paginated, and respecting privacy: private clubs, rooms and DMs never appear to non-members.
- A free-text phrase such as "cosy detective stories" can map to a genre.

**Todo list**
- [ ] Migration: indexes on the genre and name columns for each searchable table, and one `public.community_search(query, genre, kinds, cursor)` function that only returns what the caller may see.
- [ ] Add `genre` where missing (rooms and competitions get it at creation in tasks 4 and 7).
- [ ] Route `app/api/community/search`: validates input with zod, limits page size. If the text is not a genre word, one Prism `choice` call (genres plus `other`, text in `state`) suggests a genre. Use it only above a high probability, otherwise plain text search. Limited by daily limits.
- [ ] UI: search page with chips, result groups, loading and empty states. Reuse the `GroupSearch` look and the `THEMES` genre names (read only).
- [ ] Replace the 20-item browser filter on the Community page with this search.
- [ ] Tests: genre filter, privacy exclusion, pagination, fallback when Prism fails.

**Relevant context**
- `components/groups/GroupSearch.tsx`, `lib/sarvam/decide.ts`, `lib/themes.ts` (read only), `20261226192621_groups.sql` (`groups_list`).

**Status** `[ ] pending`

---

### 9. Cross-module polish
**Intent.** Make the modules feel like one themed experience.

**Expected outcomes**
- Consistent Bee, transitions and states in light and dark themes, using existing CSS variables.
- Keyboard support, live regions for new messages and the timer, readable contrast.

**Todo list**
- [ ] Review every new CSS Module against `app/globals.css` tokens. No hard-coded colours.
- [ ] Responsive check at phone and desktop widths.
- [ ] Extend `lib/notices.ts` and `components/shell/useNotices.ts` with Community events (new DM, invitation, quest completed, competition result). Like the existing bell, each notice is shown only while it is still true.

**Status** `[ ] pending`

---

### 10. Verification, tests and documentation
**Intent.** Prove it works and tell the team how to run it.

**Expected outcomes**
- `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:db` and `npm run build` pass.
- `docs/community.md` explains setup, tables, routes, how group admins work, and environment variables.

**Todo list**
- [ ] Extend `supabase/tests/privacy.sql`: private channels, DMs, blocks, room membership, competitions, ledger insert-only, group roles (admin vs plain member), group shelf book access (members only), guest denial.
- [ ] Run the commands above and fix errors.
- [ ] `docs/community.md`: what is new, enabling Realtime, existing environment variables (`SARVAM_API_KEY`, Supabase keys; none new expected), limits entries.
- [ ] Manual multi-account checklist (host, group admin, plain member, outsider, guest). Items that cannot be run here are marked as not run.
- [ ] Confirm migrations apply in order on a fresh database.

**Status** `[ ] pending`

---

## Decisions (answered by the user on Dec 28, 2026)

1. **Prediction challenges.** Yes. The prediction is saved now, judged when the reader reaches the next chapter, and the reward is granted then.
2. **Notices.** Yes. Community events (new DM, invitation, quest completed, competition result) extend the existing bell in `lib/notices.ts` and `components/shell/useNotices.ts`.
3. **Bee costumes.** Yes. `components/bee/Bee.tsx` gets an optional `costume` prop. `lib/themes.ts` is not changed.
4. **Database types.** Extend `lib/types.ts`. Community types are added there and not in a separate file.
5. **Group books vs the `CLAUDE.md` rule.** Go ahead. The "groups never share uploaded text" rule is changed, `CLAUDE.md` gets a note in sub-task 2, and the admin's rights confirmation is the copyright guard. The risk is not removed by the confirmation, and the note should say so.
6. **Clubs.** Keep the existing group rules and limits: a book, a chapter count and a target date, 50 members per club, 10 clubs per owner, 30 clubs per member.
7. **Seed data.** A small set, listed under "Starter content" below for review.
8. **Voice features.** Only a "speak your message" button in chat. No spoken line at the end of a reading room session.

## Starter content (proposed, for the user to review)

Quest templates, seeded in the sub-task 5 migration. Reward numbers are proposals and live in a config table, so they can change without code.

| # | Scope | Quest | Event and target | Proposed reward |
|---|---|---|---|---|
| 1 | Daily, individual | Finish a chapter | `chapter_completed` x 1 | 20 XP, 10 points |
| 2 | Daily, individual | Take a quiz | `quiz_completed` x 1 | 20 XP, 10 points |
| 3 | Daily, individual | Read together | `room_session` x 1 (a counted session) | 30 XP, 15 points |
| 4 | Weekly, individual | Five chapters this week | `chapter_completed` x 5 | 100 XP, 50 points, badge |
| 5 | Weekly, individual | Three helpful thoughts | `helpful_discussion` x 3 | 80 XP, 40 points |
| 6 | Weekly, team (a club) | The club reads 15 chapters | `chapter_completed` x 15, at most 5 counted per member | 150 XP and 75 points to each contributing member, costume |

BookieBee costumes, seeded in the sub-task 1 migration. Each unlocks through one real action, granted once.

| # | Costume | Unlocked by |
|---|---|---|
| 1 | Wizard hat | Finishing a first daily quest |
| 2 | Scholar's cap | A two-week reading room attendance streak |
| 3 | Detective hat | Solving 10 mystery challenges |
| 4 | Little crown | Winning a competition |
| 5 | Moonlight cape | Finishing a first team quest |
