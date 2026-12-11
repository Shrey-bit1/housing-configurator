---
id: "0049"
title: Old tests out, the dev hook ready for a browser suite
source: 0049-tests-afresh-hook.md
status: complete
branch: main
commit: dcd00b7 (code changes uncommitted in the working tree)
completed: 2026-12-11
---

## Summary

All 28 Vitest test files, Vitest, its config and the test scripts are gone. The dev-only `window.__app` hook in `src/app/devLoader.ts` now has a ready flag, a state summary, a fixed camera and an animation switch. `tsc` and the build are clean, the production bundle has no `__app`, and a `?project=` load in dev was checked in the browser. The code changes are on `main`, not committed (only `_cowork/` is committed by this run).

## What I did

- Deleted 28 `*.test.ts` files (list under Artifacts), `vitest.slow.config.ts` and `scripts/store-roundtrip.mjs`. Ran `npm uninstall vitest`, removed `test`/`test:slow` from `package.json`, and removed the `test:` block from `vite.config.ts` (it was at :325-331).
- `src/app/devLoader.ts:20`: `export let instantMotion` (dev switch). `:41-58`: settling tracker (wraps `window.fetch`, counts frames, resets on input events). `:69` `ready`, `:75` `summary()`, `:107` `fixCamera()`, `:116` `setAnimations()`. `:166`: the `?project=` load is tracked.
- `src/app/render.ts:10,28`: reads `instantMotion`; when it is true, dt = 1e6, so every tween finishes in one frame. Otherwise unchanged.
- `src/app/results.ts:369`: `readAndImport` now returns `Promise<boolean>`, so the hook can wait for the import. Its callers (`results.ts:396`, `fileDrop.ts:34`) ignore the return value, so behaviour is unchanged.
- Docs: `PROJECT_STATE.md` (run table, `__app` bullet, scripts line, test convention, known gaps), `README.md` (a paragraph on where tests live and on the hook), `CLAUDE.md:30` (the undo-test line replaced), `PENDING.md` (item 2 rewritten, item 1's test citations dropped), `docs/store.md`, `docs/library-format.md`, `docs/bridge-format.md` (dropped citations of removed tests).

## Findings

- What the hook offers (`src/app/devLoader.ts`): `floors`, `camera`, `scene`, `controls`, `renderer` :65; `ready` :69; `summary()` :75; `fixCamera("axo"|"plan")` :107; `setAnimations(on)` :116; `enterPlanMode`, `exitPlanMode`, `isPlanMode` :123; `buildUnit(name,color)` :133; `capture(name)` :136; `capturePreview()` :147; `loadAndCapturePreview(project)` :156.
- `ready` is true when no fetch or import is in flight and at least 2 frames have rendered since the last input event (pointerdown/up, keydown/up, click, drop, change, wheel) or the last finished piece of work. Measured: `ready` went true → false while a fetch was in flight → false right after it resolved → true after 3 frames.
- Summary for `?fresh&project=flat-1-two-storey.json` (measured):
  `{"floors":[{"doors":8,"entrances":1,"rooms":{"bathroom_small":2,"bedroom_large":1,"bedroom_small":1,"circulation_double":16,"kitchen":1,"living":1,"recreation":1,"stair":1}},{"doors":4,"entrances":0,"rooms":{"bathroom_large":1,"bathroom_small":1,"bedroom_large":1,"bedroom_small":1,"circulation_double":13,"outdoor_double":24}}],"group":null,"phase":"ready","ready":true,"rules":{"failed":["A1","AC1","C1","DP1","DR2","G1","H1","N1","OR1","S5","S7","WET1"],"hard":1,"note":5,"soft":11},"send":"never"}`. The ready wait took 622 ms.
- `fixCamera("axo")` gave the same pose (position, target and zoom to 4 decimals) after the camera was moved and plan mode was entered and left. `fixCamera("plan")` turns plan mode on.
- `setAnimations(false)` measured: `controls.enableDamping` false, kill-animation style tag present.

## Evidence

- `npx tsc --noEmit`: clean. `npm run build`: built in 7.28 s, with only the existing warning about chunks over 500 kB.
- Production check: `grep -rl "__app\|setAnimations\|fixCamera\|quietFrames" dist/` found no matches (exit 1).
- Browser checks were run through the in-app browser's JS console against `npm run dev` on port 5173. No console errors.
- That `ready` is false during the `?project=` load itself was **not observed**: the page had finished loading before the first read. It follows from the code, because `track()` runs synchronously at module evaluation (`devLoader.ts:166`), before the first frame.

## Artifacts produced

Removed: scripts/flatLayout.test.ts, scripts/fillGroupTable.test.ts, src/landingShared.test.ts, src/chromeWiring.test.ts, src/core/{unitExport,rules,stairSpec,exteriorEdges,saveFiles,draft,flatState,previewFrame,words,unitStats,savePlan,journey}.test.ts, src/core/{libraryClean,doubleHeight,unitExport,libraryRoundTrip}.slow.test.ts, src/library/{libraryNames,manifest,unitBrowser,naming,ids}.test.ts, src/session/{store,session}.test.ts, src/scene/props/bathroomFit.test.ts, vitest.slow.config.ts, scripts/store-roundtrip.mjs.

## Decisions and rationale

- Kept `scripts/flatLayout.ts` and `scripts/fillGroupTable.mjs`: `gen-flat.mjs`, `fill-group.mjs` and `vote-group.mjs` import them, so they are data tools and not test-only. Removed `store-roundtrip.mjs` because it only checks the store, which the journey test will cover.
- Busy tracking wraps `fetch` instead of instrumenting each call site, so send, store and library calls are all covered without touching app code.
- `instantMotion` lives in `devLoader.ts` and is read by `render.ts`. Importing `render.ts` from `devLoader.ts` would have changed the start-up import order.
- `fixCamera` goes through the app's own plan-mode switch, so it also closes the bubble diagram.

## Deviations from the prompt

- `CLAUDE.md:30` keeps "calls commitHistory" next to the pointer to the guidelines. The prompt asked to replace the whole line, but that would have dropped an architectural rule.
- Changed `readAndImport`'s return type, which is not app behaviour.

## Blocked / did not do

- 28 comment lines in 22 files still cite removed tests. They are listed in `PENDING.md` item 2 and were not reworded.

## Open questions for you

None.

## Suggested next prompt

In bottom-up-design: write `tests/README.md` and the Playwright suite. Window 1280×800. The smoke test waits on `__app.ready`. The journey test runs `?fresh&project=flat-1-two-storey.json`, then `setAnimations(false)`, `fixCamera()`, `summary()` compared to a JSON file, then send, the building app, save, reload, and one undo. Return the run times and the file list.
