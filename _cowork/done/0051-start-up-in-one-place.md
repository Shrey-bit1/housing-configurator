---
id: "0051"
title: Start-up in one place
created: 2026-12-12
---

## Context

Second of six (0050 to 0055). Each file in `src/app/` imports the one before it
first (for example `src/app/views.ts:1`), because files do things as they load
and the order must hold.

## Task

Apply the third rule in CLAUDE.md: every load-time action in `src/app/` moves
into an init function, and main.ts calls them in today's order. Then remove the
imports that only kept the order.

## Constraints

- No change to what the app shows or does.
- Work on `data-split`. Do not merge, do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- The 0050 check matches the baseline.
- The init functions in the order main.ts calls them.
