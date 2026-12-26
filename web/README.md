# Readora web

Next.js + React frontend. Folder layout:

- `app/` routes and layouts (`page.tsx` only composes components)
- `components/` reusable UI pieces
- `hooks/` React hooks (state and effects)
- `lib/` plain functions, for example API calls

Pages so far: `/signin`, `/onboarding`, `/profile`, `/settings`, `/readers/[username]`.
The browser only talks to `/api/*`, which Next.js proxies to the API, so session cookies stay same-site.
Open the app at the API's `WEB_BASE_URL` (default `http://127.0.0.1:3000`).


## Run locally

Needs Node 20+ and the API running (see `../api/README.md`).

```bash
cd web
cp .env.example .env.local   # API_URL defaults to http://127.0.0.1:8000
npm install
npm run dev                  # http://127.0.0.1:3000
npm run typecheck && npm run lint && npm run build
```
