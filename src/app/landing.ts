import * as THREE from "three";
import { FloorManager } from "../core/floorManager";
import { serializeProject } from "../core/projectIO";
import { forgetThisBrowser, remembersAnything, START_AGAIN, FORGET_CONFIRM } from "../core/draft";
import * as W from "../core/words";
import { readSession, writeSession, normalizeCode, whyPublishDisabled, landingRecall, inventCode, startGroup, noSuchGroupText, checkGroup, storeAbsentText } from "../session/session";
import { DEFAULT_COLS, DEFAULT_ROWS } from "./dom";
import { setStep } from "./steps";
import { draftStore, openSaveDialog, saveCodeInput, saveResidentInput, sessionStorageArea, syncSaveDialog, syncSessionUI } from "./session";
import { fileInput, isEmptyProject } from "./results";
import { restoreState } from "./undo";
import { appState } from "./state";

// ---- The landing (run 0027) -------------------------------------------------
// It covers the editor rather than replacing it, so the scene behind it is
// already warm by the time a resident picks a door.

/** Where the building app lives. ONE constant: the landing's "Go to your
 *  group" is the only handoff between the two apps that a resident drives,
 *  and it carries the group CODE rather than any flat data, because the
 *  store (docs/store.md) is the shared thing both apps read. Sending the
 *  key and letting the far side fetch is the database-mediated exchange
 *  the `interoperability` skill's own decision matrix points at for two
 *  tools that already share a store. */
const BUILDING_APP_URL = "http://localhost:5182/";

/** The building app on THIS resident's group, or its front door when there
 *  is no group yet. One place, read by the landing's "Go to your group" and
 *  by step 02's button after a send (run 0034). */
export function groupUrl(): string {
  return appState.session.code
    ? `${BUILDING_APP_URL}?session=${encodeURIComponent(appState.session.code)}`
    : BUILDING_APP_URL;
}

let landingEl: HTMLElement;
let landingDoors: HTMLElement;

/** Show the doors again without replaying run 0034's arrival. Coming back
 *  from the join form or the new-group form re-shows the same element, and a
 *  `display` change restarts a CSS animation, so a resident pressing "back"
 *  would sit through the stagger a second time. `.no-arrive` in style.css
 *  turns it off; the first show, in `showLanding`, never carries it. */
function showLandingDoors(): void {
  landingDoors.classList.add("no-arrive");
  landingDoors.hidden = false;
}
let landingJoinForm: HTMLFormElement;
let landingStartLabel: HTMLElement;
let landingCode: HTMLInputElement;
let landingName: HTMLInputElement;
let landingWhy: HTMLElement;
let landingRecallLine: HTMLElement;
let landingNewForm: HTMLFormElement;
let landingNewCode: HTMLElement;
let landingNewName: HTMLInputElement;
let landingNewWhy: HTMLElement;
let landingGroupLink: HTMLAnchorElement;
let landingStartAgain: HTMLElement;
let landingForgetBtn: HTMLButtonElement;

export function showLanding(): void {
  landingEl.hidden = false;
  landingDoors.hidden = false;
  landingJoinForm.hidden = true;
  landingNewForm.hidden = true;
  // Nothing is destroyed on the way here, so the primary door says what it
  // will really do: open an empty grid the first time, and hand back an
  // afternoon's work every time after that.
  landingStartLabel.textContent = isEmptyProject() ? W.START_A_FLAT : W.BACK_TO_YOUR_FLAT;
  // The written way out, only when there is something to start again FROM
  // (run 0040). A true first visit has nothing to forget and says nothing.
  landingStartAgain.hidden = !remembersAnything(draftStore);
  // One rule, one place (src/session/session.ts): a first visit shows two empty
  // fields and says nothing, and a return visit says plainly that it is picking
  // up rather than guessing at the person in front of it.
  const recall = landingRecall(appState.session);
  landingCode.value = recall.code;
  landingName.value = recall.name;
  landingRecallLine.textContent = recall.line;
  landingRecallLine.hidden = recall.line.length === 0;
  landingWhy.textContent = "";
  landingGroupLink.href = groupUrl();
}

