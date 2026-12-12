---
id: "0053"
title: A floor is data
created: 2026-12-12
---

## Context

Fourth of six (0050 to 0055). `Floor` (`src/core/floor.ts`) holds its rooms,
entrances, doors and voids, and also draws its grid, hole, entrances, doors,
cluster shells and seed outlines.

## Task

The floor holds the data only. A floor view draws it.

## Constraints

- No change to what the app shows or does.
- Work on `data-split`. Do not merge, do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- The 0050 check matches the baseline.
- What the floor holds now, and what the floor view draws.
