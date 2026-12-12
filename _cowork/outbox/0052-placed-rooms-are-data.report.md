---
id: "0052"
title: Placed rooms are data
source: 0052-placed-rooms-are-data.md
status: complete
branch: data-split
commit: d6d7a68
completed: 2026-12-12
---

## Summary

A placed room (`ModuleInstance`, `src/core/store.ts:11`) no longer carries its 3D object. It holds only `id`, `def`, `origin`, `rotation`, `mirrored` and `doubleHeight`. `ModuleStore` no longer imports three.js. Each floor's new `RoomsView` (`src/scene/roomsView.ts`, 108 lines, `floor.rooms`) owns the 3D objects. It follows the store and redraws them when the rooms change. `node scripts/check-flats.mjs` passed on all 31 flats before and after. The work is one commit, `d6d7a68`, and it changes no behaviour.

## What I did

- `src/core/store.ts`: removed `group` from `ModuleInstance`, along with the `container` constructor argument (now `constructor(private grid: Grid)`, `:83`), `groups`, `instanceFromObject`, `wallHeightProvider` and every mesh build, removal and position write. Added `subscribe(fn)` (`:48`). `changed()` (`:57`) tells subscribers first, then calls `onChange`, and every mutation now ends with it. `reconcileAfterResize` only tells subscribers (`:298`), because the grid's world origin shifts on a resize. It still does not call `onChange`, as before.
- Created `src/scene/roomsView.ts`: class `RoomsView` (`:29`), built with the floor group, grid and store, and subscribed to the store. `sync()` (`:74`) does four things on each change:
  - removes the object of any id that is gone, or whose instance object has changed;
  - builds an object for each new room;
  - rebuilds the object when rotation or mirror changed, keeping the selection highlight (the logic moved from the old `store.move`);
  - writes the position only when the computed world position changed, so a drop's settle animation on `position.y` is not reset by an unrelated change.
  The class also exposes `objectOf(id)` (`:46`), `groups` (`:51`, for raycasting), `instanceFromObject(obj)` (`:56`) and `wallHeightProvider`.
- `src/core/floor.ts:41,90`: `readonly rooms: RoomsView`, created right after the store. `setDimmed` (`:363`) reads objects through it.
- `src/core/floorManager.ts`: `wallHeightProvider` is now set on `floor.rooms` (`:152`). The stair-rise pass (`:300`), the wall rebuild (`:401`), the Interface and Structure views (`:500` and the structure loop) and the extent box now read `floor.rooms.objectOf(inst.id)`. `setActive` reassigns `dragDrop.rooms` and `selection.rooms` with `store`.
- `src/interaction/selection.ts`, `src/interaction/dragDrop.ts`: new constructor field `public rooms: RoomsView` after `store`. The 11 `x.group` uses in selection become `this.rooms.objectOf(x.id)`. Picking uses `this.rooms.groups` / `this.rooms.instanceFromObject`.
- `src/interaction/doubleHeightController.ts:65-68`, `src/app/selectionReadout.ts:106,111` and `src/scene/highlight.ts:36` read through `floor.rooms`. `src/app/interaction.ts:73,80` passes `f0.rooms`.
- `src/scene/moduleMesh.ts:50`: the comment now names `RoomsView.wallHeightProvider`.
- `PROJECT_STATE.md` (Data and File map): what a `ModuleInstance` holds and where its object lives.

## Findings

- The FloorManager's `onChange` passes (walls, stair rises, windows) change the room objects in place, so they need the objects to be current when they run. Telling the view before `onChange` keeps the old order. In the old code, the mesh was built inside `place`/`move` before `onChange`.
- `placeMany` suppresses `onChange` during its loop. The view is still told on each `place`, the same as the old per-place mesh build, and once more at the end. `disposeFloor` (`src/core/floorManager.ts:819`) unsets `onChange` before it clears a floor. The view still removes each object, because it listens separately.
- Room ids (`m<n>`) never repeat within a store. Even so, the view compares the instance object as well as the id. If an id ever came back with a new instance, the view would still build a fresh object.

## Evidence

- Before the change: `node scripts/check-flats.mjs` printed `PASS 31 flats, 0 differ, 35.2 s`.
- After the change: `CHECK_URL=http://localhost:5174 node scripts/check-flats.mjs` printed `PASS 31 flats, 0 differ, 33.6 s` (see Deviations for why the port changed).
- Browser checks on `/?fresh&project=flat-1-two-storey.json` (Vite from this repo):
  - All 24 objects on floor 0 are children of the floor group.
  - Placing a `bathroom_small` added an object at `gridToWorld(origin)`.
  - `rotate` replaced the object: the old one was detached and the new one attached at the right position.
  - `move` kept the same object and repositioned it.
  - `remove` detached it.
  - A click in the canvas selected the living room. Its emissive highlight was on, and the readout showed "Living room · Floor 0 · 7×5".
  - Delete followed by Cmd+Z restored it. Afterwards the room objects counted 24 and 41 on the two floors, matching the store sizes exactly, so no object was left orphaned.
  - No console errors.
- `npx tsc --noEmit`: clean (exit 0). `npm run build`: built in 6.38 s, with only the existing warning about chunks over 500 kB.

## Artifacts produced

- `src/scene/roomsView.ts`: the view.

## Decisions and rationale

- The view keeps its objects in sync with the store through a listener on the store, so the store needs no three.js. The listener runs synchronously, before `onChange`. A deferred redraw (for example, once per frame) would leave the wall pass and `settleDrop` with objects that are out of date.
- `selection` and `dragDrop` get a second field (`rooms`), reassigned with `store` in `setActive`. Replacing `store` with a floor reference would have touched every store call in both controllers (estimated 30 or more) for no change in behaviour.
- `wallHeightProvider` moved to the view, because only mesh building reads it.

## Deviations from the prompt

- Port: `preview_start "dev"` (`npm run dev`) found 5173 taken by another process. Netlify reported 5173 as "ready", and this repo's Vite moved to 5174. The before run and the first after run therefore went to whatever was serving 5173 at that moment; that process had exited by the time I looked. The after run quoted above went to 5174, confirmed by `lsof` as this repo's Vite. The baseline file was recorded on the pre-change code in run 0050, so the after run's PASS stands on its own.

## Blocked / did not do

None.

## Open questions for you

None.

## Suggested next prompt

Run 0053 as queued. Before running `check-flats`, check what is listening on 5173 (`lsof -iTCP:5173 -sTCP:LISTEN`). If that is not this repo's Vite, pass `CHECK_URL` with the port `preview_logs` reports. Room objects are now reached through `floor.rooms.objectOf(id)` (`src/scene/roomsView.ts:46`). Any floor-level data split in 0053 should keep `RoomsView` subscribed to the store before the FloorManager's `onChange`.