export function hideLanding(): void {
  landingEl.hidden = true;
}

/**
 * Forget this browser and start over (run 0040).
 *
 * `forgetThisBrowser` in src/core/draft.ts is the ONE place that decides what
 * is cleared, so the button, the `?fresh` address and the tests can never
 * disagree about it. Everything here is what the SCREEN then does: an empty
 * grid through the same rebuild an import and an undo use, and a landing that
 * reads as a first visit because the two keys it reads are gone.
 *
 * Nothing is sent anywhere. A flat already published stays in its group, which
 * is what the question says and what the brief settled: taking it out is done
 * from the group screen.
 */
function forgetAndStartAgain(): void {
  forgetThisBrowser(draftStore);
  appState.session = readSession(sessionStorageArea, "");
  saveResidentInput.value = appState.session.resident;
  saveCodeInput.value = appState.session.code;
  appState.sendState = "never";
  // One floor, nothing on it, through `restoreState` rather than a second
  // rebuild path of its own.
  restoreState(
    JSON.stringify(serializeProject(new FloorManager(new THREE.Scene(), DEFAULT_COLS, DEFAULT_ROWS).floors))
  );
  syncSessionUI();
  void openSaveDialog();
  setStep("draw");
  showLanding();
}

// The journey strip is markup in the shared fragment now (run 0037), with the
// six dots' tones decided by `data-app` in CSS rather than by a render pass
// here. `renderJourney` is gone with it. `src/core/journey.ts` is still the
// record of what the six steps ARE, and `landingShared.test.ts` checks the
// fragment's dots against it, so the two cannot drift apart either.

// The four "What to write" checkboxes went in run 0036, with the design number
// and the Replace tick. All four were ticked by default, so one press wrote
// four things and two of them landed in a resident's Downloads folder
// uninvited. Three are now separate, named presses under More; the fourth is
// the button itself.

/** The three things a resident may still ask to have written, under More. The
 *  last two exist in the dev build only: a library entry is written by a Vite
 *  endpoint that no deployed build has. */
export let saveProjectCopyBtn: HTMLButtonElement;
export let saveLibraryBtn: HTMLButtonElement;
export let saveUnitFileBtn: HTMLButtonElement;

/** Look up the landing's elements and wire its doors and forms; first values
 *  for the save column's colour and its three More buttons. */
