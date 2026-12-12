---
id: "0053"
title: A floor is data
source: 0053-a-floor-is-data.md
status: complete
branch: data-split
commit: d78f7ff
completed: 2026-12-12
---

## Summary

`Floor` (`src/core/floor.ts`, 443 → 229 lines) now holds only data and no longer imports three.js or any scene file. A new `FloorView` (`src/scene/floorView.ts`, 274 lines) draws the floor: its group, grid, rooms, holes, entrance and door markers, cluster shells and seed outlines, plus dimming and visibility. The `FloorManager` creates a view with each floor and drops it with that floor. `node scripts/check-flats.mjs` passes on all 31 flats. The work is one commit, `d78f7ff`, and it changes no behaviour.

## What I did

- `src/core/floor.ts`: removed the group, every view, `clusterGroup`, `seedOutlines`, the dim state, `fade`/`hideProps`, `rebuildSeedOutlines`, `refreshEntranceMarkers`, `visible`/`setVisible`, `setDimmed`/`refreshColors`, the marker getters and the selection setters. Added three things:
  - `FloorChange` (`:11`), which is `entrances | doors | holes(cells)`.
  - `subscribe(fn)` (`:66`).
  - `doorsChanged()` (`:219`).
  The entrance and door mutators and `setHoles` (`:225`) change the data, then tell subscribers. They no longer redraw.
- Created `src/scene/floorView.ts`: class `FloorView` (`:36`), constructed with `floor`. It builds the same children in the same order as the old `Floor` constructor did: `RoomsView`, `GridView`, `HoleView`, `EntranceView`, `DoorView`, the cluster group, then the seed outlines. It subscribes to the floor (`:65`), and `onFloorChange` (`:68`) rebuilds the entrance, door or hole view. The code that moved here is unchanged: `rebuildSeedOutlines` (`:91`), `visible`/`setVisible` (`:133`), `refreshEntranceMarkers` (`:145`), `setDimmed` (`:190`), `fade` (`:222`), `hideProps` (`:270`).
- `src/core/floorManager.ts`:
  - `viewByFloor` map (`:87`), with `viewOf(floor)` (`:144`), `activeView` (`:149`) and `views` (`:154`, in stack order).
  - `createFloor` makes the view right after the floor (`:162`), before the store gets `onChange`, so `RoomsView` is still told of each change before the wall pass.
  - `disposeFloor` removes the view's group and deletes the map entry (`:850`).
  - `assignDefaultSwings` calls `floor.doorsChanged()` (`:704`) where it used to call `doorView.rebuild`.
  - The wall pass, the Interface and Structure views, stair rises, `setActive`, `applyDim`, `recomputeStack`, `setFloorVisible`/`isFloorVisible` and `contentBox` all go through the view.
- `src/scene/clusterShells.ts:42`: `rebuildClusterShells(floor, group, grid, wallHeight, doors)` takes the cluster group as an argument instead of reading `floor.clusterGroup`.
- `src/scene/highlight.ts`: the three exported functions take `FloorView[]`. `src/app/validation.ts` passes `floors.views`.
- Controllers:
  - `src/interaction/entranceController.ts:33` and `src/interaction/doorController.ts:36` take a new `getLayer` argument, the group the ghost is drawn into.
  - `src/interaction/doubleHeightController.ts:31` takes `getRooms: () => RoomsView` instead of `getFloor`.
  - They are wired in `src/app/interaction.ts` and `src/app/selectionReadout.ts`.
- Other callers read the view instead of the floor: `src/app/interaction.ts` (markers, selection, ghost parent, grid emphasis), `src/app/render.ts:40` (grid tick), `src/app/sidebar.ts:25`, `src/app/figures.ts:66` and `src/app/preview.ts:44,82`.
- Comments that named `Floor.setDimmed` or `floor.ts fade` now name `FloorView`: `src/scene/moduleMesh.ts:164`, `src/scene/clusterShells.ts:76`, `src/scene/holeView.ts:11` and `src/core/floorManager.ts:528`.
- `PROJECT_STATE.md` (Data, File map, biggest files): what `Floor` holds and what `FloorView` draws. Still 200 lines.

## Findings

