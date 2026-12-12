---
id: "0054"
title: The flat and its scene
source: 0054-the-flat-and-its-scene.md
status: complete
branch: data-split
commit: 6a5574e
completed: 2026-12-12
---

## Summary

`FloorManager` (`src/core/floorManager.ts`, 1,048 lines) is gone. It is replaced by two classes:

- `Flat` (`src/core/flat.ts`, 557 lines): the floors and everything that changes them. It imports no three.js and no scene file.
- `FlatView` (`src/scene/flatView.ts`, 597 lines): the flat's scene. It follows the flat through `Flat.subscribe`.

Undo, saving and the unit export now read the `Flat` alone, and so does `scripts/gen-flat.mjs`, which no longer needs a three.js scene or stub controllers. `node scripts/check-flats.mjs` passes on all 31 flats. The work is one commit, `6a5574e`, and it changes no behaviour.

## What I did

- Created `src/core/flat.ts`:
  - `FlatChange` (`:31`) has five kinds: `floorAdded`, `floorRemoved`, `synced`, `walls` and `loaded`.
  - `class Flat` (`:57`) has `subscribe` (`:91`), `createFloor` (`:104`, data and store hooks only), `voidCells` (`:200`), `syncStairsAndHoles` (`:213`), `deriveWindows` (`:247`, new), `refreshWalls` (`:387`), `addFloor` (`:443`, returns the floor), `deleteFloor(index)` (`:449`), `floorHeightOf` (`:469`) and `loadProject` (`:498`).
  - It also has `northAngle`, `orientationPreference`, `onLayoutChange`, `onStructureChange`, `doorTargets`, `assignDefaultSwings`, the door validity queries and `pruneStaleDoors`, all moved unchanged.
- Created `src/scene/flatView.ts`. `class FlatView` (`:63`) holds the `viewByFloor` map, `addView` (`:112`) and `onFlatChange` (`:83`):
  - `floorAdded` makes the view.
  - `floorRemoved` drops it and clamps the active index.
  - `synced` restacks, rebuilds stair rises and walls, and dims if a floor was appended.
  - `walls` rebuilds walls only.
  - `loaded` calls `setActive(0)`.

  It also holds the wall pass `rebuildAllShells` (`:194`), `partitionEdges`, the Interface view (`:335`) and the Structure view (`:402`), `setActive` (`:501`), `recomputeStack` (`:530`), visibility, door arcs, seed outlines and `contentBox` (`:558`). These moved unchanged, apart from where the windows come from (see Decisions).
- `src/core/floor.ts:46`: new derived field `windowEdges`, holding each room's windowed edges (absolute key → variant). The flat's window pass writes it next to `windowStats`.
- `src/app/scene.ts:41-42`: exports `flat` and `flatView` in place of `floors`. All 12 `src/app/` files that used `floors` now call `flat` for data and `flatView` for drawing and view state.
- `src/app/sidebar.ts:48,58`: adding or deleting a floor now takes two calls, `flat.addFloor()` / `flat.deleteFloor(i)` followed by `flatView.setActive(...)`. The order of effects is the same as `FloorManager.addFloor` / `deleteFloor`.
- `src/app/landing.ts:111`: "Start again" serializes `new Flat(...)`, with no throwaway three.js scene.
- `src/app/devLoader.ts:66`: `window.__app` exposes `flat` and `flatView` instead of `floors`. Nothing in `../bottom-up-design/tests` read `__app.floors` (checked by grep).
- `src/core/unitExport.ts:157,268`: `buildUnitExport` and `buildStorey` take a `Flat`.
- `scripts/gen-flat.mjs:156`: loads through `new Flat(...)`. Removed `stubDeps`, the `three` import and the `attach` call.
- 49 comments in `src/` (including 5 in `src/core/floor.ts`), `scripts/flatLayout.ts` and `docs/bridge-format.md:339` that named `FloorManager` now name `Flat` or `FlatView`.
- `PROJECT_STATE.md` (File map, Data, `__app`, biggest files): kept at 200 lines.

## Findings

Which files in `src/core/` still import three.js, and why:
- Only `src/core/grid.ts:1`. Its single use is `gridToWorld` (`src/core/grid.ts:61`), which returns a `THREE.Vector3`. Every use outside `grid.ts` (22 lines) is in `src/scene/` or `src/interaction/`.
- No core file imports anything from `src/scene/`, `src/interaction/` or `src/ui/` any more.

The flat needs no scene to give right answers:
- Before this run, `Floor.windowStats` (read by rule W1 and the orientation rules) was filled only inside the scene's wall pass. Any headless use therefore had to build the scene, which is why `gen-flat.mjs` carried stub controllers and a `THREE.Scene`.
- Windows are now derived in `Flat.deriveWindows` (`src/core/flat.ts:247`). A bare `new Flat()` followed by `loadProject` gives the same rule results and the same export.
- Measured with `gen-flat` on `scripts/flats/unit-10.flat.json`: the rules came out as `S3`, `S6` (soft 1, note 1), the same as the baseline entry for `unit-10.json`. The exported `storeys` were byte-identical to `public/units/unit-10.json`.

