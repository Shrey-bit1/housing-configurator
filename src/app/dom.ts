import "../style.css";
import "../../_cowork/design/landing/landing.css";
import landingMarkup from "../../_cowork/design/landing/landing.html?raw";

export const DEFAULT_COLS = 16;
export const DEFAULT_ROWS = 16;

// The page's elements, looked up once by `initDom`.
export let canvas: HTMLCanvasElement;
export let sidebar: HTMLElement;
export let resetBtn: HTMLButtonElement;
export let graphCanvas: HTMLCanvasElement;
export let viewToggle: HTMLButtonElement;
export let topViewBtn: HTMLButtonElement;
export let modelViewBtn: HTMLButtonElement;
export let saveOpenBtn: HTMLButtonElement;
export let saveOpenMenu: HTMLElement;
export let graphFloorLabel: HTMLElement;
export let graphLegend: HTMLElement;
export let graphToggleTouch: HTMLInputElement;
export let graphToggleDepth: HTMLInputElement;
export let graphRelayoutBtn: HTMLButtonElement;
export let validationPanel: HTMLElement;
export let viewport: HTMLElement;
export let undoBtn: HTMLButtonElement;
export let redoBtn: HTMLButtonElement;
export let selectionReadout: HTMLElement;
export let selectionText: HTMLElement;
export let shortcutsBtn: HTMLButtonElement;
export let shortcutsPanel: HTMLElement;
export let shortcutsClose: HTMLButtonElement;
export let viewControls: HTMLElement;
export let cutawayToggle: HTMLButtonElement;
export let displayHeader: HTMLButtonElement;
export let displayBody: HTMLElement;
export let displaySummary: HTMLElement;
export let compassValue: HTMLElement;
export let northBadgeRot: SVGElement;

/** Insert the landing fragment, then look up every element above. First in
 *  start-up: every other init reads these. */
export function initDom(): void {
  // Before anything asks the document for a piece of the landing. The fragment
  // ships `hidden` and ships `data-app="flat"` already set, so this app never
  // shows the building app's doors for a frame and nothing is on screen until
  // `showLanding` decides it should be.
  document.body.insertAdjacentHTML("beforeend", landingMarkup);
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

  canvas = document.getElementById("scene") as HTMLCanvasElement;
  sidebar = document.getElementById("sidebar") as HTMLElement;
  resetBtn = document.getElementById("reset-view") as HTMLButtonElement;
  graphCanvas = document.getElementById("graph-canvas") as HTMLCanvasElement;
  viewToggle = document.getElementById("view-toggle") as HTMLButtonElement;
  topViewBtn = document.getElementById("top-view-toggle") as HTMLButtonElement;
  modelViewBtn = document.getElementById("model-view-toggle") as HTMLButtonElement;
  saveOpenBtn = document.getElementById("saveopen-btn") as HTMLButtonElement;
  saveOpenMenu = document.getElementById("saveopen-menu") as HTMLElement;
  graphFloorLabel = document.getElementById("graph-floor-label") as HTMLElement;
  graphLegend = document.getElementById("graph-legend") as HTMLElement;
  graphToggleTouch = document.getElementById("graph-toggle-touch") as HTMLInputElement;
  graphToggleDepth = document.getElementById("graph-toggle-depth") as HTMLInputElement;
  graphRelayoutBtn = document.getElementById("graph-relayout") as HTMLButtonElement;
  validationPanel = document.getElementById("validation-panel") as HTMLElement;
  viewport = document.getElementById("viewport") as HTMLElement;
  undoBtn = document.getElementById("undo-btn") as HTMLButtonElement;
  redoBtn = document.getElementById("redo-btn") as HTMLButtonElement;
  selectionReadout = document.getElementById("selection-readout") as HTMLElement;
  selectionText = document.getElementById("selection-text") as HTMLElement;
  shortcutsBtn = document.getElementById("shortcuts-btn") as HTMLButtonElement;
  shortcutsPanel = document.getElementById("shortcuts-panel") as HTMLElement;
  shortcutsClose = document.getElementById("shortcuts-close") as HTMLButtonElement;
  viewControls = document.getElementById("view-controls") as HTMLElement;
  cutawayToggle = document.getElementById("cutaway-toggle") as HTMLButtonElement;
  displayHeader = document.getElementById("display-header") as HTMLButtonElement;
  displayBody = document.getElementById("display-body") as HTMLElement;
  displaySummary = document.getElementById("display-summary") as HTMLElement;
  compassValue = document.getElementById("compass-value") as HTMLElement;
  const northBadge = document.getElementById("north-badge") as HTMLElement;
  northBadgeRot = northBadge.querySelector(".nb-rot") as SVGElement;
}
