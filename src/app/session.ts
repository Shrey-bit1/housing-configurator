import { sendButton, UNTITLED } from "../core/flatState";
import { type ForgetfulStore } from "../core/draft";
import { unitNameFor, nextFreeNumber } from "../library/naming";
import { parseUnitLibraryIndex, type UnitManifestEntry } from "../library/manifest";
import * as W from "../core/words";
import { readSession, writeSession, normalizeCode, whoLine, sessionLine } from "../session/session";
import { UNITS_MANIFEST_URL, defaultUnitColor, saveColorInput, saveGoBtn, saveGoLabelEl, saveNamesLine, sendFaultsEl, sendStaleEl } from "./save";
import { frNameEl, phase } from "./figures";
import { appState } from "./state";

// ---- The session: who, and which room (src/session/session.ts) -------------
// Two fields at the top of the save dialog, remembered in localStorage under
// one key and shown in the top bar. A `?session=` in the URL wins over the
// stored code and is stored. Neither is ever written into a project file.
let saveWhoLineEl: HTMLElement;
let saveWhoChangeBtn: HTMLButtonElement;
let saveSessionFields: HTMLElement;
/** Whether the resident asked to see the two fields again. Once open, they
 *  stay open for the visit: somebody who pressed "change" is mid-correction and
 *  should not have the fields fold under them on the next keystroke. */
let whoFieldsOpen = false;
export let saveResidentInput: HTMLInputElement;
export let saveCodeInput: HTMLInputElement;
// The Replace tick went in run 0036. A flat belongs to whoever published it
// (docs/store.md), and taking over somebody else's is no longer something a
// resident can do from this screen. The store still refuses it with a 409,
// which is reported as it comes.
let tbSession: HTMLElement;
let tbCode: HTMLElement;

// Run 0025 folded these two fields behind a one-line summary once both were
// set, which earned its place while they sat at the top of a save dialog
// full of other things. On step 02 they ARE the screen, next to the button
// that uses them (FlatSend.dc.html), so run 0027 retired the fold and both
// fields stay open.

/** localStorage, or null where the browser refuses it (a sandboxed frame). */
/** The draft's own storage, separate from the session's only so that a
 *  failure to read one cannot cost the other. Same `localStorage`. */
export const draftStore: ForgetfulStore | null = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

export const sessionStorageArea = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();

/** The top-bar line and the Publish checkbox follow the two fields: while
 *  either is empty the checkbox is off, disabled, and its note says why; the
 *  moment both are filled it comes back with the remembered choice. */
export function syncSessionUI(): void {
  // Who is sending and where to, answered once on the landing (run 0036). The
  // fields are folded while the answer is complete, and open while it is not,
  // because a resident who has not said who they are needs somewhere to say it.
  const who = whoLine(appState.session);
  saveWhoLineEl.textContent = who.line;
  saveWhoChangeBtn.hidden = !who.ready;
  saveSessionFields.hidden = who.ready && !whoFieldsOpen;
  tbSession.textContent = sessionLine(appState.session);
  tbSession.classList.toggle("set", appState.session.code.length > 0);
  // The code itself, read from `session` rather than kept anywhere new, so
  // there is still exactly one place it lives.
  tbCode.textContent = appState.session.code;
  tbCode.hidden = appState.session.code.length === 0;
}

function onSessionInput(): void {
  appState.session = { resident: saveResidentInput.value, code: normalizeCode(saveCodeInput.value) };
  if (saveCodeInput.value !== appState.session.code) saveCodeInput.value = appState.session.code;
  writeSession(sessionStorageArea, appState.session);
  syncSessionUI();
  syncSaveDialog();
}

/** Read who you are and which group (the address first), and show it in the
 *  send panel's two fields and the top bar. */
export function initSession(): void {
  saveWhoLineEl = document.getElementById("save-who-line") as HTMLElement;
  saveWhoChangeBtn = document.getElementById("save-who-change") as HTMLButtonElement;
  saveSessionFields = document.getElementById("save-session-fields") as HTMLElement;
  saveResidentInput = document.getElementById("save-resident") as HTMLInputElement;
  saveCodeInput = document.getElementById("save-session") as HTMLInputElement;
  tbSession = document.getElementById("tb-session") as HTMLElement;
  tbCode = document.getElementById("tb-code") as HTMLElement;
  appState.session = readSession(sessionStorageArea, location.search);
  saveWhoChangeBtn.addEventListener("click", () => {
    whoFieldsOpen = true;
    syncSessionUI();
    saveCodeInput.focus();
  });
  saveResidentInput.addEventListener("input", onSessionInput);
  saveCodeInput.addEventListener("input", onSessionInput);
  saveResidentInput.value = appState.session.resident;
  saveCodeInput.value = appState.session.code;
  syncSessionUI();
}

