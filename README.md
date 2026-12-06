# Funnel Builder

A page and funnel builder: a funnel is a list of steps, each step a page built from blocks. Any block can be locked until the visitor listens, watches, waits, joins or clicks. The plan is in `docs/SPEC.md`.

## Run it

```
npm install
npm run dev -- --port 3100
```

Open http://localhost:3100 for the editor. The draft is saved in this browser (localStorage) until version 1b adds Supabase. Press **Preview** to see it as a visitor would, with locks and forms working (nothing is sent).

## Checks

```
npx tsc --noEmit
npm run lint
```

## Adding a block

Make `src/blocks/<name>/index.tsx` exporting a `BlockDef`, then add one line to `src/blocks/registry.ts`. The settings panel is built from the block's `fields`.

Next.js 16 has breaking changes: read `node_modules/next/dist/docs/` before writing Next code (see `AGENTS.md`).
