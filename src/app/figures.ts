import * as THREE from "three";
import { computeDwellingGraph } from "../core/adjacencyGraph";
import { validate } from "../core/rules";
import { buildUnitExport } from "../core/unitExport";
import { unitStats } from "../core/unitStats";
import { flatPhase, showsDropHint, checksRun, DASH, EMPTY_HINT, type FlatPhase } from "../core/flatState";
import * as W from "../core/words";
import { canvas } from "./dom";
import { camera, flat, flatView } from "./scene";
import { runCheck } from "./validation";
import { syncStepTabs } from "./steps";
import { syncSaveDialog } from "./session";
import { sendStateAfterEdit } from "./results";

// ---- The flat's own figures (run 0026 in the save column; run 0027 in the
// top bar while drawing and under the drawing while sending) ----
// They read what the CURRENT design already is, not what a save is about to
// write, straight from `floors` — the same source `buildUnitExport` and
// `validate` read for the layout report and for the unit build below.
//
// TWO places render them, one per step, and never both at once: the bar's
// strip (step 01) and the read-out under the drawing (step 02). One call
// writes both, so they cannot drift.
let figBar: HTMLElement;
let figAreaEl: HTMLElement;
let figStoreysEl: HTMLElement;
let figGlazingEl: HTMLElement;
let figCheckEl: HTMLButtonElement;
let readoutEl: HTMLElement;
export let frNameEl: HTMLElement;
let frAreaEl: HTMLElement;
let frStoreysEl: HTMLElement;
let frGlazingEl: HTMLElement;
let frRoomsEl: HTMLElement;
let frCheckEl: HTMLButtonElement;
let dropHintEl: SVGSVGElement;
let dropHintShape: SVGPolygonElement;
let dropHintLabel: SVGTextElement;

/**
 * Trace the ACTIVE floor's grid onto the screen, so the empty state's hint is
 * the plate's own size and shape.
 *
 * It was a CSS diamond of a fixed 190px, which could not be either: how big the
 * plate looks depends on the grid dimensions and on where the camera is, and a
 * box in the page knows neither. So the four corners are projected through the
 * camera every frame the hint is up, which is only ever an empty flat.
 *
 * The grid is centred on the world origin (`sizeGroundPlane` above scales a
 * unit plane, and `flatView.ts:581` reads the same half-extents), so the
 * corners are ±half the world width by ±half the world depth at the floor's
 * own height.
 */
const dropHintCorner = new THREE.Vector3();
export function syncDropHint(): void {
  if (!dropHintEl.classList.contains("show")) return;
  // The hint is also drawn outside the loop, on the frame it appears, when the
  // renderer may not have run since the camera last moved. `project` reads
  // `matrixWorldInverse`, which only the renderer maintains, so refresh both
  // here rather than trusting whatever the last render left behind.
  camera.updateMatrixWorld();
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  const grid = flatView.active.grid;
  const halfW = grid.worldWidth / 2;
  const halfD = grid.worldDepth / 2;
  const y = flatView.activeView.group.position.y;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  let cx = 0;
  let cy = 0;
  const points: string[] = [];
  // Wound in order, so the polygon is the quadrilateral and not a bow tie.
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    dropHintCorner.set(sx * halfW, y, sz * halfD).project(camera);
    const px = (dropHintCorner.x * 0.5 + 0.5) * w;
    const py = (-dropHintCorner.y * 0.5 + 0.5) * h;
    points.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    cx += px / 4;
    cy += py / 4;
  }
  dropHintShape.setAttribute("points", points.join(" "));
  dropHintLabel.setAttribute("x", cx.toFixed(1));
  dropHintLabel.setAttribute("y", cy.toFixed(1));
}

/** Where each animated element's tween currently is, and its in-flight
 *  frame handle, so a second call retargets instead of restarting: found
 *  live that a CSS `@property`-animated counter, restarted by toggling its
 *  class, snaps back to the registered `initial-value` the INSTANT the
 *  class is removed (that is the only place its value lived), which is why
 *  the number was starting from zero on every edit instead of from wherever
 *  it last landed. A plain rAF tween keeps that value in JS instead. */
const countState = new WeakMap<HTMLElement, { shown: number; raf: number }>();

/** Animates `el`'s text from wherever it last landed to `to` over 700ms —
 *  "the numbers count up when the flat changes", not always from zero.
 *  Calling this again before the previous tween finishes cancels it and
 *  retargets from the CURRENT displayed value, so repeated edits (an entrance
 *  right after a room) retarget smoothly instead of restarting and visibly
 *  juddering. */
