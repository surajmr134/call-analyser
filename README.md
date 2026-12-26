# HTSyndicate Sales Call Analyser

Client-facing call audit and live mock call simulator for HTSyndicate, founded by Suraj More.

## Rooms

- `/audit` — paste or upload a transcript and receive a C3 call review
- `/spar` — live voice or text sparring, then a God of Sales debrief
- `/history` — score progression, blind spots, and action steps

## Engine

Server routes `/api/analyze`, `/api/mock/turn`, and `/api/mock/debrief` use `XAI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` when present. With no key, the deterministic C3 engine still audits transcripts and runs multi-turn prospect roleplay.

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `.env.local` from `.env.example`. Never commit real values.

## Environment Variables

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string used by the app at runtime. Leave empty for local PGlite. |
| `DATABASE_URL_UNPOOLED` | Direct Postgres connection string used by `scripts/migrate.mjs`. Falls back to `DATABASE_URL` when empty. |
| `CALL_ANALYSER_COACH_ACCESS` | Master admin access code for the coach portal. Required in published deployments. |
| `XAI_API_KEY` | xAI key for live audits and mock-call coaching. Used first when set. |
| `OPENAI_API_KEY` | OpenAI key for live coaching, and required for audio file transcription. |
| `ANTHROPIC_API_KEY` | Anthropic key for live audits and mock-call coaching. Used when xAI and OpenAI keys are empty. |
| `DELIVERY_TRACKER_WEBHOOK_URL` | Google Apps Script web app URL for Delivery Tracker client access checks and practice logs. |

With no model key, the deterministic C3 engine still audits transcripts and runs prospect roleplay.
