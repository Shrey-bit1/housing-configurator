---
id: "0055"
title: appState has owners
source: 0055-appstate-has-owners.md
status: complete
branch: data-split
commit: e3c169a
completed: 2026-12-12
---

## Summary

Each of `appState`'s 7 values now has one owner file, which is the only file that assigns it. Other files read it or call the owner's functions. `src/app/state.ts` is deleted. `node scripts/check-flats.mjs` passes on all 31 flats, and the browser smoke and journey tests pass. The app does not need one "something changed" signal to keep its pages right. What it does lack is a way to skip drawing frames when nothing has changed: in software drawing the flat app runs at 0.4 to 1.6 fps, because it redraws the whole scene every frame. The work is one commit, `e3c169a`, and it changes no behaviour.

## What I did

Owners (rule: "each piece of state has one owner file; only the owner changes it", `CLAUDE.md`, section "How state and start-up work"):

| value | owner | declared | other files change it through |
|---|---|---|---|
| `history` → renamed `undoHistory` | `src/app/undo.ts` | `:57` | nothing; `commitHistory` (`src/app/scene.ts:57`) only reads it |
| `session` | `src/app/session.ts` | `:34` | `setSession(next)` (`:37`; also writes storage), `rereadSession()` (`:44`) |
| `designNumber` | `src/app/session.ts` | `:129` (private, read via `saveDesignNumber()`) | nothing; only `openSaveDialog` (`:229`) changes it |
| `sendState` | `src/app/results.ts` | `:30` | `sendStateAfterEdit()` (`:33`), `resetSendState()` (`:38`); `runSend` sets `"sent"` (`:132`) |
| `saveColorTouched` | `src/app/results.ts` | `:45` | nothing; its own colour-field listener sets it (`:350`) |
| `complaints` | `src/app/figures.ts` | `:178` | nothing; `refreshFlatFigures` sets it (`:236`, `:243`, `:255`) |
| `openLibraryUnitId` | `src/app/library.ts` | `:31` (private) | `forgetOpenLibraryUnit()` (`:34`), called from `importProjectText` (`src/app/results.ts:254`) |

Call sites changed:
- `src/main.ts:65` (`?fresh`): `rereadSession()`. Removed the `readSession`, `sessionStorageArea` and `appState` imports.
- `src/app/landing.ts:103,106` ("Start again"): `rereadSession()`, then `resetSendState()`.
- `src/app/landing.ts:210,255` (the start-a-group and join forms): `setSession(next)` replaces the assign-then-`writeSession` pairs.
- `src/app/session.ts:95` (`onSessionInput`): `setSession(next)`.
- `src/app/figures.ts:197`: `sendStateAfterEdit()`.
- `src/app/devLoader.ts:83-84`: reads `sendState` and `session` directly.
- `src/app/library.ts` reads `session`.

Start-up values: these were set inside `initSave`, `initLanding` and `initResults`. They are now the declarations' own initial values, which are the same constants (`1`, `"never"`, `[]`, `false`, `null`). Nothing reads them before those inits ran.

Other changes:
- `src/app/save.ts`: `initSave` sets no state any more. Its comments on the design number, the send state and the complaints moved to the owners' declarations.
- `src/app/session.ts:65`: `sessionStorageArea` is no longer exported, because nothing outside the file uses it now.
- `PROJECT_STATE.md`: removed the `state.ts` file-map row. The `appState` convention is replaced by the owner list above, so the file is still 200 lines.

## Findings

Is one "something changed" signal needed to redraw the screen? **No, not for correctness.** The reasons:

- Every write to the 7 values is already followed by an explicit refresh of what shows it:
  - `sendStateAfterEdit` and `complaints` run inside `refreshFlatFigures`, which ends in `syncSaveDialog()` (`src/app/figures.ts:272`).
  - `setSession` callers then call `syncSessionUI` and `syncSaveDialog` (`src/app/session.ts:96-97`, `src/app/landing.ts:212-213,257-258`).
  - `designNumber` is followed by `syncSaveDialog` (`src/app/session.ts:230`).
- Changes to the flat reach the pages through two points: `commitHistory` (`src/app/scene.ts:56`) and `restoreState` (`src/app/undo.ts`). The scene follows `Flat.subscribe`, `floor.subscribe` and `store.subscribe` (run 0054).
- So there are 16 explicit `syncSaveDialog`/`syncSessionUI` calls (counted by grep), and none was found missing. A general signal would replace them, but it would not fix anything.

**The real cost is that every frame is drawn.** `animate` (`src/app/render.ts:25`) calls `renderer.render` on every `requestAnimationFrame`, whether anything changed or not. Measured on this Mac (table below):
- With software drawing, a loaded flat runs at 0.4 to 1.6 fps.
- The empty landing runs at 40 to 60 fps.

The thing worth building is a "needs a frame" flag for the render loop, not a model signal. That flag would be set by camera moves, tweens, the ghost, the cutaway and the subscriptions above. Not built, as asked.

Frames per second: `requestAnimationFrame` count over 2 s, 1280 × 800 at scale 1, headless installed Chrome. 3 samples each, after `__app.ready`.