What the floor holds now (`src/core/floor.ts`):
- `id`, `grid` (occupancy and hole cells) and `store` (placed rooms as `ModuleInstance` data).
- `entrances` and `doors`.
- Derived data: `effectiveCells` with the owner index behind it, `windowStats` and `semiExterior`.
- Queries: `effectiveOwnerAt`, `isOutside`, `canWidenEntrance`.
- Mutators: entrance and door add, remove, set and cycle; `setHoles`; `setEffective`.
- `subscribe` for entrance, door and hole changes. Room changes still go through `store.subscribe`.

What the floor view draws (`src/scene/floorView.ts`):
- The floor group: stack offset, visibility, dimming and translucency.
- The grid (`GridView`) and the room objects (`RoomsView`, `view.rooms`).
- The stairwell holes, from the `holes` change.
- The entrance markers (rebuilt on change and on each wall pass) and the door markers and swing arcs.
- The merged cluster shells (filled by the FloorManager's wall pass through `rebuildClusterShells`) and the seed outlines.
- Picking and selection helpers for the entrance and door markers.

The hole cells are not stored on the floor. They travel in the `holes` change, because `Grid` already keeps them as a set and the view needs them only to redraw.

## Evidence

- `CHECK_URL=http://localhost:5173 node scripts/check-flats.mjs` after the change printed `PASS 31 flats, 0 differ, 34.1 s`. Port 5173 was free before `preview_start "dev"`. `lsof -nP -iTCP:5173` showed PID 37238, whose working directory is this repo, and `preview_logs` showed Vite ready on 5173. The server was stopped afterwards.
- No before run in this session. The baseline was recorded on the pre-change code in run 0050, and runs 0051 and 0052 passed against it.
- Browser checks through `window.__app.floors` on `/?fresh&project=flat-1-two-storey.json`:
  - Every `views[i].floor` is `floors[i]`, both groups are in the scene, and the stack y values are `[0, 3]`.
  - Dimmed `[false, true]`, and after `setActive(1)` `[true, false]`.
  - Entrance markers: 1 → 0 after `removeEntrance`, and back to 1 after `addEntrance`.
  - Door markers `[8, 4]`, matching `doors` `[8, 4]`.
  - `cycleDoorSwing` changed the swing from `{a, A}` to `{a, B}`.
  - `setFloorVisible(1, false)` hid the group.
  - The seed outlines showed 4 and 2.
  - `contentBox` came out 9.6 × 6 × 8.4.
  - `deleteFloor` and `addFloor` kept `floors`, `views` and the scene's children in step: 2/2/6 after the delete, 3/3/7 after the add.
  - No console errors, and a screenshot showed the flat drawn normally.
- `npx tsc --noEmit`: clean (exit 0). `npm run build`: built in 6.47 s, with only the existing warning about chunks over 500 kB.

## Artifacts produced

- `src/scene/floorView.ts`: the floor view.

## Decisions and rationale

- The views live in a map on the `FloorManager` (`viewOf`), not as a `floor.view` field. That keeps any reference to the scene off `Floor`. The FloorManager already creates and disposes floors, so it is the one owner of their views.
- The view follows the floor through a synchronous listener, the same pattern `RoomsView` uses with the store. This keeps the old order exactly: each marker rebuild happens inside the mutator call, so `src/app/interaction.ts` can reapply a door highlight right after `cycleDoorSwing`, as before.
- The controllers each got the narrowest getter they need (`getLayer`, `getRooms`) rather than the whole view. Their data reads still go through `getFloor`.
- `rebuildClusterShells` takes the group as a parameter, so the scene function reads data from `Floor` and draws into the group it is given.

## Deviations from the prompt

- The prompt lists "voids" among what a floor holds. Hole cells (the voids) are kept on `Grid` as before and reach the view through the `holes` change. `Floor` has no separate voids field.

## Blocked / did not do

None.

## Open questions for you

None.

## Suggested next prompt

Run 0054 as queued. Reach a floor's drawing through `floors.viewOf(floor)`, `floors.activeView` or `floors.views` (`src/core/floorManager.ts:144-156`), and room objects through `view.rooms.objectOf(id)`. `FloorManager` (`src/core/floorManager.ts`, 1,048 lines) is still half model and half view: the wall pass, the Interface and Structure views, and stacking all live there. If 0054 splits "the flat and its scene", that file is where the seam is.
