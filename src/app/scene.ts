import { type Grid } from "../core/grid";
import { FloorManager } from "../core/floorManager";
import { createScene, type SceneContext } from "../scene/sceneSetup";
import { saveDraft } from "../core/draft";
import { DEFAULT_COLS, DEFAULT_ROWS, canvas } from "./dom";
import { refreshFlatFigures } from "./figures";
import { draftStore } from "./session";
import { appState } from "./state";

// ---- Scene ----
export let ctx: SceneContext;
export let scene: SceneContext["scene"];
export let camera: SceneContext["camera"];
export let renderer: SceneContext["renderer"];
export let controls: SceneContext["controls"];
export let groundPlane: SceneContext["groundPlane"];

/** Size the (invisible) ground raycast plane to the active floor's grid plus a
 *  margin so the ghost can still snap — and read invalid (red) — just outside. */
export function sizeGroundPlane(grid: Grid): void {
  const margin = 6;
  groundPlane.scale.set(grid.worldWidth + margin, 1, grid.worldDepth + margin);
}

// ---- Floors ----
// FloorManager creates floor 0 up front so the interaction layer can bind to
// its grid/store; `attach` then activates it. Rooms + modules of a floor share
// ONE occupancy map; each floor is fully independent of the others.
export let floors: FloorManager;
export let f0: FloorManager["active"];

/** Create the three.js scene on the page's canvas, and the floors in it. */
export function initScene(): void {
  ctx = createScene(canvas);
  ({ scene, camera, renderer, controls, groundPlane } = ctx);
  floors = new FloorManager(scene, DEFAULT_COLS, DEFAULT_ROWS);
  f0 = floors.active;
}

// ---- Undo/redo history ----
// Snapshot-based (see core/history.ts): each mutating action commits a
// serialized-project snapshot; restore reuses the project-import rebuild path.
// Created near the end of setup (restore depends on functions defined below);
// controllers snapshot through this stable wrapper meanwhile.
// Every mutating action calls this, entrances and doors included — a wider
// net than `floors.onLayoutChange` (wired to the room STORE alone), so the
// flat's figures, its check chip, the empty state's drop hint and step 02's
// gate (run 0027, `refreshFlatFigures` below) all piggyback on the SAME
// single point rather than adding a second, narrower hook.
export const commitHistory = () => {
  const snapshot = appState.history?.commit() ?? null;
  refreshFlatFigures();
  // The flat is kept as you draw (run 0036). The SAME string the history just
  // took, so there is one serialization in the app and the draft cannot drift
  // from what undo restores. Every mutating action already comes through here.
  if (snapshot !== null) saveDraft(draftStore, snapshot);
};
