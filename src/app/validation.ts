import { computeDwellingGraph } from "../core/adjacencyGraph";
import { validate, computeEntranceDepths, type Violation } from "../core/rules";
import { renderValidationPanel } from "../ui/validationPanel";
import { applyRoomHighlights, clearRoomHighlights, setHoverEmphasis, clearHoverEmphasis } from "../scene/highlight";
import { validationPanel, viewport } from "./dom";
import { flat, flatView } from "./scene";
import { graphView } from "./views";

// ---- Layout rules validation (on-demand "Check Layout") ----
// Advisory only: never blocks placement. Computed on click against the WHOLE
// DWELLING graph (all floors + cross-floor stair edges, rooted at entrances);
// surfaced in the text panel, the bubble diagram, and the 3D view. Cleared on
// any layout change.
let validated = false;

export function clearValidation(): void {
  validationPanel.style.display = "none";
  validationPanel.replaceChildren();
  // The sheet covers the bottom 256px of the viewport, so the overlay clusters
  // anchored there lift while it is open and return when it closes.
  viewport.classList.remove("sheet-open");
  graphView.clearHighlights();
  clearHoverEmphasis();
  if (validated) clearRoomHighlights(flatView.views);
  validated = false;
}

/** Hovering a report card emphasizes its target(s) in both the diagram and
 *  the 3D view, layered on top of the normal post-check tier highlighting
 *  (never replacing it — see `GraphView.setHover` / `setHoverEmphasis`'s doc
 *  comments). Unhover (`v === null`) reverts to that normal highlighting. */
function onHoverViolation(v: Violation | null): void {
  graphView.setHover(v);
  if (v) setHoverEmphasis(flatView.views, v.nodeIds, v.entranceIds ?? []);
  else clearHoverEmphasis();
}

export function runCheck(): void {
  const graph = computeDwellingGraph(flat.floors);
  const violations = validate(graph, flat.orientationPreference);
  const depths = computeEntranceDepths(graph);
  graphView.setHover(null); // a stale hover from the previous report shouldn't survive a re-check
  clearHoverEmphasis();
  renderValidationPanel(validationPanel, graph, violations, depths, clearValidation, onHoverViolation);
  viewport.classList.add("sheet-open");
  graphView.setHighlights(violations);
  // (Diagram depth badges are computed by GraphView itself each frame from the
  // live graph when its depth toggle is on — no longer pushed from here, so
  // they no longer require Check Layout to appear. See GraphView.frame().)
  applyRoomHighlights(flatView.views, violations);
  validated = true;
}

// The Check Layout button left the top bar in run 0027. The check chip is the
// way in now (`refreshFlatFigures` wires both copies of it to `runCheck`), and
// the report closes from its own ✕, which `renderValidationPanel` has always
// carried. Escape is still NOT a second way out: it already arbitrates
// drag-abort, selection-clear and plan-view exit (see the keydown handler),
// and giving it a fourth meaning would make which one fires depend on state
// the user cannot see.
/** A stale report is worse than none: drop it as soon as any floor's layout
 *  changes (validation spans the whole dwelling now). */
export function initValidation(): void {
  flat.onLayoutChange = () => clearValidation();
}
