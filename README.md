# Funnel Builder

A page and funnel builder: a funnel is a list of steps, each step a page built from blocks. Any block can be locked until the visitor listens, watches, waits, joins or clicks. The plan is in `docs/SPEC.md`.

## Run it

Needs Docker Desktop running (the database runs locally in Docker).

```
npm install
npm run db:start          # local Supabase; first run downloads its images
npx supabase status -o env   # copy the values into .env.local (see .env.example)
npm run dev -- --port 3100
```

Open http://localhost:3100, type any email and press **Sign in without email** (only there under `npm run dev` with the local database). Emails sent locally never reach a real inbox: they land in the test mailbox at http://127.0.0.1:54324.

- `/` your funnels · `/edit/{id}` the editor (autosaves) · **Preview** shows the draft with locks and forms working · **Publish** puts it live at `/f/{funnel}`.
- `npm run db:reset` wipes the local database and re-runs the migrations. `npm run db:stop` stops it.

## Checks

```
npx tsc --noEmit
npm run lint
npm run test:rls   # database rules, against the local Supabase only
npm run test:analytics   # visit stats maths, bot filter, date ranges
npm run test:artist-os   # sign in from Artist OS, against the local Supabase only
```

## Visit stats

Live funnel pages count visits (page views, unique visitors, time on screen). Stats (`/analytics`) shows them with the sign-ups and conversion. It uses a random id in the fan's browser, no cookies, and keeps no IP address. Details: SPEC, "22 Dec, visit stats".

**The artist's privacy policy should mention visit analytics**: funnel pages count visits and time on page with a random browser id, and keep no IP address.

## Adding a block

Make `src/blocks/<name>/index.tsx` exporting a `BlockDef`, then add one line to `src/blocks/registry.ts`. The settings panel is built from the block's `fields`.

Next.js 16 has breaking changes: read `node_modules/next/dist/docs/` before writing Next code (see `AGENTS.md`).
