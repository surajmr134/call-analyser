# HTSyndicate Sales Call Analyser

Client-facing call audit and live mock call simulator for HTSyndicate, founded by Suraj More.

## Pages

- `/` (Practice): pick a prospect and take a full setting or closing call by voice or text, then get a review
- `/audit` (Review): add a recording or transcript of a real call and get the same review
- `/history` (Progress): scores, repeated weak spots, and fixes to tick off
- `/coach` (Team): client and team progress, and logins. Internal roles only

## How the prospect works

- `src/lib/engine/personas.ts` holds each prospect's life, money, setting-call notes, objections and the truth behind them.
- `src/lib/engine/prospect-prompt.ts` turns that into instructions for a live model. This is the mode to run in production.
- `src/lib/engine/mock.ts` answers without a model, tracks how the call is going, and picks the hints. It also takes over for a turn if the model fails.

A live model is used when `XAI_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY` is set. The account menu shows internal users which mode is on. `PROSPECT_MODEL` and `AUDIT_MODEL` optionally override the default models.

The mic and the prospect's voice are never on together (`src/lib/use-call.ts`). Keep it that way, or the echo comes back.

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Fill in `.env.local` from `.env.example`. Never commit real values.

## Publish on Render

`render.yaml` describes the web service and its Postgres database in Singapore. In Render, choose New > Blueprint, connect this repository, fill in the values it asks for, and deploy. Database changes run before each release, and every push to `main` publishes by itself.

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
