import { computeDwellingGraph } from "../core/adjacencyGraph";
import { GraphView } from "../ui/graphView";
import * as W from "../core/words";
import { cutawayToggle, displayBody, displayHeader, displaySummary, graphCanvas, graphFloorLabel, graphLegend, graphRelayoutBtn, graphToggleDepth, graphToggleTouch, modelViewBtn, resetBtn, shortcutsBtn, shortcutsClose, shortcutsPanel, topViewBtn, viewControls, viewToggle } from "./dom";
import { controls, ctx, flat, flatView } from "./scene";
import { seedsToggle } from "./compass";

// ---- Camera framing: zoom-to-extent + plan (top) view ----
// "Zoom to extent" frames the camera on the actual content (all placed rooms/
// modules/stairs across VISIBLE floors, or the grid if empty) rather than a
// fixed position — like Rhino's Zoom Extents. Reset View always lands here,
// at the default axo angle, and always leaves plan mode first so it has one
// predictable destination regardless of what view you were just in.
export function resetToExtent(): void {
  if (planMode) {
    exitPlanMode(); // exitPlanMode already re-frames axo
    return;
  }
  ctx.frameBox(flatView.contentBox(), "axo");
}

// ---- Plan (top) view ----
// Looking straight down a multi-floor building only shows the topmost visible
// plate — useless as a plan — so entering plan mode auto-hides every floor
// ABOVE the active one (restored on exit) and re-frames straight down onto
// what's left, reading as "the plan of the floor I'm editing." Orbit ROTATION
// is locked while active (pan/zoom still work) so the plan reading can't be
// orbited away into an oblique, half-plan view; the toggle button is the only
// way in or out (besides Reset View, which also exits it).
export let planMode = false;
export let prePlanVisibility: boolean[] = [];

/** Re-derive which floors plan mode should hide from the CURRENT active floor
 *  — floors above it hidden, floors at-or-below restored to their pre-plan
 *  (or since-manually-toggled, see onToggleFloorVisibility) state. */
export function applyPlanVisibility(): void {
  const activeIdx = flatView.activeIndexValue;
  flat.floors.forEach((_, i) => {
    flatView.setFloorVisible(i, i <= activeIdx ? (prePlanVisibility[i] ?? true) : false);
  });
}

/**
 * Light the one segment that matches the current mode. The three view modes were
 * always mutually exclusive in the code; the segmented control is what makes
 * that visible, so it reads its state from the modes rather than tracking its
 * own. Called from every place that can change a mode.
 */
/** The Display card's header summary: what is on, in the order the toggles sit,
 *  or "all off". It is what makes a collapsed card readable, so it is recomputed
 *  wherever a toggle changes rather than only when the card opens. */
export function syncDisplaySummary(): void {
  const on: string[] = [];
  if (cutawayToggle.classList.contains("active")) on.push("Cutaway");
  if (seedsToggle.classList.contains("active")) on.push("Seeds");
  if (flatView.structureViewOn) on.push("Structure");
  if (flatView.interfaceViewOn) on.push("Interface");
  displaySummary.textContent = on.length ? on.join(" \u00b7 ") : W.DISPLAY_NOTHING_ON;
}

function syncViewSegments(): void {
  const diagram = graphView.visible;
  modelViewBtn.classList.toggle("active", !diagram && !planMode);
  topViewBtn.classList.toggle("active", !diagram && planMode);
  viewToggle.classList.toggle("active", diagram);
}

export function enterPlanMode(): void {
  if (planMode) return;
  setDiagramVisible(false); // mutually exclusive with the bubble-diagram view
  planMode = true;
  prePlanVisibility = flat.floors.map((_, i) => flatView.isFloorVisible(i));
  applyPlanVisibility();
  flatView.setDoorArcsVisible(true); // door-swing arcs are a plan-view symbol
  controls.enableRotate = false;
  ctx.frameBox(flatView.contentBox(), "top");
  syncViewSegments();
}

/** Leave plan mode: restore every floor's pre-plan visibility, unlock orbit,
 *  and re-frame back to the default axo extent (the one guaranteed exit). */
export function exitPlanMode(): void {
  if (!planMode) return;
  planMode = false;
  prePlanVisibility.forEach((v, i) => flatView.setFloorVisible(i, v));
  flatView.setDoorArcsVisible(false); // arcs are plan-only
  controls.enableRotate = true;
  ctx.frameBox(flatView.contentBox(), "axo");
  syncViewSegments();
}

// ---- Bubble-diagram (adjacency graph) view ----
export let graphView: GraphView;

function setDiagramVisible(show: boolean): void {
  if (graphView.visible === show) return;
  if (show && planMode) exitPlanMode(); // mutually exclusive with plan view
  graphView.toggle();
  // Hide the 3D-only chrome while in diagram mode (Check Layout stays available).
  const hide = graphView.visible ? "none" : "";
  resetBtn.style.display = hide;
  viewControls.style.display = hide; // cutaway toggle + compass dial
  syncViewSegments();
}

/** Wire the shortcuts panel, Frame, the three view buttons and the Display
 *  card, and create the bubble diagram. */
export function initViews(): void {
  // ---- Shortcuts legend (static content in index.html; just a visibility toggle) ----
  shortcutsBtn.addEventListener("click", () => shortcutsPanel.classList.toggle("open"));
  shortcutsClose.addEventListener("click", () => shortcutsPanel.classList.remove("open"));

  resetBtn.addEventListener("click", resetToExtent);

  modelViewBtn.addEventListener("click", () => {
    setDiagramVisible(false);
    exitPlanMode();
    syncViewSegments();
  });
  topViewBtn.addEventListener("click", () => {
    setDiagramVisible(false); // plan and diagram are exclusive
    enterPlanMode();
    syncViewSegments();
  });

  graphView = new GraphView(
    graphCanvas,
    () => computeDwellingGraph(flat.floors),
    () => flatView.activeIndexValue,
    graphFloorLabel,
    graphLegend,
    graphToggleTouch,
    graphToggleDepth,
    graphRelayoutBtn
  );

  viewToggle.addEventListener("click", () => {
    setDiagramVisible(true);
    syncViewSegments();
  });

  // ---- Display card ----
  // Collapsed by default: the summary in the header is what makes that readable,
  // so the card only has to open when something is being changed.
  displayHeader.addEventListener("click", () => {
    const open = !displayBody.classList.contains("open");
    displayBody.classList.toggle("open", open);
    displayHeader.setAttribute("aria-expanded", String(open));
    displayHeader.classList.toggle("open", open);
  });
}