function animateCount(el: HTMLElement, to: number): void {
  const target = Math.max(0, Math.round(to));
  const state = countState.get(el) ?? { shown: 0, raf: 0 };
  cancelAnimationFrame(state.raf);
  const from = state.shown;
  // A hidden tab runs no animation frames at all, so a tween started there
  // would never write its own result and the number would sit at whatever it
  // last showed until the next edit (found live: an area stuck on a dash
  // while the storeys and glazing beside it were right). Write it straight
  // out instead; there is nobody watching it move.
  if (document.hidden) {
    el.textContent = String(target);
    state.shown = target;
    state.raf = 0;
    countState.set(el, state);
    return;
  }
  if (from === target) {
    el.textContent = String(target);
    state.raf = 0;
    countState.set(el, state);
    return;
  }
  const start = performance.now();
  const DURATION = 700;
  const tick = (now: number): void => {
    const t = Math.min(1, (now - start) / DURATION);
    const eased = 1 - (1 - t) ** 3; // ease-out cubic
    const value = Math.round(from + (target - from) * eased);
    el.textContent = String(value);
    // Kept current every frame, not only on completion, so a SECOND edit
    // arriving before this tween finishes retargets from what is actually
    // on screen rather than from where the last completed tween started.
    state.shown = value;
    state.raf = t < 1 ? requestAnimationFrame(tick) : 0;
    if (t >= 1) state.shown = target;
    countState.set(el, state);
  };
  state.raf = requestAnimationFrame(tick);
  countState.set(el, state);
}

/** How many modules are placed across every floor, of any kind. The one
 *  input the empty-state rule needs: a resident who has dropped a single
 *  hall tile has started, and the grid should stop hinting at them. */
function placedRooms(): number {
  return flat.floors.reduce((n, f) => n + f.store.instances.size, 0);
}

/** How many of those are ROOMS, which is what step 02's fourth figure
 *  claims to count. Circulation, outdoor and stairs are placed the same
 *  way but are not rooms, and a 1x1 hall tile counting as one would make
 *  a four-room flat read as twenty-nine (found live). The three tests are
 *  `unitExport.ts`'s own `kindOf`, restated rather than imported, since
 *  that function is internal to the export. */
function habitableRooms(): number {
  return flat.floors.reduce(
    (n, f) =>
      n +
      [...f.store.instances.values()].filter(
        (i) =>
          i.def.cluster !== "outdoor" && i.def.cluster !== "circulation" && i.def.category !== "stair"
      ).length,
    0
  );
}

/** The phase the whole chrome reads, recomputed here and nowhere else
 *  (run 0027). Kept as the last answer so a caller that only wants to ask
 *  "can this be sent yet?" does not have to build the unit again. */
export let phase: FlatPhase = "empty";

/** What the layout check has to say about this flat, in the rules' own words.
 *  Collected once in `refreshFlatFigures`, from the same violations the chip
 *  counts and the report lists, and read by the one button rule (run 0036, the
 *  words themselves in run 0038). The chip shows how many; the button shows
 *  how many and, under it, which. This file is its one owner. */
export let complaints: string[] = [];

/**
 * Recomputed on every mutating action (`commitHistory`, above) and once at
 * startup: the phase, the three figures, the check chip, the drop hint and
 * the step-02 gate, all from ONE build of the unit through
 * `buildUnitExport`, the same function the save itself calls, so nothing on
 * screen can disagree with what a send would write.
 *
 * Before anything is placed the figures read dashes, the name reads
 * "Untitled" and the chip is a hint rather than a fault: an untouched grid
 * has no fault to report. From the first placed room the numbers and the
 * check line behave exactly as they did before run 0027, including the
 * gate's own reason when the unit cannot be built yet.
 */