| flat app, this run | SwiftShader | GPU (Intel UHD 630, ANGLE Metal) |
|---|---|---|
| `flat-1-two-storey`, animations off, camera fixed | 1.6, 0.6, 0.6 | 60.2, 60.1, 60.1 |
| `flat-1-two-storey`, as loaded | 0.3, 1.3, 0.7 | 56.9, 60.0, 60.0 |
| `flat-2-single-storey` (the journey's fixture), animations off, camera fixed | 1.0, 0.4, 0.6 | 56.4, 60.1, 60.1 |
| empty (`?fresh`, landing up) | 52.4, 60.0, 39.6 | 60.3, 60.0, 60.1 |
| **run 0098** (bottom-up-design report, flat app) | **2.5** | **3** |

- SwiftShader is slower than 0098's figure, by roughly 2 to 4x. The GPU is about 20x faster than 0098's figure, and it is capped at the 60 Hz display rate.
- 0098 does not record its fixture, camera or script, so the two sets of numbers are not strictly comparable. My **guess**, not checked: the 0098 GPU number was taken with software drawing still forced, or while the test was running.
- Nothing in this run changed drawing code. The difference is not caused by this change.

Browser tests that open the flat app (`smoke` and `journey`; `flat-import` opens only the building app), run once:
- `journey` passed in 57.4 s. Phases, in seconds from start: flat sent 25, building joined 46, saved 46, reopened 57. Run 0098 needed 186 to 208 s for passing journeys, and froze in 2 of 5 runs.
- Smoke passed: building app 7.0 s, flat app 2.3 s.
- No freeze. This is one run, so it says nothing yet about how often the freeze happens.

## Evidence

- `CHECK_URL=http://localhost:5173 node scripts/check-flats.mjs`: `PASS 31 flats, 0 differ, 33.5 s`, on the code in `e3c169a`. Ports 5173, 8888 and 5182 were free before `preview_start "dev"`. `lsof` then showed 8888 (netlify) and 5173 (Vite). The server was stopped afterwards, and the ports were confirmed free.
- `cd ../bottom-up-design && node tests/run.mjs smoke journey`: 3 PASS lines, `ok 70.1s`, exit 0, `tests/out/failures.txt` 0 bytes. The runner reused the flat app on 8888 and started the building app on 5182 itself.
- Frames per second: a scratch script (not committed), `/private/tmp/claude-501/s/031731746205/scratchpad/fps/fps.mjs`, using Playwright from `../bottom-up-design/node_modules`. SwiftShader used the 0098 config's launch args (`--use-angle=swiftshader --enable-unsafe-swiftshader --use-gl=angle`). The GPU runs used no args. The renderer string was read from `WEBGL_debug_renderer_info`, and it confirms which device drew each run.
- Manual check through `window.__app` on `/?fresh&project=flat-1-two-storey.json`:
  - phase `ready`, send `never`, undo enabled after the import;
  - typing a resident and the code `abc` wrote `reconfigure.session`, and the top-bar code showed `abc`;
  - undo emptied the flat to `[0]` rooms, and redo restored `[24, 41]`;
  - the test's storage was cleared afterwards.
- `npx tsc --noEmit`: clean (exit 0). `npx tsc --noEmit --noUnusedLocals`: nothing in `src/app/` or `src/main.ts`.
- `npm run build`: built in 6.14 s, with only the existing warning about chunks over 500 kB.

## Artifacts produced

- `/private/tmp/claude-501/s/031731746205/scratchpad/fps/fps.mjs`: the frames-per-second script (scratch, may be cleared).
- `../bottom-up-design/tests/out/journey.times.json`, `journey.building.json`: from the journey run (not committed there).

## Decisions and rationale

- **`sendState` is owned by `results.ts`, not `figures.ts` or `session.ts`.** It records how far the flat has got towards the group, and sending lives in `results.ts`. The other two files get named functions, so every change is a call that can be searched for.
- **`saveColorTouched` is owned by `results.ts`.** Its only write is the colour field's listener there. The old `= false` in `initLanding` was only a start value.
- **`openLibraryUnitId` is owned by `library.ts`.** It is set there on a library open. `results.ts` used to clear it directly, and now calls `forgetOpenLibraryUnit()`. The long comment about why it exists moved with it.
- **`history` is renamed `undoHistory`.** An exported `history` would hide `window.history` in every file that imports it. That is why `src/main.ts` needed a warning comment, now removed.
- **`designNumber` stays private to `session.ts`.** `saveDesignNumber()` was already its only reader.
- **One commit.** The code was moved and owners were assigned in the same edit, and behaviour does not change (check-flats passed, the tests passed), so there was no separate behaviour commit.

## Deviations from the prompt

- The fps comparison is against the flat-app column of 0098's table, which reads 2.5 fps on SwiftShader and 3 on the GPU. 0098 does not say how its numbers were taken beyond "`requestAnimationFrame` count over 2 s, 1280 × 800". I used the same measure, and 4 conditions instead of 1.
- `CLAUDE.md` still says "Add no new fields to `appState`" (section "How state and start-up work"). That line is now obsolete. I left `CLAUDE.md` unedited, because it is standing configuration rather than run output.

## Blocked / did not do

None.

## Open questions for you

- Software drawing now measures 0.4 to 1.6 fps on a loaded flat, against 60 fps on the GPU. Should the browser suite keep SwiftShader for sameness across machines, or switch the flat app to the GPU? This is the same question 0098 raised, and these numbers make the gap about 50x rather than 1.2x. A render-on-demand loop would narrow it whichever is chosen.

## Suggested next prompt

Draw a frame only when something changed. In `src/app/render.ts:25` (`animate`), keep the `requestAnimationFrame` loop. Call `renderer.render` only while a `needsFrame` flag is set, or while `controls.update()` reports motion, or while a ghost/grid/cutaway tween is running. Set the flag from the scene's subscriptions (`Flat.subscribe`, floor and store), from `flatView.setActive`, from the display toggles, and from resize. Constraints:
- no visible change;
- `__app.ready` must still mean "two frames since the last input";
- `scripts/check-flats.mjs` must still pass.

Return:
- the fps measured with `fps.mjs`'s method on `flat-1-two-storey` with SwiftShader, idle and during an orbit;
- the journey's time over 3 runs.
