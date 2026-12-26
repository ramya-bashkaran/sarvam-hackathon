# Readora Foundations Plan (roadmap sections 1 to 3)

## Overview

**Goal:** Build the first three areas of [`roadmap.md`](roadmap.md) on the chosen stack: accounts, onboarding and profiles (with a user-created avatar), personal library and book uploads, and AI book analysis with automatic categorisation.

**Stack (confirmed by the user):** Next.js + React (frontend), Python FastAPI (backend), PostgreSQL (database), Sarvam AI for all AI work.

**Product name (confirmed):** Readora. The AI companion is BookieBee. The existing `README.md` still says PageWise and is updated in sub-task 9.

**Scope:** Roadmap sections 1, 2 and 3, the UI/UX foundations they need (design system, app shell, themes, accessibility), reading streaks and notifications, and a backend test suite. Genre-aware themes (section 4), BookieBee chat (section 5) and later sections are out of scope. The analysis output from sub-task 4 is designed so they can use it later.

### Verified Sarvam facts that shape the design

Source: https://docs.sarvam.ai/doc-ai/getting-started/overview and its quickstart and limits pages.

- Document AI **Parse** returns the whole document as Markdown, HTML or JSON, keeping headings, tables and reading order. Endpoint `POST /doc-ai/v1/job/parse`. The Python SDK is `sarvamai` 0.1.52 or later, called as `client.doc_ai.parse(...)`.
- Document AI jobs are **asynchronous**: submit, poll status every few seconds until `completed`, `partially_completed`, `failed` or `rejected`, then download or fetch results.
- Parse accepts **PDF, PNG, JPEG, TIFF, DOCX and ZIP** of page images. It does **not** accept **EPUB or TXT**, so those need parsing in FastAPI.
- Parse is limited to **20 pages per request** and 100 MiB per file. A longer PDF must be cut into chunks (the docs show `pypdf`), submitted as one job per chunk, and joined in page order.
- Parse takes a `language` parameter, for example `hi-IN`, set to the document's main language. It supports 22 Indian languages plus English.
- Sarvam keeps Document AI output for **8 days**, so Readora must store extracted text itself.
- Rate limit for Parse on pay-as-you-go is 200 requests per minute. Status polling is limited to 6,000 requests per minute across the organisation. A `429` returns a `Retry-After` header.
- **Sarvam has no image-generation model**, so the avatar feature is a layered SVG builder, not generated images.
- Text analysis uses `sarvam-105b` (128K context, OpenAI-compatible chat completions). Authentication header is `api-subscription-key`.

### Design decisions (confirmed)

- **Avatar:** layered builder in the browser. The user picks traits (face, hair, colours, accessories) and the avatar is rendered as SVG. A `sarvam-105b` call turns a text description such as "a calm reader with round glasses" into a JSON set of trait choices, which the user can then edit.

### Architecture at a glance

- `web/`: Next.js app (sign-in, onboarding, profile and avatar builder, library, book detail with analysis review).
- `api/`: FastAPI app (auth, profiles, books, analysis jobs, Sarvam client wrapper).
- PostgreSQL: users, profiles, books, chapters, extracted text, analysis results.
- Book files: private per-user storage in an S3-compatible object store on the server (decided), used for analysis. Product: Supabase Storage (see database decision).
- Browser storage (decided): IndexedDB caches book files on the reader's device for offline reading. The server copy remains the source of truth, so a reader can sign in from any device and find their library.
- Background work: a Postgres-backed jobs table with a worker (replaces the separate queue service, to stay free and keep one provider). Details in the database decision below.

### Database and hosting decision (free tier, decided by the user)

