import "../style.css";
import "../../_cowork/design/landing/landing.css";
import landingMarkup from "../../_cowork/design/landing/landing.html?raw";

export const DEFAULT_COLS = 16;
export const DEFAULT_ROWS = 16;

// Before anything asks the document for a piece of the landing. The fragment
// ships `hidden` and ships `data-app="flat"` already set, so this app never
// shows the building app's doors for a frame and nothing is on screen until
// `showLanding` decides it should be.
document.body.insertAdjacentHTML("beforeend", landingMarkup);
{
  const forms = document.getElementById("landing-forms") as HTMLElement;
  const slot = document.getElementById("landing-extra") as HTMLElement;
  // The fragment lets an app put markup in exactly one place. These two forms
  // are the only thing this app adds there.
  while (forms.firstElementChild) slot.append(forms.firstElementChild);
  forms.remove();
  // The written way out goes UNDER the doors, so it goes into the doors
  // column itself rather than the slot beside it (run 0040). It is this app's
  // own element either way, and the shared file is not edited to hold it.
  document
    .getElementById("landing-doors")!
    .append(document.getElementById("landing-start-again")!);
}

export const canvas = document.getElementById("scene") as HTMLCanvasElement;
export const sidebar = document.getElementById("sidebar") as HTMLElement;
export const resetBtn = document.getElementById("reset-view") as HTMLButtonElement;
export const graphCanvas = document.getElementById("graph-canvas") as HTMLCanvasElement;
export const viewToggle = document.getElementById("view-toggle") as HTMLButtonElement;
export const topViewBtn = document.getElementById("top-view-toggle") as HTMLButtonElement;
export const modelViewBtn = document.getElementById("model-view-toggle") as HTMLButtonElement;
export const saveOpenBtn = document.getElementById("saveopen-btn") as HTMLButtonElement;
export const saveOpenMenu = document.getElementById("saveopen-menu") as HTMLElement;
export const graphFloorLabel = document.getElementById("graph-floor-label") as HTMLElement;
export const graphLegend = document.getElementById("graph-legend") as HTMLElement;
export const graphToggleTouch = document.getElementById("graph-toggle-touch") as HTMLInputElement;
export const graphToggleDepth = document.getElementById("graph-toggle-depth") as HTMLInputElement;
export const graphRelayoutBtn = document.getElementById("graph-relayout") as HTMLButtonElement;
export const validationPanel = document.getElementById("validation-panel") as HTMLElement;
// Declared up here rather than beside the file-drop handlers below, because
// `clearValidation` reaches for it and can run during the ?project= load.
export const viewport = document.getElementById("viewport") as HTMLElement;
export const undoBtn = document.getElementById("undo-btn") as HTMLButtonElement;
export const redoBtn = document.getElementById("redo-btn") as HTMLButtonElement;
export const selectionReadout = document.getElementById("selection-readout") as HTMLElement;
export const selectionText = document.getElementById("selection-text") as HTMLElement;
export const shortcutsBtn = document.getElementById("shortcuts-btn") as HTMLButtonElement;
export const shortcutsPanel = document.getElementById("shortcuts-panel") as HTMLElement;
export const shortcutsClose = document.getElementById("shortcuts-close") as HTMLButtonElement;
export const viewControls = document.getElementById("view-controls") as HTMLElement;
export const cutawayToggle = document.getElementById("cutaway-toggle") as HTMLButtonElement;
export const displayHeader = document.getElementById("display-header") as HTMLButtonElement;
export const displayBody = document.getElementById("display-body") as HTMLElement;
export const displaySummary = document.getElementById("display-summary") as HTMLElement;
export const compassValue = document.getElementById("compass-value") as HTMLElement;
const northBadge = document.getElementById("north-badge") as HTMLElement;
export const northBadgeRot = northBadge.querySelector(".nb-rot") as SVGElement;