Turning the Interface view on or off no longer re-runs the window generator. The scene reuses `floor.windowEdges`. Before, each toggle recomputed every room's windows with the same inputs.

## Evidence

- `CHECK_URL=http://localhost:5173 node scripts/check-flats.mjs` printed `PASS 31 flats, 0 differ, 35.0 s`. Port 5173 was free before `preview_start "dev"`. `lsof` showed PID 38166 listening, with its working directory in this repo, and `preview_logs` showed Vite ready on 5173. The server was stopped afterwards.
- Browser checks through `window.__app` on `/?fresh&project=flat-1-two-storey.json`:
  - 2 floors, 2 views and 2 groups in the scene. Stack y `[0, 3]`; dimmed `[false, true]`.
  - `windowStats` and `windowEdges` sizes were `[7, 7]` on floor 0 and `[4, 4]` on floor 1, with 10 and 4 glazed edges.
  - Visible wall meshes, counted 300 ms after each change, once the cutaway had run:
    - normal `[16, 17]`
    - Interface on `[13, 17]`, off `[16, 17]`
    - Structure on `[6, 4]`, off `[16, 17]`
  - Add floor, then delete floor: floors, views and the active floor went `3/3/2`, then `2/2/1`. `summary()` was identical before and after.
  - Undo to the empty pre-import state, then redo: the room counts came back as `[24, 41]`, with room objects `[24, 41]`, stack `[0, 3]` and active floor 0.
  - A screenshot showed the flat drawn normally. The only console errors were `ERR_CONNECTION_REFUSED` from an earlier page load.
- `node scripts/gen-flat.mjs scripts/flats/unit-10.flat.json --out <scratchpad>`: `all clean`. Compared against the baseline and the library as described under Findings.
- `npx tsc --noEmit`: clean (exit 0), after the last code edit. `npm run build`: built in 6.75 s, with only the existing warning about chunks over 500 kB.
- **Not done:** a side-by-side wall count against the pre-change code. That would have needed a second dev server started from the shell, which this run is told not to do. The wall pass code itself is a verbatim move apart from the window source.

## Artifacts produced

- `src/core/flat.ts`: the flat.
- `src/scene/flatView.ts`: its scene.

## Decisions and rationale

- **Windows moved to the flat.** `windowStats` is model data that the rules read, so one owner, the `Flat`, now computes it. The windowed edges are kept on the floor (`windowEdges`) because recomputing them in the scene would run `computeWindows` twice per change for every room. This is the CLAUDE.md "store it only when working it out again costs noticeable work" case: the flat refreshes them on every derive pass. `src/core/unitExport.ts:318` still calls `computeWindows` itself. It could read `windowEdges` instead, but I left that call untouched so the export path changes nothing in this run.
- **The active floor lives on `FlatView`, not on `Flat`.** It is view state (CLAUDE.md: never saved). The flat's `deleteFloor` takes an index, and the view clamps its active index when told `floorRemoved`. That gives the same result as the old clamp in `FloorManager.deleteFloor`, and for `loadProject` the same `0` as the old explicit reset.
- **The view follows the flat through one synchronous `subscribe`.** This is the same pattern `Floor` → `FloorView` and `ModuleStore` → `RoomsView` already use. The old order is kept: each new floor's view subscribes to its store before any room change. Inside a sync, the view rebuilds before `onStructureChange` fires.
- Named `FlatView` rather than "FlatScene" to match `FloorView` and `RoomsView`. The `src/app/` export is `flatView`.
- Kept the names `syncStairsAndHoles` and `refreshWalls` so the diff in callers stays mechanical, even though `refreshWalls` now re-derives data and then tells the view.

## Deviations from the prompt

- The prompt counts `FloorManager` at 1,014 lines; it was 1,048 at the start of this run.
- "Visibility and dimming" are on the scene side, as asked. `FlatView` also took the Interface and Structure views, door arcs, seed outlines and `contentBox`, because all of them are drawing state.

## Blocked / did not do

None.

## Open questions for you

None.

## Suggested next prompt

Run 0055 as queued. Notes for it:
- `src/app/scene.ts` now exports `flat` (data) and `flatView` (scene and view state) in place of `floors`.
- `window.__app` carries `flat` and `flatView`.
- The active floor is `flatView.activeIndexValue`, and `flatView` is its one owner.
- For the "something changed" question: `Flat.subscribe` (`src/core/flat.ts:91`) is already a model-level change signal. The scene uses it, but the DOM refreshes (`commitHistory` → `refreshFlatFigures`, `renderSidebar`, `clearValidation` through `flat.onLayoutChange`) do not yet.
