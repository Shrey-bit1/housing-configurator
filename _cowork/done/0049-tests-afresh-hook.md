---
id: "0049"
title: Old tests out, the dev hook ready for a browser suite
created: 2026-12-11
---

## Context

The current tests are slow, check far more than a change touches, and their
output is heavy for a session to read. They are being replaced, not fixed. A
new Playwright suite will live in `bottom-up-design/tests/` and test both
apps through their dev servers (that is the next run, in the other repo).

How the new suite works, so this run prepares the right things:

- Smoke tests: each app loads with no console errors. Run on demand or
  before a push.
- One journey test: build a flat here, send it through the session store
  (`netlify dev`, a new session code each run), take it through the building
  app, save, reload, and compare against expected values kept in a file.
- Feature tests: each names its starting file; the runner follows real
  imports fresh each run and runs a test only when a changed file is its
  own. A changed shared file (one most tests use, like `src/app/state.ts`)
  runs only `tsc`, the build and the smoke test.
- Runs must be repeatable: fixed window, fixed camera, no animations, and
  tests wait for a ready flag, never a fixed time.
- Rule changes get throwaway checks during the run, not kept.
- No undo test per feature; the journey test does one undo.

## Task

1. Remove all existing tests: every `*.test.ts`, the scripts that exist only
   for testing, Vitest, its configs and the test scripts in `package.json`.
   `src/core/journey.ts` is app data (the landing screen's steps) and stays.
2. Extend the existing dev-only hook `__app` in `src/app/devLoader.ts` so a
   browser test can drive and read the app:
   - a ready flag that is true once a load or action has settled,
   - a short state summary (floors, rooms, doors, entrances, rule results,
     send state),
   - a fixed camera view,
   - a switch that turns animations off.
   Keep it dev-only, like the hook is now.
3. Update `PROJECT_STATE.md` and `README.md` where they mention tests.
   Replace the undo-test line in `CLAUDE.md` with one line pointing to the
   new suite's guidelines (`bottom-up-design/tests/README.md`, written next
   run).

## Constraints

- Lands on `main`.
- App behaviour stays exactly as it is.
- Do not write any new tests here. The new suite is the next run.

## What I need back

1. `tsc` and the build are clean.
2. The production build contains no `__app` (show the check you ran).
3. In dev, `?project=` with a `testflats/` file sets the ready flag and the
   state summary reports that flat (paste the summary).
4. The hook's full list of what it offers, with `file:line`.
5. Every file removed, as a list, and any test-only script you kept and why.
