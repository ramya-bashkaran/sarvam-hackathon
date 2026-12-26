# Readora API

FastAPI backend. PostgreSQL (Supabase), Sarvam AI for all AI work.

## Layout

- `app/main.py` app, request logging, Origin check, `/health` and `/health/db`
- `app/config.py` settings from environment variables
- `app/db.py` connection pool; `app/migrate.py` SQL migrations (`migrations/*.sql`)
- `app/sarvam.py` the only place that calls Sarvam (chat and Document AI Parse)
- `app/jobs.py` Postgres job queue and worker; `app/handlers.py` job handlers by type
- Accounts: `app/security.py` (argon2id, token HMAC, signed cookies), `app/sessions.py`,
  `app/accounts.py` (guests, sign-up, guest merge), `app/google.py` (OpenID Connect),
  `app/avatar.py` (trait schema, validation, text-to-traits), `app/profiles.py`,
  `app/taxonomy.py` (genres, languages and other allowed values), `app/deps.py` (auth dependencies)
- Routes in `app/routes/`: `auth.py` (`/auth/*`), `me.py` (`/me/*`, `/profiles/{username}`),
  `avatar.py` (`/avatar/*`, `/options`)
- `scripts/backup.sh`, `scripts/restore.sh` pg_dump export and restore
- `tests/` pytest suite with a disposable database, a fake Sarvam client and a fake Google

## Local setup

Needs Python 3.13+, [uv](https://docs.astral.sh/uv/) and a Postgres database (a Supabase project, pooled and direct connection strings).

```bash
cd api
cp .env.example .env        # then fill in DATABASE_URL, DATABASE_URL_DIRECT, SARVAM_API_KEY, SESSION_SECRET
uv sync
uv run python -m app.migrate
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`.env` is git-ignored. Never commit it. Generate a session secret with
`python -c "import secrets; print(secrets.token_urlsafe(48))"`.

Run the web app (see `../web/README.md`) in a second terminal. It proxies `/api/*` to this service,
so the session cookie stays same-site. Open the web app at `WEB_BASE_URL`.

### Sessions and cookies

The `readora_session` cookie is `HttpOnly`, `SameSite=Lax` and `Secure`. Some browsers
(Safari) refuse `Secure` cookies on plain `http://127.0.0.1`. For local development only,
set `COOKIE_SECURE=false`. Never do this in production.

### Google sign-in (optional)

Create an OAuth client of type "Web application" in Google Cloud and add the redirect URI
`{WEB_BASE_URL}/api/auth/google/callback`. Put the client id and secret in `GOOGLE_CLIENT_ID` and
`GOOGLE_CLIENT_SECRET`. When they are unset the Google button is hidden and email/password and
guest mode still work.

## Tests

```bash
cd api
uv run pytest
uv run ruff check .
```

No API key or hosted database access is needed. The suite starts a throwaway local PostgreSQL
cluster (needs `initdb` and `pg_ctl` on PATH) and drops it afterwards. To use an
existing local server instead, set `TEST_DATABASE_ADMIN_URL` (local hosts only).

## Jobs

Jobs are rows in the `jobs` table, claimed with `FOR UPDATE SKIP LOCKED`. Call
`enqueue(...)` then `app.state.worker.wake()`. The worker polls only while jobs
are pending and stops when the queue is empty, so an idle database can pause or
scale down. Failed jobs retry with backoff up to `max_attempts`. Add handlers in `app/handlers.py`.

## Backups

Supabase Free has no automatic backups, so export regularly and keep the files outside Supabase.

```bash
set -a; source .env; set +a
./scripts/backup.sh                                   # writes backups/readora-<time>.dump
RESTORE_DATABASE_URL=<target> ./scripts/restore.sh backups/<file>.dump --yes
```

`pg_dump` must be at least the Postgres major version of the database. Files in
object storage are not included in this export.
