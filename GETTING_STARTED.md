# Getting started with Readora

This guide covers running Readora on your machine with a Supabase database, and what you can use today.

**What works today:** sign in (email and password, Google, or guest), onboarding, a profile with a self-made avatar, privacy and settings. **Not built yet:** the library and uploads, book analysis, the reader, BookieBee chat, quizzes, streaks and notifications. See [`readora-foundations-plan.md`](readora-foundations-plan.md) for the order they are built in.

## What you need

- Python 3.13 or newer and [uv](https://docs.astral.sh/uv/)
- Node 20 or newer
- A free [Supabase](https://supabase.com) account
- A [Sarvam AI](https://docs.sarvam.ai) API key (only needed for the "describe your avatar" feature)
- A Google OAuth client (optional, only for "Continue with Google")

## 1. Create the Supabase database

1. In the Supabase dashboard, create a new project. Choose a database password and save it. The dashboard does not show it again.
2. Click **Connect** at the top of the project page and copy two connection strings:
   - **Transaction pooler** (port 6543). This becomes `DATABASE_URL`.
   - **Session pooler** (port 5432). This becomes `DATABASE_URL_DIRECT`. It is used for migrations and backups.
3. In both strings, replace `[YOUR-DATABASE-PASSWORD]` with your password. Percent-encode special characters such as `&`, `#`, `?` or spaces.

Why the session pooler for `DATABASE_URL_DIRECT`: on the Free plan, Supabase's direct connection host is IPv6 only, and the shared poolers work over IPv4. If your network supports IPv6, you can use the direct string (`db.<project-ref>.supabase.co:5432`) instead.

Free plan things to know:

- Projects **pause after 7 days of inactivity**. Resume the project in the dashboard if the app cannot connect.
- There are **no automatic backups**. Run `api/scripts/backup.sh` regularly (see the API README).
- The database is 500 MB and file storage is 1 GB.

## 2. Start the API

```bash
cd api
cp .env.example .env
```

Edit `api/.env` and fill in at least:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Transaction pooler string (port 6543) |
| `DATABASE_URL_DIRECT` | Session pooler string (port 5432) |
| `SESSION_SECRET` | A random string of 32 or more characters. Generate one with `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `SARVAM_API_KEY` | Your Sarvam key (needed for the avatar description feature) |
| `WEB_BASE_URL` | `http://127.0.0.1:3000` (the default) |

Optional: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` for Google sign-in. Register the redirect URI `http://127.0.0.1:3000/api/auth/google/callback` in Google Cloud. Without them the Google button is hidden.

If you use Safari and sign-in does not stick on plain `http`, add `COOKIE_SECURE=false` to `api/.env`. Use it for local development only.

Never commit `.env`. It is already ignored by git.

Then run:

```bash
uv sync
uv run python -m app.migrate                                  # creates the tables
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Check it: open <http://127.0.0.1:8000/health> (liveness) and <http://127.0.0.1:8000/health/db> (database connection). If `/health/db` fails, check the connection strings and that the Supabase project is not paused.

## 3. Start the web app

In a second terminal:

```bash
cd web
cp .env.example .env.local        # API_URL defaults to http://127.0.0.1:8000
npm install
npm run dev
```

Open <http://127.0.0.1:3000>. Use that address, not `localhost`, so it matches `WEB_BASE_URL` and the session cookie.

## 4. Use the app

1. Open `/signin`. Choose one:
   - **Create account**: email and a password of at least 10 characters.
   - **Continue with Google**: shown only when the Google variables are set.
   - **Continue as guest**: look around without an account. If you later create an account or sign in on the same device, your guest profile comes with you.
2. **Onboarding** (first time only): pick a username, favourite genres, languages, a reading goal and a theme, then build your avatar.
3. **Avatar builder**: choose face, hair, colours and accessories by hand, or type a description such as "a calm reader with round glasses" and the AI fills in the choices. You can then edit them. This step calls Sarvam, so it needs `SARVAM_API_KEY`. It is limited to 10 uses per hour per user.
4. **Home** shows your avatar and greeting. The library is not built yet.
5. **Profile** and **Settings**: edit your username, bio and visibility ("Only me" or "Everyone who is signed in"). Settings also covers theme, layout (automatic, website or phone), reading goal, time zone and notification preferences. Another signed-in reader can see a public profile at `/readers/<username>`. A private one returns "not found" to everyone else.

## Checks

```bash
cd api && uv run pytest && uv run ruff check .       # no database or API key needed
cd web && npm run typecheck && npm run lint && npm run build
```

## Backups

Supabase Free does not back up your data. From `api/`:

```bash
set -a; source .env; set +a
./scripts/backup.sh          # writes backups/readora-<time>.dump (keep it outside Supabase)
```

`pg_dump` must be at least the Postgres major version of your Supabase database.

## Deploying (planned, not set up yet)

- Frontend on Vercel (project root `web/`, with `API_URL` pointing at the API's public URL).
- API on Render free (sleeps after 15 minutes idle and takes about a minute to wake).
- Database on Supabase.

The Render and Vercel configuration is not in the repository yet.