export function refreshFlatFigures(): void {
  // A flat that has been edited has not been sent as it now stands, so step 02's
  // button goes back to being the send button and, if something DID go to the
  // group before this edit, says so underneath (run 0034, run 0035).
  sendStateAfterEdit();
  const rooms = placedRooms();
  const built = buildUnitExport(flat, "", "#000000");
  phase = flatPhase(rooms, built.ok);
  const stats = built.ok ? unitStats(built.file.storeys) : { areaM2: 0, storeys: 0, glazingM: 0 };
  const empty = phase === "empty";

  // A figure is only shown when the unit BUILDS, since `unitStats` reading
  // that one build is the only source any of these numbers have. Before the
  // first room there is nothing to measure; while the flat has no way in
  // there is no unit to measure either, and run 0026 showed 0 m² there,
  // which reads as a measurement rather than as the absence of one. A dash
  // says the true thing in both cases, and the chip beside it says which.
  const measured = built.ok;
  const storeys = measured ? String(stats.storeys) : DASH;
  const glazing = measured ? String(stats.glazingM) : DASH;
  // The area is the one figure that counts up, matching the wireframe (only
  // its area carries the counting class).
  for (const el of [figAreaEl, frAreaEl]) {
    if (!measured) el.textContent = DASH;
    else animateCount(el, stats.areaM2);
  }
  figStoreysEl.textContent = storeys;
  figGlazingEl.textContent = glazing;
  frStoreysEl.textContent = storeys;
  frGlazingEl.textContent = glazing;
  frRoomsEl.textContent = empty ? DASH : String(habitableRooms());
  figBar.classList.toggle("figures-empty", !measured);
  readoutEl.classList.toggle("figures-empty", !measured);

  // The check chip, in both places. It is the only way into the layout
  // report since Check Layout left the bar (run 0027), so it stays
  // pressable in every state; the empty phase is the one exception, where
  // there is nothing to report and it reads as the hint the wireframe
  // asks for.
  let label: string;
  let cls: string;
  let title: string;
  if (!checksRun(phase)) {
    complaints = [];
    // A hint, carrying no fault: it drops the pill outline entirely and
    // reads as the muted sentence FlatEmpty.dc.html shows in its card.
    label = EMPTY_HINT;
    cls = "chip chip-hint";
    title = EMPTY_HINT;
  } else if (!built.ok) {
    complaints = [built.reason];
    label = "1 must fix";
    cls = "chip chip-acc";
    title = built.reason;
  } else {
    const hard = validate(
      computeDwellingGraph(flat.floors),
      flat.orientationPreference
    ).filter((v) => v.severity === "hard");
    // The same violations the chip counts and the report lists, kept for step
    // 02's button so the three can never disagree about what there is to look
    // at (run 0036, run 0038).
    complaints = hard.map((v) => v.description);
    label = hard.length ? W.mustFixLabel(hard.length) : W.ALL_CHECKS_PASS;
    cls = hard.length ? "chip chip-acc" : "chip chip-ok";
    title = W.checkChipTooltip(hard.length ? hard[0].description : "");
  }
  for (const chip of [figCheckEl, frCheckEl]) {
    chip.className = cls;
    chip.textContent = label;
    chip.title = title;
    chip.disabled = !checksRun(phase);
  }

  dropHintEl.classList.toggle("show", showsDropHint(phase));
  // Once on the way in, so it is right on the frame it appears rather than one
  // frame later; `animate` keeps it right after that.
  syncDropHint();
  syncStepTabs();
  syncSaveDialog();
}

/** Look up the figures' elements. "Show me" and the chip are the same door
 *  into the layout report, which is the report Check Layout used to open from
 *  the bar. */
export function initFigures(): void {
  figBar = document.getElementById("tb-figures") as HTMLElement;
  figAreaEl = document.getElementById("fig-area") as HTMLElement;
  figStoreysEl = document.getElementById("fig-storeys") as HTMLElement;
  figGlazingEl = document.getElementById("fig-glazing") as HTMLElement;
  figCheckEl = document.getElementById("fig-check") as HTMLButtonElement;
  readoutEl = document.getElementById("flat-readout") as HTMLElement;
  frNameEl = document.getElementById("fr-name") as HTMLElement;
  frAreaEl = document.getElementById("fr-area") as HTMLElement;
  frStoreysEl = document.getElementById("fr-storeys") as HTMLElement;
  frGlazingEl = document.getElementById("fr-glazing") as HTMLElement;
  frRoomsEl = document.getElementById("fr-rooms") as HTMLElement;
  frCheckEl = document.getElementById("fr-check") as HTMLButtonElement;
  dropHintEl = document.getElementById("drop-hint") as unknown as SVGSVGElement;
  dropHintShape = document.getElementById("drop-hint-shape") as unknown as SVGPolygonElement;
  dropHintLabel = document.getElementById("drop-hint-label") as unknown as SVGTextElement;
  figCheckEl.addEventListener("click", () => runCheck());
  frCheckEl.addEventListener("click", () => runCheck());
}