**Choice: Supabase Free plan, for both PostgreSQL and file storage (user decision, replacing the planner's earlier Neon recommendation).** The code stays provider-neutral (plain Postgres via psycopg), so the provider can change later.

Supabase Free facts (verified in sub-task 2): 2 projects, 500 MB database and 1 GB file storage per project, 5 GB egress, 50,000 monthly active users, **no automatic backups**, and projects **pause after 7 days of inactivity**.

Why this works:
- It is hosted PostgreSQL, so it is reachable from wherever the app is opened, and users keep their data across devices.
- Supabase Storage is S3-compatible, so books need no second vendor.

Limits and risks to design around:
- **Idle pause.** A project with no activity for 7 days is paused. The app is unavailable until it is resumed. The scheduled call that triggers reminders should also touch the database. Verify that such a call counts as activity before relying on it, and resume the project manually before demos.
- **No automatic backups.** Run `scripts/backup.sh` regularly and keep the dump outside Supabase.
- **500 MB database.** Keep book files in Storage, not in Postgres, and store extracted text compactly.
- **1 GB file storage.** With the 25 MB upload limit this holds about 40 maximum-size books per project. Show storage usage and refuse uploads when the quota is near.
- **Connection strings.** Use the pooler (transaction mode) for `DATABASE_URL` and the direct or session string for `DATABASE_URL_DIRECT`. The direct host may be IPv6-only, in which case use the session pooler.
- Job polling should still run only while jobs are pending, to keep database activity low.

Queue decision: use a `jobs` table in PostgreSQL claimed with `FOR UPDATE SKIP LOCKED`. This removes the separate queue service and keeps everything on one free provider.

### Hosting, email and uploads decision (free tier, recommended by the planner)

Compared on current documentation: Render (https://render.com/docs/free), Fly.io (https://docs.fly.io/about/free-plan.md and https://fly.io/docs/about/pricing/), Railway (https://docs.railway.com/pricing/free-plan), Koyeb (https://www.koyeb.com/pricing), Vercel Hobby (https://vercel.com/docs/plans/hobby) and Resend free email (https://resend.com/pricing).

#### API host comparison (the goal is to avoid a long cold start)

| Host | Free offer | Cold start | Card needed | Main risk |
|---|---|---|---|---|
| **Fly.io** | Free plan gives $5 of usage per month with a card. A `shared-cpu-1x` 512 MB Machine running all month costs $3.69, so it fits. Up to 3 Machines, 1 member. | **None if the Machine stays running** (autostop off). | **Yes.** Without a card you only get a one-time $1 credit that expires in 7 days, and each Machine is stopped after 5 minutes. | If usage goes over $5, the org moves to Developer and the **whole month is billed** at standard rates. `fly deploy` makes 2 Machines by default (about $7.38), so use `--ha=false`. |
| **Render free** | Free web service, 512 MB RAM, 0.1 CPU, 750 hours per month. | Sleeps after 15 minutes idle, about **one minute** to wake. | The free page does not say; signup flow not verified. | Sleep, ephemeral disk, restarts at any time, SMTP ports blocked. |
| **Railway Free** | $5 of usage per month, no card. 1 project, up to 3 services, 0.5 GB RAM each. | Sleeps after 5 to 10 minutes without outbound traffic. Wake time is not stated. | No. | When the $5 runs out, services stop until the next cycle. A service holding an open database connection stays awake. |
| **Koyeb** | No free compute plan found on its pricing page (Pro is $29 per month plus compute). | n/a | n/a | Not free, so excluded. |

Decision (user): **Render free** for the API. The user cannot add a credit card and accepts the one-minute wake-up. Fly.io would avoid cold starts but needs a card. Railway Free also sleeps and stops entirely when its $5 runs out.

#### Full recommended stack

| Piece | Recommendation | Evidence and trade-offs |
|---|---|---|
| Next.js frontend | **Vercel Hobby** | Free plan. Includes 100 GB fast data transfer, 1,000,000 function invocations and 1,000,000 CDN requests per month. Functions run up to 300 seconds. Next.js is Vercel's own framework. |
| FastAPI backend | **Render free web service** | Free. 512 MB RAM and 0.1 CPU. 750 free instance hours per month. Spins down after 15 minutes without traffic and takes about one minute to wake. The filesystem is ephemeral and Render may restart the service at any time. Outbound SMTP ports 25, 465 and 587 are blocked. |
| Database and files | **Supabase Free** (decided above) | Render's own free Postgres expires after 30 days and has no backups, so it is not used. |
| Email | **Resend Free** | 3,000 emails per month, capped at 100 per day, sent over an HTTPS API (not SMTP, so Render's port block does not matter). |

Consequences for the design:
- **No data on the host disk.** All state is in the database, so restarts and spin-downs lose nothing. Uploads go straight from the browser to Supabase Storage with presigned URLs, so large files never pass through the API or the frontend host.
- **Cold starts.** The first request after idle takes about a minute. Show a clear "waking up" state, and warm the API before demos.
- **Jobs survive restarts.** Because Render can restart the service at any time, every job lives in the Postgres `jobs` table and is retried. While a book is analysing, the browser polls its status, which also keeps the service awake.
- **Scheduled reminders (Render free).** The API sleeps when idle and cannot run its own timer, so reminders must be triggered by an external scheduled call to a protected endpoint (for example a scheduled GitHub Actions workflow). Verify the schedule's reliability when implementing. The same call can double as a warm-up and as database activity.
- **Same-site cookies.** The frontend and API are on different hosts, so route API calls through the Next.js app (a rewrite or proxy) or use one custom domain, so the session cookie stays `Secure`, `HttpOnly` and `SameSite`.
- **Email limits.** At most 100 emails per day, so email reminders are opt-in, deduplicated and capped per user. Confirm what sender domain Resend Free allows for sending to arbitrary users before building (a verified domain may be needed; the Free plan allows 3 domains).
- **Render traffic rule.** Render may suspend a free service that starts an uncommonly high volume of outbound traffic. Keep file transfers out of the API (presigned uploads) to stay clear of it.

### Cross-cutting rules from the project security policy

- Sarvam key read from an environment variable only. `.env` files are already in `.gitignore`.
- Services bind to `127.0.0.1`. HTTPS and TLS 1.2+ for external calls, with timeouts.
- Check authorisation on every request. A user can only see their own books, notes and progress.
- Validate uploads on the server (type allowlist, size limit). Use parameterised queries.
- Hash passwords with a strong algorithm, session cookies `Secure`, `HttpOnly`, `SameSite`. Google and Apple sign-in use OpenID Connect.
- Containers (if added) use Red Hat UBI minimal images, a non-root user, and pinned latest-stable packages.
- Return generic errors to clients. Log details server-side, never secrets or personal data.

## Sub-Tasks

### 1. Project scaffold and foundations

- **Intent:** Create the monorepo skeleton, database setup and shared Sarvam client so later sub-tasks build on one base.
- **Expected Outcomes:**
  - `web/` and `api/` run locally and talk to each other.
  - PostgreSQL schema migrations run.
  - A single wrapper in `api/` calls Sarvam (chat completions and Document AI) using the env key.
  - Local run instructions exist.
- **Todo List:**
  1. Scaffold the Next.js + React app in `web/` and the FastAPI app in `api/`.
  2. Set up Supabase PostgreSQL (and Supabase Storage) access and migrations. Use the pooled connection string for the app. Keep connection strings in environment variables only.
  3. Add configuration loading from environment variables (Sarvam key, database URL, session secret).
  4. Add a Sarvam client wrapper with timeouts, retries on `429` using `Retry-After`, and generic error handling.
  5. Add a health endpoint and basic structured logging.
  5a. Add a `jobs` table and a worker that claims jobs with `FOR UPDATE SKIP LOCKED`, runs only while work is pending, and retries failed jobs.
  5b. Add a scripted `pg_dump` backup and restore procedure, since Free has only a 6-hour history window.
  6. Confirm current stable versions of each package before pinning, and commit lock files.
  7. Set up the backend test runner, a disposable test database and a fake Sarvam client (details in sub-task 8).
- **Relevant Context:** Empty workspace today (only `README.md`, `roadmap.md`, `.gitignore`). Security rules on packages and secrets apply.
- **Status:** [x] done

**Result and context for sub-task 2 onwards:**

- **Run instructions:** `api/README.md` and `web/README.md`. API: `cd api && uv sync && uv run python -m app.migrate && uv run uvicorn app.main:app --host 127.0.0.1 --port 8000`. Web: `cd web && npm install && npm run dev` (port 3000, proxies `/api/*` to `API_URL`, default `http://127.0.0.1:8000`, so cookies stay same-site).
- **Checks run:** `uv run pytest` (35 passed), `uv run ruff check .`, and in `web/`: `npm run typecheck`, `npm run lint`, `npm run build`. A local end-to-end run (migrate, backup, restore, API, web proxy `/api/health`) also worked. Real Neon and real Sarvam were not exercised, because no credentials were supplied.
- **Versions pinned (checked against PyPI and npm on 2026-12-26):** Python: fastapi 0.168.5, uvicorn 0.58.0, psycopg 3.3.11 (+ psycopg-pool 3.3.4), pydantic-settings 2.16.4, httpx 0.29.0, sarvamai 0.1.52; dev: pytest 9.2.0, httpx2 2.18.2 (Starlette's TestClient), ruff 0.17.8. Locked in `api/uv.lock`. Web: next 16.5.3, react and react-dom 19.3.1, typescript **6.0.3** (not 7.x: `eslint-config-next` 16.5.3 requires TypeScript below 6.1), eslint 10.17.0. Locked in `web/package-lock.json`. `npm audit` reports 0 vulnerabilities.
- **Environment variables** (`api/.env.example`, placeholders only): `DATABASE_URL` (Neon pooled), `DATABASE_URL_DIRECT` (migrations and pg_dump), `SARVAM_API_KEY`, `SESSION_SECRET` (32+ chars), `OBJECT_STORAGE_ENDPOINT`, `OBJECT_STORAGE_BUCKET`, `OBJECT_STORAGE_ACCESS_KEY_ID`, `OBJECT_STORAGE_SECRET_ACCESS_KEY`. `web/.env.example` has `API_URL`. `.gitignore` now allows `.env.example` and ignores `.venv`, `.next`, `backups/`.
- **Database:** plain SQL migrations in `api/migrations/NNNN_name.sql`, applied in order by `app/migrate.py` (no ORM, no Alembic). Add new tables as new numbered files, never edit applied ones. Use `app.db.get_pool()` (psycopg pool, dict rows, `min_size=0` so Neon can scale to zero, `prepare_threshold=None` for the Neon pooler). Use parameterised queries only.
- **Object Storage:** settings exist but no S3 client yet. Sub-task 3 adds one (for example `boto3`, verify the current version) and the presigned upload flow.
- **Sarvam:** `app.sarvam.get_sarvam_client()` returns the `SarvamClient`: `chat`/`chat_text` (models `sarvam-105b`, `sarvam-105b-conversations`), `start_parse(file, language=, output_format="md")` for one Parse job, `parse_status(job_id)`, `parse_download_url(job_id)`. It retries `429` honouring `Retry-After` (capped at 60 s), has timeouts, requires HTTPS, and raises `SarvamError` / `SarvamRateLimitError` with no response body. Not yet built, for sub-task 4: PDF chunking, the polling loop, and unpacking the download ZIP. Verify `language` handling there.
- **Jobs:** `app.jobs.enqueue(pool, type, payload)` then `app.state.worker.wake()`. Register handlers in `app/handlers.py` (`HANDLERS["analyse_book"] = fn`; a handler takes the payload dict and raises on failure). The worker polls only while jobs are pending, retries with backoff up to `max_attempts`, stores only the exception type name in `last_error`, and recovers jobs stuck in `running` after 15 minutes. Handlers run in a thread inside the API process, so they must be idempotent.
- **Health:** `/health` is liveness and does not touch the database (safe for host health checks and browser warm-up without waking Neon). `/health/db` checks Postgres.
- **Errors and logging:** JSON logs to stdout. Request logs hold only method, path, status and duration. Unhandled errors return `{"error": "Internal server error"}`. Follow the same pattern for new routes, and never log secrets or personal data.
- **Tests:** `tests/conftest.py` starts a throwaway local PostgreSQL, creates a migrated database per session, and provides `db_pool` (tables emptied per test), `api_client` (FastAPI TestClient on the test database) and `fake_sarvam` (`tests/fakes.py`). When a new migration adds tables, add them to the `TRUNCATE` in `db_pool`. Fake settings are set in `conftest.py` so no real `.env` is read. CI is not set up yet (sub-task 8, item 9).
- **Web layout:** `web/app` (routes), `web/components`, `web/hooks`, `web/lib`, with the `@/` import alias. The home page is a placeholder that shows the API status.
- **Known limits:** uvicorn's startup waits up to 15 s if the database is unreachable (it logs and carries on). `pg_dump` must match or exceed the Neon server's major version (local is 14; check the Neon project's version before relying on backups). Port 8000 was used by another local process during testing, so use another port if it is busy.

### 2. Accounts, onboarding and profiles (roadmap section 1)

- **Intent:** Let readers sign in, set up a profile and build their own avatar.
- **Expected Outcomes:**
  - Sign-in works with email/password and Google, plus an optional guest mode. Apple and email OTP or magic link are out of scope for the hackathon.
  - A new user completes onboarding: username, bio, favourite genres, preferred languages, reading goals.
  - The user builds an avatar in the layered SVG builder, can describe one in text to pre-fill it, and can edit the result.
  - Profile can be public or private. Account settings, privacy controls and notification preferences exist.
  - Profile shows reading history, completed books, streaks, XP and achievements as empty or placeholder states until later features supply the data.
- **Todo List:**
  1. Design user, profile, avatar and preference tables.
  2. Implement sessions, email/password and Google sign-in, and guest mode, with the security rules above. Do not build Apple or email OTP or magic link.
  3. Build onboarding screens (genres, languages, goals).
  4. Define the avatar trait schema (face, hair, colours, accessories) and the SVG layer assets.
  5. Build the avatar builder UI with live SVG preview and manual editing.
  6. Add an API endpoint that sends a text description to `sarvam-105b` and returns validated trait JSON. Reject unknown traits and fall back to defaults.
  7. Build profile, privacy and settings pages. Enforce public or private visibility on the server.
  8. Define how guest data is kept and merged on sign-up.
- **Relevant Context:** `roadmap.md` section 1. Avatar generation uses `sarvam-105b` structured output, validated server-side. Genre list for onboarding comes from roadmap section 3.
- **Status:** [x] done

**Result and context for sub-task 3 onwards:**

- **Database decision changed to Supabase (user decision, recorded here).** This replaces the Neon choice in the "Database and hosting decision" section above. Verified Supabase Free limits: 2 projects, 500 MB database and 1 GB file storage per project, 5 GB egress, 50k monthly active users, **no automatic backups**, and projects **pause after 7 days of inactivity**. Code stays provider-neutral (plain Postgres via psycopg, `prepare_threshold=None`, which suits Supabase's transaction pooler). Still to verify when first connecting: use the pooler (transaction mode) string for `DATABASE_URL` and the direct or session string for `DATABASE_URL_DIRECT` (the direct host may be IPv6-only, in which case use the session pooler); run `scripts/backup.sh` regularly. Sub-task 3's object storage becomes **Supabase Storage** (S3-compatible, 1 GB on Free, so the 25 MB upload limit allows about 40 books per project). Check the current S3 endpoint and credential format in the Supabase docs before building. Real Supabase was not exercised.
- **Hosting question left open:** the user asked whether Vercel could host the API too. Recommendation given: keep the frontend on Vercel Hobby and the API on its own host for now. FastAPI can run as a Python Function, but the in-process jobs worker thread and the reminder triggers would need rework (Vercel Queues or Schedules, both beta, Hobby limits unverified). Wait for the user's decision before sub-task 7.
- **Endpoints** (all under `/api` through the web proxy; the API itself serves them without the prefix):
  - `GET /auth/providers`, `POST /auth/signup`, `/auth/signin`, `/auth/guest`, `/auth/signout`, `GET /auth/google/start`, `GET /auth/google/callback`.
  - `GET /me`, `PATCH /me/profile`, `PATCH /me/preferences`, `PUT /me/avatar`, `POST /me/onboarding`, `DELETE /me`, `GET /profiles/{username}` (signed-in users only).
  - `GET /avatar/options`, `GET /options` (genres, languages and other allowed values), `POST /avatar/describe`.
- **Authorising every route:** add `user: Annotated[CurrentUser, Depends(get_current_user)]` from `app/deps.py` (401 `{"error": "Not signed in"}` when there is no valid session; `get_optional_user` exists for public routes). Always filter queries by `user["id"]`. Guests are real `users` rows (`is_guest=true`), so library features work for guests too. Raise `ApiError(status, message)` for generic errors. Validation errors already return `{"error": "Invalid request"}` without echoing input.
- **Guest merge hook:** call `app.accounts.register_guest_merger(fn(conn, guest_id, user_id))` for each feature table that holds user data (books, shelves, progress and so on). It runs in the same transaction when a guest signs in or uses Google. Sign-up upgrades the guest in place (same user id), so nothing needs to move in that case.
- **Sessions:** server-side, in the `sessions` table. Cookie `readora_session` is HttpOnly, Secure (`COOKIE_SECURE`), SameSite=Lax; the DB holds only an HMAC-SHA256 hash of the token. Idle timeout 14 days, absolute 30 days. Middleware rejects state-changing requests whose `Origin` is not `WEB_BASE_URL` (403) and sets `Cache-Control: no-store`. Safari refuses Secure cookies on plain http, so local Safari testing needs `COOKIE_SECURE=false`.
- **Passwords and lockout:** argon2id (argon2-cffi 25.1.0), dummy-hash verify for unknown emails, 5 failures locks for 15 minutes with the same generic 401. Other new pins: pyjwt[crypto] 2.15.1, email-validator 2.4.0.
- **Data model** (`migrations/0002_accounts.sql`): `users`, `profiles` (username, bio, visibility `private` or `public`, onboarding flag), `avatars` (traits JSON), `preferences` (`languages text[]` with the first as primary, genres, goal unit and amount, timezone, theme, layout, `notify_*` flags with email off by default, `reminder_time`), `sessions`. Sub-task 7 reads timezone and notify flags from `preferences`. Guest profiles cannot be public (403); a public profile needs a username (400); a private and a missing profile return the same 404.
- **Taxonomy for reuse:** `app/taxonomy.py` has `GENRES` (the 15 genre ids with sub-genres, as in roadmap section 3), `LANGUAGES` (22 Indian languages plus `en-IN`, checked against the Document AI docs; use these codes as the Parse `language`), and the theme, layout, visibility and reading-goal values. Sub-task 4 should validate model genre output against `GENRES`.
- **Avatar:** `app/avatar.py` holds `TRAIT_OPTIONS`, `DEFAULT_TRAITS`, `validate_traits` and `describe_to_traits`. `POST /avatar/describe` uses `get_chat_client` (the Sarvam wrapper), is limited to 10 calls per hour per user (in memory, resets on restart), returns defaults with `source: "default"` on invalid model output and 503 on Sarvam errors. The same pattern (validate model JSON against an allowlist, fall back) applies to sub-task 4.
- **Tests:** `tests/conftest.py` adds `fake_google` next to `api_client` (base URL `https://testserver`, so Secure cookies work) and `fake_sarvam`; `db_pool` truncates `jobs, users ... CASCADE`, so new user-owned tables should reference `users(id) ON DELETE CASCADE` and need no extra truncate. `tests/fakes.py` has `FakeGoogle` and a `chat_error` option on `FakeSarvamClient`. New files: `test_auth.py`, `test_profiles.py`, `test_avatar.py`. These cover sign-up, sign-in, sessions, guest mode and merge, visibility, unauthenticated rejection, avatar validation and fallback, and Google (with the fake).
- **Web:** `lib/api.ts` is a typed client (`ApiError`, credentials same-origin); `hooks/useMe.ts` has `useRequireMe` (redirects to `/signin`). Pages: `/signin`, `/onboarding` (6 steps), `/profile`, `/settings`, `/readers/[username]`. Components: `AvatarSvg`, `AvatarBuilder`, `ChoiceGroup`, `SimpleNav` (to be replaced by the sub-task 5 shell), `StatsPlaceholder`. `globals.css` has light and dark tokens in the lavender and purple direction, focus styles and a skip link; sub-task 5 should build on these tokens. The profile page shows reading history, streak, XP and achievements as empty states.
- **Not built (kept small on purpose):** password change, forgot-password, email verification, and rate limiting for sign-up and guest creation. A Google email that Google reports as unverified is refused. If a Google sign-in matches an unverified password account, it links to it, drops the password and revokes that account's sessions (pre-registration takeover defence).
- **Environment variables added** (`api/.env.example`): `WEB_BASE_URL`, `COOKIE_SECURE`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and optional `SESSION_IDLE_DAYS`, `SESSION_MAX_DAYS`, `LOGIN_MAX_FAILURES`, `LOGIN_LOCK_MINUTES`, `AVATAR_DESCRIBE_PER_HOUR`. The Google redirect URI to register is `{WEB_BASE_URL}/api/auth/google/callback`.
- **Checks run:** `uv run pytest` (163 passed, including the 35 from sub-task 1), `uv run ruff check .`, `uv run ruff format .`, and in `web/`: `npm run typecheck`, `npm run lint`, `npm run build`. Not exercised: real Supabase or Neon, real Sarvam, real Google, and a live browser run of the UI (the pages were type-checked and built, not clicked through). `next build` prints a harmless warning about a lockfile in the home directory.

### 3. Personal library and book uploads (roadmap section 2)

- **Intent:** Let each reader upload books into a private library and manage them.
- **Expected Outcomes:**
  - Upload of PDF, EPUB, TXT and DOCX with server-side validation.
  - Each user sees only their own books.
  - Shelves and custom collections, search, sort and filter by title, author, genre, status and upload date.
  - Statuses: currently reading, want to read, completed, recently opened.
  - Reading position and chapter completion are stored. Bookmarks, highlights and notes can be created.
  - Books can be removed or replaced.
- **Todo List:**
  1. Design tables for books, shelves, collections, reading progress, bookmarks, highlights and notes.
  2. Implement upload with a type allowlist, a 25 MB size limit (decided) and private file storage. The browser uploads directly to Supabase Storage with a presigned URL issued by the API after validating type and size. Re-check size and type on the server before analysis.
  3. Implement library list, search, sort and filter endpoints with per-user authorisation.
  4. Implement shelves, collections, statuses and remove or replace.
  5. Implement reading position, chapter completion, bookmarks, highlights and notes endpoints.
  6. Build the library UI and a basic book detail page.
  6a. Cache opened books in the browser with IndexedDB for offline reading. Scope it to the signed-in user, clear it on sign-out, and re-sync when a book is replaced or removed.
  7. On upload, create an analysis job (handled in sub-task 4) and show its status.
- **Relevant Context:** `roadmap.md` section 2. Bookmarks, highlights and notes need a stable way to point into book text. Sub-task 4 defines chapter and offset structure, so agree on it first.
- **Status:** [ ] pending

### 4. AI book analysis and automatic categorisation (roadmap section 3)

- **Intent:** On upload, extract the book's text and chapter structure, then generate genres, topics and metadata from the actual content.
- **Expected Outcomes:**
  - Text is extracted for every supported format and stored in PostgreSQL.
  - Chapters are detected where possible.
  - Each book gets a primary genre, secondary genres, topics, themes, keywords, subject areas, short description, suggested reading level, language and suggested audience or prerequisites.
  - The reader can review and edit the suggestions. Edits are kept and not overwritten by re-analysis.
  - Categorisation is based on book content, not only title or cover.
- **Todo List:**
  1. Define the text model: book, chapter, chunk, with character offsets that sub-task 3 uses for bookmarks and highlights.
  2. Build extraction by format:
     - PDF and DOCX: split into chunks of at most 20 pages (`pypdf`), submit one Document AI Parse job per chunk with `output_format="md"`, poll, fetch, and join in page order.
     - EPUB and TXT: parse in FastAPI. Use the EPUB's own table of contents where present.
     - Scanned books: handled through Parse. Check whether the first pages are image-only.
  3. Chapter detection: use Parse headings or EPUB contents first, with a `sarvam-105b` fallback when no structure is found.
  4. Language: confirm how Parse should be told the language (user-selected, or detected). Verify against the docs whether an automatic value exists before relying on it.
  5. Categorisation: send representative excerpts to `sarvam-105b`, not the whole book. Ask for structured JSON using the 15 genres and sub-genres in `roadmap.md`. Validate the JSON against the allowed taxonomy.
  6. Store results and a status (`pending`, `running`, `completed`, `partially_completed`, `failed`) per book. Handle partial failures and retries.
  7. Build the analysis review UI where the user accepts or edits genres, topics and description.
  8. Store extracted text and results ourselves, since Sarvam keeps Document AI output for only 8 days.
  9. Add cost and rate-limit protection: per-user upload limits, `Retry-After` handling, and polling at a few seconds apart.
- **Relevant Context:** `roadmap.md` section 3 (taxonomy and analysis output). Sarvam Document AI quickstart and limits pages. `sarvam-105b` for analysis. Output feeds the later genre-aware themes and BookieBee avatar variations.
- **Status:** [ ] pending

### 5. Design system and app shell (UI/UX)

- **Intent:** Establish the Readora look and the responsive frame every screen sits in.
- **Expected Outcomes:**
  - Lavender and purple identity with the BookieBee mascot. Light, Dark and System themes. The choice is remembered per user.
  - Website layout: left sidebar, spacious content area, multi-column book grids, optional BookieBee side panel.
  - Phone layout: bottom navigation, single-column content, two-column book grid, touch-friendly controls, full-screen reader.
  - A toggle to switch between the website and phone layouts, in addition to responsive behaviour.
  - Accessibility baseline: accessible contrast in both themes, keyboard navigation, visible focus, touch targets, reduced-motion support, labelled controls and screen reader support.
  - Shared patterns: skeleton loaders, upload progress, empty states and error states, subtle animations for progress, rewards and page transitions.
- **Todo List:**
  1. Define design tokens (colours, type, spacing, radius) for light and dark themes.
  2. Build the shell: sidebar, top bar (search, notification bell with unread badge, avatar menu), bottom nav, layout toggle.
  3. Persist theme and layout preference (user profile when signed in, local storage otherwise).
  4. Build shared components: cards, stat tiles, book cover card, progress bars, buttons, dialogs, toasts, skeletons, empty and error states.
  5. Add the BookieBee mascot asset and a slot for genre outfits (outfit variants arrive with roadmap sections 4 and 5).
  6. Check contrast and keyboard behaviour in both themes. Confirm the target accessibility standard with the user.
- **Relevant Context:** UI/UX overview supplied by the user. Mockup (named PageWise, to be renamed Readora): dark purple left sidebar with Home, My Library, Communities, Challenges, Leaderboard, Profile and a reading streak card at the bottom. Top bar has search, notification bell with badge and avatar menu. Home shows an upload hero, BookieBee companion panel, four stat tiles (books read, XP, average score, lives), a library carousel, reading groups and top readers. The Dribbble reference page could not be loaded, so it is treated as inspiration only.
- **Status:** [ ] pending

### 6. Screens in scope: sign in, onboarding, Home, Library, Book analysis, Settings

- **Intent:** Deliver the UI for the screens that sit on the foundations in sub-tasks 2 to 4.
- **Expected Outcomes:**
  - Sign in and onboarding (genres, language, reading goal, theme, avatar) with email/password and Google only.
  - Home: greeting, streak, XP and lives, continue reading, recommendations placeholder, daily challenge placeholder, upload hero.
  - My Library: upload with progress, search, filter, shelves, covers, genres and reading progress.
  - Book analysis: detected genres, themes, topics, reading level and summary, editable.
  - Settings: theme, language, accessibility, notifications and account preferences.
  - Placeholder screens exist for Reader, BookieBee, Quizzes and games, Community and Leaderboard so navigation is complete.
- **Todo List:**
  1. Build each screen on the shell from sub-task 5, using real data from the API where sub-tasks 2 to 4 provide it and clearly marked empty or sample states elsewhere.
  2. Implement upload UI states: progress, success, failure, and analysis in progress.
  3. Implement responsive behaviour and the layout toggle on every screen.
  4. Add empty and error states on each screen.
- **Relevant Context:** UI/UX overview screens 1, 2, 3, 4 and 10. The mockup upload box shows 10 MB. Replace it with the decided 25 MB limit. The navigation has six items, as in the mockup: Home, My Library, Communities, Challenges, Leaderboard, Profile (decided). Communities and Challenges are placeholder screens for now.
- **Status:** [ ] pending

### 7. Reading streaks and notifications

- **Intent:** Track daily reading streaks and notify readers, as requested for the product.
- **Expected Outcomes:**
  - A streak counts consecutive days with any reading progress, shown on the sidebar card and Home.
  - Streak rest or freeze is available (roadmap section 7 lists streak-rest features as optional).
  - In-app notifications with a bell, unread count, mark as read, and a list view.
  - Email notifications for the daily reading reminder and an at-risk streak, sent through Resend over its HTTPS API. They are opt-in per user and capped.
  - Notification preferences in Settings control which notifications and reminders a user receives.
  - Reminders for daily reading goal and an at-risk streak.
- **Todo List:**
  1. Reading day rule (decided): any reading progress that day (a page or position change), counted on the reader's local day. Store each user's timezone for this.
  2. Create tables for reading sessions, streak state and notifications.
  3. Implement streak calculation, including rest days and reset rules, as a pure, well-tested function.
  4. Implement notification creation, listing and read state endpoints, with per-user authorisation.
  5. Implement scheduled reminder jobs on the queue and workers from sub-task 1.
  5a. Add an email sender wrapper for Resend (API key from an environment variable, timeouts, no personal data in logs). Respect per-user preferences, deduplicate, and stop at a daily cap that stays under Resend Free's 100 emails per day.
  5b. Trigger reminder jobs from an external scheduled call to a protected endpoint, because the free API host sleeps when idle.
  6. Build the bell, notification list, streak card and preference controls.
  7. Until the Reader exists, record reading sessions from the library's reading-position updates.
- **Relevant Context:** Roadmap section 7 (streaks, daily missions, reminders, streak rest) and section 1 (notification preferences). Channels (decided): in-app and email. Push notifications are out of scope.
- **Status:** [ ] pending

### 8. Backend tests

- **Intent:** Protect the FastAPI backend with automated tests that run without calling Sarvam.
- **Expected Outcomes:**
  - A test suite runs with one command against a disposable PostgreSQL database.
  - Sarvam calls are replaced by fakes, so tests are fast and need no API key.
  - Each backend sub-task has its tests written in the same change as the feature.
- **Todo List:**
  1. Set up the test runner, a test database with migrations, fixtures for users and sessions, and a fake Sarvam client (set up in sub-task 1).
  2. Auth and profiles: sign-up, sign-in, session handling, guest mode, public or private visibility, and rejection of unauthenticated requests.
  3. Authorisation: a user cannot read, change or delete another user's books, notes, highlights or notifications.
  4. Avatar: description to traits returns only allowed traits and falls back to defaults on invalid model output.
  5. Uploads: accepted types, rejected types, size limit, and replace and remove behaviour.
  6. Analysis pipeline: PDFs are chunked to 20 pages or fewer and results are joined in page order. Polling stops on `completed`, `partially_completed`, `failed` and `rejected`. A `429` honours `Retry-After`. EPUB and TXT parse locally. Genre output outside the taxonomy is rejected. User edits survive re-analysis.
  7. Streaks: consecutive days, a missed day, rest days, timezone boundaries and day rollover.
  8. Notifications: creation, unread count, mark as read, preference filtering, and email sending with a fake email client (opt-in respected, daily cap enforced, no duplicates).
  9. Run the suite in CI on every commit, as the project security rules require automated checks.
- **Relevant Context:** FastAPI with PostgreSQL. Test tooling is chosen in sub-task 1 after confirming current stable versions. Real Sarvam calls are limited to an optional manual smoke test, not the automated suite.
- **Status:** [ ] pending

### 9. Rename and align README

- **Intent:** Make `README.md` match the confirmed name and stack.
- **Expected Outcomes:** README says Readora and BookieBee. Tech stack table shows Next.js + React, FastAPI and PostgreSQL. Avatar builder and Document AI are mentioned where relevant. Sarvam model table is kept.
- **Todo List:**
  1. Replace the PageWise name and tagline with Readora's ("Read. Understand. Remember. Together.").
  2. Fill the tech stack table and update the architecture diagram labels from TBD where decided.
  3. Add Document AI (Parse) to the Sarvam table, with the EPUB and TXT caveat.
  4. Add the avatar builder to the feature list.
  5. Do not name the assistant or tooling used to write the project anywhere in the README.
- **Relevant Context:** `README.md`, `roadmap.md`.
- **Status:** [ ] pending

## Open questions

1. Decided: Supabase Free for PostgreSQL and file storage, with a Postgres-backed job queue. No separate queue or storage service.
2. UI scope for this plan: sub-tasks 5 and 6 assume the foundation screens plus placeholders for later screens. Confirm, or ask for more screens.
3. Decided: a reading day is any reading progress, on the reader's local day (sub-task 7).
4. Decided: notifications are in-app and email. No push.
5. Decided: upload size limit is 25 MB.
6. Decided: the UI targets WCAG 2.2 AA.
7. Decided: navigation has six items, including Challenges.
8. Decided: sign-in is email/password, Google and guest mode only. Apple and email OTP or magic link are out of scope for this hackathon.
9. Decided: Vercel Hobby for the frontend and Render free for the API. Reminders use an external scheduled trigger because the API sleeps when idle.
10. Email: Resend Free recommended. Confirm sender-domain requirements before building sub-task 7.
11. Decided: Supabase Postgres is the only server database. SQLite is not used, because the free API host's disk is ephemeral. Lives, XP and streaks are stored in Postgres so they follow the user across devices. IndexedDB is only an offline cache.
