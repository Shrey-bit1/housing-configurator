---
id: "0052"
title: Placed rooms are data
created: 2026-12-12
---

## Context

Third of six (0050 to 0055). Each placed room carries its own 3D object
(`group` in `ModuleInstance`, `src/core/store.ts:29`).

## Task

Placed rooms become plain data. Their 3D objects live in a view that follows
the placed rooms and redraws when they change.

## Constraints

- No change to what the app shows or does.
- Work on `data-split`. Do not merge, do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- The 0050 check matches the baseline.
- What the placed-room data holds now, and where the 3D objects live.
