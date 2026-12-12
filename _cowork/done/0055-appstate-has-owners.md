---
id: "0055"
title: appState has owners
created: 2026-12-12
---

## Context

Last of six (0050 to 0055). `appState` (`src/app/state.ts`) holds 7 values that
several files change.

## Task

1. Give each value an owner by the first rule, then delete `appState`.
2. Say whether the app now needs one "something changed" signal to redraw the
   screen. Do not build it.
3. Run the browser tests that cover the flat app once, and measure the flat
   app's frames per second the way building app run 0098 did, with software
   drawing and with the graphics card.

## Constraints

- No change to what the app shows or does.
- Work on `data-split`. Do not merge, do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- The 0050 check matches the baseline.
- The owner of each value, the answer on the signal, the test results, and the
  frames per second next to run 0098's numbers.
