---
id: "0054"
title: The flat and its scene
created: 2026-12-12
---

## Context

Fifth of six (0050 to 0055). `FloorManager` (`src/core/floorManager.ts`, 1,014
lines) holds the list of floors and also runs the scene: stacking, visibility
and dimming.

## Task

Split it into the flat (its floors and what changes them) and the flat's scene.
Undo, saving and the unit export read the flat only.

## Constraints

- No change to what the app shows or does.
- Work on `data-split`. Do not merge, do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- The 0050 check matches the baseline.
- Which files still import three.js from `src/core/`, and why.
