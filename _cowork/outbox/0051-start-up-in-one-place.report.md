---
id: "0051"
title: Start-up in one place
source: 0051-start-up-in-one-place.md
status: complete
branch: data-split
commit: 1b0edfe
completed: 2026-12-12
---

## Summary

Every file in `src/app/` used to do things as it loaded, so each one imported the file before it to keep the order. Those actions now sit in 19 init functions, plus two existing functions called directly. `src/main.ts:31-54` calls all of them in the order the import chain ran them. The 21 imports that only kept the order are gone. Behaviour is unchanged: `node scripts/check-flats.mjs` passes on all 31 flats before and after. The work is one commit, `1b0edfe`. It changes no behaviour, so no separate behaviour commit was needed.

## What I did

- `src/main.ts:1-54`: imports each init and calls them in order (list below), then runs the existing start-up unchanged (`?fresh`, draft restore at `src/main.ts:77`, first refresh, landing, `animate()` at `src/main.ts:91`). Removed `import "./app/render"`.
- Removed the 20 bare `import "./<previous>"` lines at line 1 of each `src/app/` file. `src/app/dom.ts:1-2` keeps its two CSS imports, which load styles rather than order code.
- Each load-time action moved into an init in its own file. Objects and elements created at start-up changed from `export const` to `export let` and are assigned by the init, so importers read them through ES live bindings. Pure definitions stay at top level: functions, constants, `THREE.Vector3` scratch objects, `Map`/`WeakMap`, and the `localStorage` handles in `src/app/session.ts:40-54`.
- `src/app/preview.ts`: removed the top-level `resetToExtent()`. main.ts now calls it at the same point (`src/main.ts:42`).
- `src/app/sidebar.ts`: removed the trailing top-level `renderSidebar()`. main.ts calls it (`src/main.ts:34`).
- `PROJECT_STATE.md:68-72` (what main.ts does) and `PROJECT_STATE.md:171-174` (the start-up convention): the paragraph about the import chain now describes init functions.

The order main.ts calls them in (`src/main.ts:31-54`):

1. `initDom` (`src/app/dom.ts:42`): inserts the landing fragment, then looks up the elements
2. `initScene` (`src/app/scene.ts:33`): `createScene`, `FloorManager`, `f0`
3. `initInteraction` (`src/app/interaction.ts:68`): ghost, picker, drag-drop, selection, `floors.attach`, entrance and door controllers
4. `renderSidebar` (`src/app/sidebar.ts`): the existing function
5. `initSelectionReadout` (`src/app/selectionReadout.ts:95`): the double-height tool
6. `initViews` (`src/app/views.ts:108`): shortcuts, Frame, view buttons, `GraphView`, Display card
7. `initSaveOpenMenu` (`src/app/saveOpenMenu.ts:14`)
8. `initCompass` (`src/app/compass.ts:79`): the dial, plus the Cutaway, Seeds, Structure and Interface toggles
9. `resetToExtent` (`src/app/views.ts`): the existing function; sets the initial camera
10. `initValidation` (`src/app/validation.ts:63`): `floors.onLayoutChange`
11. `initSave` (`src/app/save.ts:72`): first values of `designNumber`, `sendState` and `complaints`; the save column's elements and its two folds
12. `initFigures` (`src/app/figures.ts:271`)
13. `initSteps` (`src/app/steps.ts:63`)
14. `initLanding` (`src/app/landing.ts:141`): doors, forms, `saveColorTouched`, the three More buttons
15. `initSession` (`src/app/session.ts:85`): `appState.session` from the address and storage, the two fields
16. `initResults` (`src/app/results.ts:332`): send and More listeners, `openLibraryUnitId`, the hidden file input
17. `initLibrary` (`src/app/library.ts:19`): `createUnitBrowser`, the Units button
18. `initDevLoader` (`src/app/devLoader.ts:31`): `window.__app` and `?project=`; the body is still inside `if (import.meta.env.DEV)`
19. `initFileDrop` (`src/app/fileDrop.ts:14`)
20. `initUndo` (`src/app/undo.ts:62`): `History`, undo and redo buttons, the keydown handler
21. `initRender` (`src/app/render.ts:13`): `ResizeObserver` and window resize

## Findings

- The old order came from depth-first module evaluation. Each file's first import was the file before it, so the chain reached `dom.ts` before any file body ran. The file-map order in PROJECT_STATE.md was therefore the real start-up order, and main.ts now copies it one for one.
- No top-level code is left in `src/app/` that reads another module's binding while loading. With the chain gone, module evaluation order no longer affects behaviour. A scan for column-0 statements other than declarations found none.
- One read at load time had to move: `compass.ts` set `displayNorthAngle = floors.northAngle` at load. It now starts at 0 and `initCompass` sets it first thing. Nothing reads it in between.

## Evidence

- Before the change: `node scripts/check-flats.mjs` printed `PASS 31 flats, 0 differ, 33.9 s`.
- After the change (the code in `1b0edfe`): `PASS 31 flats, 0 differ, 34.6 s`.
- `npx tsc --noEmit`: clean (exit 0). With `--noUnusedLocals` added, it reports nothing in `src/app/` or `src/main.ts`.
- `npm run build`: built in 5.99 s, with only the existing warning about chunks over 500 kB. `grep -c "__app|loadAndCapturePreview"` on `dist/assets/index-*.js` gives 0, so the dev block is still dropped from production.
- Manual browser checks against the dev server:
  - `/?fresh` shows the landing, with step `draw`, 2 elements in `#landing-extra`, the compass dial mounted, 1 file input and no console errors.
  - `/?fresh&project=flat-1-two-storey.json` loads 2 floors with phase `ready`, and a draft is written.
  - Reloading `/` restores that draft (2 floors), and the landing reads "Back to your flat".
- All runs used a dev server started with `.claude/launch.json` "dev" (Vite on 5173). It was stopped afterwards.

## Artifacts produced

None.

## Decisions and rationale

- Elements are looked up inside the inits, not at load. Several files (`landing.ts`, `dom.ts`) look up landing elements that exist only after `initDom` inserts the fragment. Treating every lookup the same way keeps one rule with no exceptions.
- Two steps are plain calls of existing functions (`renderSidebar`, `resetToExtent`) rather than one-line `initSidebar`/`initPreview` wrappers. This avoids adding a function name that does nothing but call another.
- The first-value assignments to `appState` (`designNumber`, `sendState`, `complaints`, `saveColorTouched`, `openLibraryUnitId`) stay in their original files, now inside those files' inits. Deciding who owns them is run 0055's job.

## Deviations from the prompt

None.

## Blocked / did not do

None. This time the check script reused the preview server on 5173. The script's own "start Vite itself" path is still untested.

## Open questions for you

None.

## Suggested next prompt

Run 0052 as queued. Run `node scripts/check-flats.mjs` before the change and after each of its commits, with a dev server up on 5173. New start-up work goes in an init in its file, with a call added at the right point in `src/main.ts:31-54`. Report which commit, if any, changes behaviour.