export function initLanding(): void {
  landingEl = document.getElementById("landing") as HTMLElement;
  landingDoors = document.getElementById("landing-doors") as HTMLElement;
  landingJoinForm = document.getElementById("landing-join-form") as HTMLFormElement;
  landingStartLabel = document.getElementById("landing-start-label") as HTMLElement;
  landingCode = document.getElementById("landing-code") as HTMLInputElement;
  landingName = document.getElementById("landing-name") as HTMLInputElement;
  landingWhy = document.getElementById("landing-join-why") as HTMLElement;
  landingRecallLine = document.getElementById("landing-join-recall") as HTMLElement;
  landingNewForm = document.getElementById("landing-new-form") as HTMLFormElement;
  landingNewCode = document.getElementById("landing-new-code") as HTMLElement;
  landingNewName = document.getElementById("landing-new-name") as HTMLInputElement;
  landingNewWhy = document.getElementById("landing-new-why") as HTMLElement;
  landingGroupLink = document.getElementById("landing-group") as HTMLAnchorElement;
  landingStartAgain = document.getElementById("landing-start-again") as HTMLElement;
  landingForgetBtn = document.getElementById("landing-forget") as HTMLButtonElement;
  landingForgetBtn.textContent = START_AGAIN;

  landingForgetBtn.addEventListener("click", () => {
    // One plain question, the app's usual confirm. A no wins nothing.
    if (!window.confirm(FORGET_CONFIRM)) return;
    forgetAndStartAgain();
  });

  document.getElementById("landing-start")!.addEventListener("click", () => {
    hideLanding();
    setStep("draw");
  });
  document.getElementById("landing-open")!.addEventListener("click", () => {
    // The same picker the bar's Open menu uses. The landing hides only once a
    // file actually loads, which `readAndImport` reports through `importProjectText`.
    fileInput.click();
  });
  // Start a group: invent a code, start it in the store, show it back. A code
  // the store refuses is one somebody else already took, so it tries again with
  // another rather than telling the resident about a collision they did not cause.
  document.getElementById("landing-new")!.addEventListener("click", async () => {
    landingDoors.hidden = true;
    landingNewForm.hidden = false;
    landingNewWhy.textContent = "";
    landingNewCode.textContent = "…";
    landingNewName.value = appState.session.resident;

    const tried = new Set<string>();
    let code: string | null = null;
    for (let i = 0; i < 5 && code === null; i++) {
      const candidate = inventCode((c) => tried.has(c));
      if (candidate === null) break;
      tried.add(candidate);
      if (await startGroup(candidate)) code = candidate;
    }
    if (code === null) {
      landingNewCode.textContent = "—";
      landingNewWhy.textContent = W.COULD_NOT_START_GROUP;
      return;
    }
    landingNewCode.textContent = code;
    landingNewName.focus();
  });
  document.getElementById("landing-new-back")!.addEventListener("click", () => {
    landingNewForm.hidden = true;
    showLandingDoors();
  });
  landingNewForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const next = { resident: landingNewName.value, code: normalizeCode(landingNewCode.textContent ?? "") };
    const why = whyPublishDisabled(next);
    if (why !== null) {
      landingNewWhy.textContent = why;
      return;
    }
    appState.session = next;
    writeSession(sessionStorageArea, appState.session);
    saveResidentInput.value = appState.session.resident;
    saveCodeInput.value = appState.session.code;
    syncSessionUI();
    syncSaveDialog();
    hideLanding();
    setStep("draw");
  });
  document.getElementById("landing-join")!.addEventListener("click", () => {
    landingDoors.hidden = true;
    landingJoinForm.hidden = false;
    landingCode.focus();
  });
  document.getElementById("landing-join-back")!.addEventListener("click", () => {
    landingJoinForm.hidden = true;
    showLandingDoors();
  });
  landingJoinForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    // The SAME two values the send panel's own fields hold, written through
    // the same `writeSession`, so joining here and typing there leave state
    // that cannot be told apart. `whyPublishDisabled` is reused as the one
    // definition of "these two are usable".
    const next = { resident: landingName.value, code: normalizeCode(landingCode.value) };
    const why = whyPublishDisabled(next);
    if (why !== null) {
      landingWhy.textContent = why;
      return;
    }
    // Joining means joining (run 0032). Before this a code nobody had started was
    // conjured on the spot, so one typo started an empty group of one while the
    // resident believed they had joined the twenty.
    landingWhy.textContent = "";
    const checked = await checkGroup(next.code);
    if ("failure" in checked) {
      landingWhy.textContent =
        checked.failure === "absent"
          ? storeAbsentText()
          : W.couldNotAnswer(next.code);
      return;
    }
    if (!checked.started) {
      landingWhy.textContent = noSuchGroupText(next.code);
      return;
    }
    appState.session = next;
    writeSession(sessionStorageArea, appState.session);
    saveResidentInput.value = appState.session.resident;
    saveCodeInput.value = appState.session.code;
    syncSessionUI();
    syncSaveDialog();
    hideLanding();
    setStep("draw");
  });

  // Once the colour is touched by hand it stops following the name hash, for
  // the rest of the session.
  appState.saveColorTouched = false;

  saveProjectCopyBtn = document.getElementById("save-project-copy") as HTMLButtonElement;
  saveLibraryBtn = document.getElementById("save-library") as HTMLButtonElement;
  saveUnitFileBtn = document.getElementById("save-unit-file") as HTMLButtonElement;
  saveLibraryBtn.hidden = !import.meta.env.DEV;
  saveUnitFileBtn.hidden = !import.meta.env.DEV;
}