/** The design number, chosen automatically (run 0036). */
export function saveDesignNumber(): number {
  return appState.designNumber;
}

/** Names line, proposed colour, and the Send button's enabled state, all
 *  re-derived from the inputs. Nothing ticked is not a save, and a flat with
 *  no way in cannot be sent at all (run 0027's one rule, the same one that
 *  gates step 02, so the button and the tab can never disagree). */
export function syncSaveDialog(): void {
  const n = saveDesignNumber();
  // The flat's name lives here rather than in `refreshFlatFigures` because
  // the design number is proposed ASYNCHRONOUSLY (the manifest and the
  // group's own flats are both fetched): the figures are drawn long before
  // the number lands, and this is the one function that runs again when it
  // does (found live, where the read-out said "Unit 1" beside a line
  // promising "Flat 6 and Unit 6").
  frNameEl.textContent = phase === "empty" ? UNTITLED : unitNameFor(n);
  // What the flat will be called in the group. One name now rather than a
  // list built from four checkboxes (run 0036).
  saveNamesLine.textContent =
    W.itBecomes(unitNameFor(n)) +
    (numberCountsSession ? `, the next free number in the library and in ${appState.session.code}` : "");
  if (!appState.saveColorTouched) saveColorInput.value = defaultUnitColor(unitNameFor(n));
  // ONE rule for the button and the line under it (run 0036), over three
  // facts: whether the flat is ready, how far it has got towards the group,
  // and what the layout check has to say. Nothing here decides any of it.
  const button = sendButton(phase, appState.sendState, appState.complaints);
  saveGoLabelEl.textContent = button.label;
  sendStaleEl.textContent = button.notice;
  // One line per fault, in the rule's own words, from the same list the report
  // shows (run 0038). `replaceChildren` with nothing is what empties it, and
  // `:empty` then takes it out of the layout.
  sendFaultsEl.replaceChildren(
    ...button.faults.map((f) => {
      const li = document.createElement("li");
      li.textContent = f;
      return li;
    })
  );
  saveGoBtn.disabled = appState.sendState === "sent" ? false : !button.awake;
}

/** The library manifest, or an empty one when it cannot be read. The dialog
 *  must still open when the library is unreachable; it just cannot propose a
 *  number derived from it, and says so by proposing 1. */
export async function readManifestEntries(): Promise<UnitManifestEntry[]> {
  try {
    const res = await fetch(UNITS_MANIFEST_URL, { cache: "no-store" });
    if (!res.ok) return [];
    return parseUnitLibraryIndex(await res.text()).units;
  } catch {
    return [];
  }
}

/** The session's own published flats, as `{id, name}` for `nextFreeNumber` —
 *  `label` stands in for `name` since a flat has no separate display name.
 *  Empty when no session is set or the poll fails; the dialog must still open
 *  either way (run 0024, mirrors `readManifestEntries`). */
async function readSessionFlatNames(): Promise<{ id: string; name: string }[]> {
  if (!appState.session.code) return [];
  try {
    const res = await fetch(`/api/session/${encodeURIComponent(appState.session.code)}`, { cache: "no-store" });
    if (!res.ok) return [];
    const state = (await res.json()) as { flats?: { id: string; label: string }[] };
    return (state.flats ?? []).map((f) => ({ id: f.id, name: f.label }));
  } catch {
    return [];
  }
}

/** Whether the number just proposed came from the library alone or from the
 *  library and the session together — read by `syncSaveDialog` to add one
 *  clause to the names line, so a resident in a room knows the room's other
 *  flats were counted too (run 0024). */
let numberCountsSession = false;

/**
 * Refresh the send panel's proposed number and session-derived state: the
 * NEXT FREE NUMBER, the lowest positive integer neither the library manifest
 * nor (with a group set) the group's own flats hold (src/library/naming.ts).
 * Named for what it did before run 0026 — open the dialog — since its call
 * sites (startup, opening "More", arriving on step 02) are the same "this is
 * now stale, freshen it" moments a dialog-open used to be.
 */
export async function openSaveDialog(): Promise<void> {
  syncSessionUI();
  syncSaveDialog();
  // Once a flat has gone to the group it IS that number, so proposing again
  // would rename it under the resident and a copy saved from More would carry
  // a different name from the flat their neighbours are looking at (found
  // live: sent as Unit 31, saved as flat-32.json). The number only moves while
  // nothing has been sent (run 0036).
  if (appState.sendState !== "never") return;
  const entries = await readManifestEntries();
  const sessionFlats = await readSessionFlatNames();
  numberCountsSession = appState.session.code.length > 0;
  appState.designNumber = nextFreeNumber(entries, sessionFlats);
  syncSaveDialog();
}
