import * as THREE from "three";
import { worldNorthDir } from "../core/orientation";
import { setCutawayEnabled } from "../scene/cutaway";
import { createCompassDial } from "../ui/compassDial";
import * as W from "../core/words";
import { compassValue, cutawayToggle, northBadgeRot } from "./dom";
import { camera, commitHistory, flat, flatView } from "./scene";
import { syncDisplaySummary } from "./views";
import { clearValidation } from "./validation";

// ---- North compass + orientation-aware windows ----
// The compass DIAL is the control (drag to set north); the camera-aware north
// BADGE (updated each frame in animate) shows true on-screen north in both axo
// and plan. `displayNorthAngle` is the LIVE angle the badge reads — it tracks a
// drag continuously, but the WINDOWS only re-derive (and one undo snapshot is
// taken) on RELEASE, per the commit-on-release convention. Changing north also
// drops any stale validation report (it moves windows/orientation).
let displayNorthAngle = 0;
let compassDial: ReturnType<typeof createCompassDial>;

/** Re-sync the dial + live badge angle to the model's north (after load/undo,
 *  which set `flat.northAngle` through the rebuild path). */
export function syncNorthUI(): void {
  displayNorthAngle = flat.northAngle;
  compassDial.setAngle(flat.northAngle);
  compassValue.textContent = W.compassValue(Math.round(flat.northAngle));
}

/** Rotate the north badge to point at TRUE north on screen: project the world
 *  north direction through the camera and take its clockwise-from-up angle.
 *  Works for both axo and plan (the projection carries the view). */
const northWorld = new THREE.Vector3();
const originNDC = new THREE.Vector3();
export function updateNorthBadge(): void {
  const d = worldNorthDir(displayNorthAngle);
  originNDC.set(0, 0, 0).project(camera);
  northWorld.set(d.x, 0, d.z).project(camera);
  const dx = northWorld.x - originNDC.x;
  const dyUp = northWorld.y - originNDC.y; // NDC y is up
  const angle = (Math.atan2(dx, dyUp) * 180) / Math.PI; // clockwise from up
  // The first frame can run before the ResizeObserver has sized the canvas, so
  // the projection divides by a zero viewport and the angle comes out NaN.
  if (!Number.isFinite(angle)) return;
  northBadgeRot.setAttribute("transform", `rotate(${angle} 20 20)`);
}

// Cutaway toggle (default ON = current dollhouse behaviour). Session view-state
// only — never serialized, untouched by undo/load.
export let cutawayOn = true;

// "Show seeds" toggle (default OFF): thin outlines of each elastic room's
// authored seed rectangle inside its grown shell (plan + 3D). Pure view
// state — never serialized, untouched by undo/load.
export let seedsToggle: HTMLButtonElement;
export let seedsOn = false;

// "Structure" toggle (default OFF): renders the FIXED layer as built — wet
// rooms and stairs whole — and drops every other space to a bare plate. Pure
// view state: never serialized, untouched by undo/load; survives rebuilds
// (FlatView re-applies it).
//
// "Interface view" toggle (default OFF): shows only the binding level of a unit
// — perimeter with its glazing, wet cells, stair, balconies, entrance — and
// reduces everything else to one open plate. Same guarantees.
//
// The two are MUTUALLY EXCLUSIVE in the FlatView (they express a stripped
// room through the same `baseColor` slot), so turning one on turns the other
// off in the model; syncButtons re-reads the model rather than tracking the
// pair here, which is what keeps the two buttons from disagreeing with it.
let structureToggle: HTMLButtonElement;
let interfaceToggle: HTMLButtonElement;
function syncViewToggles(): void {
  structureToggle.classList.toggle("active", flatView.structureViewOn);
  interfaceToggle.classList.toggle("active", flatView.interfaceViewOn);
  syncDisplaySummary();
}

/** Create the compass dial, and wire the four Display toggles. */
export function initCompass(): void {
  displayNorthAngle = flat.northAngle;
  compassDial = createCompassDial({
    onInput: (deg) => {
      displayNorthAngle = deg; // badge follows the drag; windows wait for release
    },
    onCommit: (deg) => {
      displayNorthAngle = deg;
      flat.setNorthAngle(deg); // re-derives windows against the new north
      clearValidation();
      commitHistory(); // one snapshot per dial gesture (no-op if angle unchanged)
    },
  });
  document.getElementById("compass-row")!.prepend(compassDial.el);

  cutawayToggle.addEventListener("click", () => {
    cutawayOn = !cutawayOn;
    setCutawayEnabled(cutawayOn);
    cutawayToggle.classList.toggle("active", cutawayOn);
    syncDisplaySummary();
  });

  seedsToggle = document.getElementById("seeds-toggle") as HTMLButtonElement;
  seedsToggle.addEventListener("click", () => {
    seedsOn = !seedsOn;
    flatView.setSeedOutlinesVisible(seedsOn);
    seedsToggle.classList.toggle("active", seedsOn);
    syncDisplaySummary();
  });

  structureToggle = document.getElementById("structure-toggle") as HTMLButtonElement;
  interfaceToggle = document.getElementById("interface-toggle") as HTMLButtonElement;
  structureToggle.addEventListener("click", () => {
    flatView.setStructureView(!flatView.structureViewOn);
    syncViewToggles();
  });
  interfaceToggle.addEventListener("click", () => {
    flatView.setInterfaceView(!flatView.interfaceViewOn);
    syncViewToggles();
  });
}
