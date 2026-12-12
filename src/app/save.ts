import { openSaveDialog } from "./session";

// ---- One save, three outputs (run 0019; PROJECT_STATE §11) ----
// Saving used to cost three trips through the menu: Export project, Export
// unit, Save to library. One dialog now asks which of the three to write and
// writes them, and the three outputs stay three separate things on disk and in
// the model. What collapsed is the doing.
//
// The design NUMBER is the only text input: it names the project file `Flat n`
// and the unit and its library entry `Unit n` (src/library/naming.ts), so one
// dwelling carries one number across both. The dialog opens on the next free
// number, so a run of units needs no typing at all.
//
// The decision rules live in src/core/savePlan.ts, pure and tested; the bytes
// and filenames live in src/core/saveFiles.ts, so the guarantee that this
// writes exactly what the old paths wrote is testable rather than asserted.

/** Where the library manifest is served from. One constant, read by the save
 *  dialog (next free number, replace-or-new) and the browser alike. */
export const UNITS_MANIFEST_URL = "/units/index.json";

/** Small deterministic default palette; picked by name hash so the same name
 *  always proposes the same colour (bottom-up's catalog colour family). */
const UNIT_COLORS = ["#4dabf7", "#38d9a9", "#ffd43b", "#ff922b", "#ff6b6b", "#9775fa", "#f783ac"];
export function defaultUnitColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return UNIT_COLORS[h % UNIT_COLORS.length];
}

/** Anchor-download a Blob URL or data URL under `filename`. */
export function downloadAs(href: string, filename: string, revoke: boolean): void {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  if (revoke) URL.revokeObjectURL(href);
}

// The save column is always visible (run 0026) — not a `<dialog>` any more,
// so there is no show/hide; `openSaveDialog` (below) now means "refresh the
// column's proposed number and session-derived state", called at startup and
// whenever "More" is opened.
export let saveColorInput: HTMLInputElement;
export let saveNamesLine: HTMLElement;
export let saveResultsEl: HTMLElement;
export let saveGoBtn: HTMLButtonElement;
export let saveGoLabelEl: HTMLElement;
export let sendStaleEl: HTMLElement;
export let sendFaultsEl: HTMLElement;

// ---- "More": folded by default (run 0026), holding the design number,
// colour and the five checkboxes that used to be the whole dialog. ----
let moreToggle: HTMLButtonElement;
let moreBody: HTMLElement;
let morePlus: HTMLElement;
function setMoreOpen(open: boolean): void {
  moreBody.hidden = !open;
  moreToggle.setAttribute("aria-expanded", String(open));
  morePlus.textContent = open ? "−" : "+";
  // The proposed number can go stale while folded (another resident may have
  // published in the meantime); refresh it whenever a resident actually opens
  // this, same as opening the old dialog used to.
  if (open) void openSaveDialog();
}

/** The save column's elements and its two folds. */
export function initSave(): void {
  saveColorInput = document.getElementById("save-color") as HTMLInputElement;
  saveNamesLine = document.getElementById("save-names") as HTMLElement;
  saveResultsEl = document.getElementById("send-results") as HTMLElement;
  saveGoBtn = document.getElementById("save-go") as HTMLButtonElement;
  saveGoLabelEl = document.getElementById("save-go-label") as HTMLElement;
  sendStaleEl = document.getElementById("send-stale") as HTMLElement;
  sendFaultsEl = document.getElementById("send-faults") as HTMLElement;

  moreToggle = document.getElementById("more-toggle") as HTMLButtonElement;
  moreBody = document.getElementById("more-body") as HTMLElement;
  morePlus = document.getElementById("more-plus") as HTMLElement;
  moreToggle.addEventListener("click", () => setMoreOpen(moreBody.hidden));

  // The column's own minimize (found live: a resident needs a way to get the
  // whole thing out of the way, not just fold "More"). Collapsing hides the
  // three cards; the toggle itself stays docked at the column's own top-right
  // corner, matching #display-header's header/body pattern.
  const saveColumnToggle = document.getElementById("save-column-toggle") as HTMLButtonElement;
  const saveColumnBody = document.getElementById("save-column-body") as HTMLElement;
  saveColumnToggle.addEventListener("click", () => {
    const open = saveColumnBody.hidden;
    saveColumnBody.hidden = !open;
    saveColumnToggle.setAttribute("aria-expanded", String(open));
  });
}
