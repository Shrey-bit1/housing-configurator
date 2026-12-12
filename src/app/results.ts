import { showToast } from "../ui/toast";
import { serializeProject, parseProject, ProjectParseError, APP_PROJECT_VERSION } from "../core/projectIO";
import { buildUnitExport, type DwellingUnitFile } from "../core/unitExport";
import { slugifyUnitName } from "../library/ids";
import { unitNameFor, libraryNameFor, libraryIdFor, findLibraryEntry } from "../library/naming";
import { outputLabel, type OutputKind, type OutputResult } from "../core/savePlan";
import { afterEdit, type SendState } from "../core/flatState";
import { projectFileText, unitFileText, projectFileName, unitFileName } from "../core/saveFiles";
import * as W from "../core/words";
import { whoLine, publishUnit, publishPreview, type FetchLike } from "../session/session";
import { commitHistory, flat } from "./scene";
import { selection } from "./interaction";
import { renderSidebar } from "./sidebar";
import { syncNorthUI } from "./compass";
import { captureFlatPreview } from "./preview";
import { clearValidation } from "./validation";
import { downloadAs, saveColorInput, saveGoBtn, saveResultsEl } from "./save";
import { groupUrl, hideLanding, saveLibraryBtn, saveProjectCopyBtn, saveUnitFileBtn, showLanding } from "./landing";
import { readManifestEntries, saveDesignNumber, session, syncSaveDialog } from "./session";
import { forgetOpenLibraryUnit, unitBrowser } from "./library";

// ---- How far this flat has got towards the group ---------------------------
// In this visit (run 0034, a third state in run 0035). It is what turns step
// 02's one red button from the send button into the way to the group, and what
// puts the line under it saying the group is looking at an older flat. ONE
// value: the rules that read it are `sendButtonLabel` and `staleNotice` in
// src/core/flatState.ts, and `afterEdit` is the only thing that moves it on an
// edit. This file is its one owner: `runSend` sets "sent", and other files call
// `sendStateAfterEdit` or `resetSendState`.
export let sendState: SendState = "never";

/** An edit to the flat moves the send state on (`afterEdit`). */
export function sendStateAfterEdit(): void {
  sendState = afterEdit(sendState);
}

/** Nothing of this flat has been sent ("Start again"). */
export function resetSendState(): void {
  sendState = "never";
}

/** Once the colour is touched by hand it stops following the name hash, for
 *  the rest of the session. Set by the colour field's listener in
 *  `initResults`, read by `syncSaveDialog`. */
export let saveColorTouched = false;

// ---- Result lines -----------------------------------------------------------
// One per selected output, in the dialog rather than as toasts, because a unit
// that failed its gate must not read as a project save that failed. The dialog
// stays open on Save so these can be read.

const saveResults = new Map<OutputKind, OutputResult>();

function renderSaveResults(): void {
  saveResultsEl.replaceChildren(
    ...[...saveResults.values()].map((r) => {
      const line = document.createElement("p");
      line.className = `sr-line sr-${r.status}`;
      const label = document.createElement("span");
      label.className = "sr-label";
      label.textContent = outputLabel(r.kind);
      const detail = document.createElement("span");
      detail.className = "sr-detail";
      detail.textContent = r.detail;
      line.append(label, detail);
      return line;
    })
  );
}

function setSaveResult(kind: OutputKind, status: OutputResult["status"], detail: string): void {
  saveResults.set(kind, { kind, status, detail });
  renderSaveResults();
}

/**
 * Send the flat to the group, and do nothing else (run 0036).
 *
 * Pressing the red button used to run `runSave`, which downloaded a project
 * file, downloaded a unit file, wrote a library entry and published, in that
 * order, whichever of the four were ticked. All four were ticked by default,
 * so one press put two files in a resident's Downloads folder they had not
 * asked for. Sending is now sending: the only thing that leaves this machine
 * is the flat, and it goes to the group.
 *
 * The unit's own bytes are the same bytes the unit file would carry, built
 * from the same `buildUnitExport`, so what the group holds and what a resident
 * can save under More cannot differ.
 *
 * A resident's own earlier flat in the group is replaced without asking. The
 * store decides that, by `sameResident` (docs/store.md): a republish under the
 * same name is not a conflict and needs no `?replace=1`. Taking over somebody
 * ELSE's flat is no longer something a resident can do from this screen; the
 * store still refuses it with a 409, which is reported as it comes.
 */
async function runSend(): Promise<void> {
  const n = saveDesignNumber();
  const unitName = unitNameFor(n);
  saveResults.clear();
  setSaveResult("publish", "pending", "sending…");
  saveGoBtn.disabled = true;

  const built = buildUnitExport(flat, unitName, saveColorInput.value);
  if (!built.ok) {
    setSaveResult("publish", "failed", `not sent — ${built.reason}`);
    syncSaveDialog();
    return;
  }

  const id = slugifyUnitName(unitName);
  const text = unitFileText(built.file);
  const doFetch: FetchLike = (url, init) => fetch(url, init);
  const r = await publishUnit(doFetch, "", session, id, unitName, text, false);
  if (r.ok) {
    // Words, run 0026: "Sent to <code> as <label>", the brief's exact phrasing.
    // The version shows only when it moved, since "version 1" says nothing a
    // first send does not already imply.
    let line = W.sentTo(session.code, r.label);
    if (r.version > 1) line += `, version ${r.version}`;
    // The axonometric follows to the SAME id. A failed preview is noted on the
    // same line and never undoes the flat itself.
    const preview = captureFlatPreview();
    if (preview.dataUrl.startsWith("data:image/jpeg") && preview.bytes >= 1000) {
      const jpeg = await fetch(preview.dataUrl).then((res) => res.blob());
      const pr = await publishPreview(doFetch, "", session.code, r.id, jpeg);
      if (!pr.ok) line += ` (preview not sent — ${pr.reason})`;
    } else {
      line += ` (preview not sent — read back ${preview.bytes} bytes)`;
    }
    line += " · open Units to see your group.";
    setSaveResult("publish", "written", line);
    sendState = "sent"; // the button now reads "Go to your group"
    void unitBrowser.refresh(); // an open panel shows the neighbours' list with this flat in it
  } else {
    const detail =
      r.ownerResident !== undefined
        ? `not sent — ${r.ownerResident} already has ${unitName} in ${session.code}`
        : `not sent — ${r.status ? `${r.status} ` : ""}${r.reason}`;
    setSaveResult("publish", "failed", detail);
  }
  syncSaveDialog();
}

// `runSave` was here until run 0036. It wrote whichever of four outputs were
// ticked: a project download, a unit download, a library entry and a publish,
// with all four ticked by default. One press therefore put two files in a
// resident's Downloads folder they had not asked for. Sending is now sending
// (`runSend` above), and the writing that a resident may still want lives
// under More as three separate, named choices.

/**
 * The library entry: the unit file plus a canvas JPEG preview plus a manifest
 * row, written by the dev sink (vite.config.ts). A production build has no
 * sink, so the pair downloads instead.
 *
 * REPLACE OR NEW: when the manifest already holds this name, ask. Answering
 * yes overwrites that entry in place, keeping its id; answering no falls back
 * to the suffixed-id behaviour and makes a second entry. Silently making the
 * second one was the behaviour before run 0019 and is what an author re-saving
 * a design almost never wants.
 */
async function saveLibraryEntry(
  name: string,
  id: string,
  color: string,
  unitFile: DwellingUnitFile
): Promise<void> {
  // The SAME axonometric a session publish sends (run 0024): every library
  // entry and every published flat's picture come from captureFlatPreview,
  // never from whatever angle the author happened to be viewing. It already
  // reads back and BYTE-CHECKS in the same turn — a hidden canvas "succeeds"
  // with an empty image, and an empty preview in the library is worse than a
  // refused save.
  const { dataUrl: preview, bytes: previewBytes } = captureFlatPreview();
  if (!preview.startsWith("data:image/jpeg") || previewBytes < 1000) {
    setSaveResult(
      "library",
      "failed",
      `not written — the preview read back ${previewBytes} bytes; make the 3D view visible and save again`
    );
    return;
  }

  if (!import.meta.env.DEV) {
    // No sink in a production build. Download the pair the sink would have
    // written, named by the name's slug alone — collision suffixes need the
    // manifest, and only the dev server owns that.
    downloadAs(
      URL.createObjectURL(new Blob([unitFileText(unitFile)], { type: "application/json" })),
      `${id}.json`,
      true
    );
    downloadAs(preview, `${id}.jpg`, false);
    setSaveResult(
      "library",
      "failed",
      `no dev server in this build, so nothing was written to the library — downloaded ${id}.json and ${id}.jpg instead; move them into units/ beside index.json and add a manifest row`
    );
    return;
  }

  const existing = findLibraryEntry(await readManifestEntries(), name, id);
  let replace = false;
  if (existing) {
    replace = window.confirm(
      W.libraryReplaceConfirm(existing.name, existing.id, existing.savedAt.slice(0, 10))
    );
  }

  try {
    const res = await fetch("/__library/save", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, id, color, unit: unitFile, preview, replace }),
    });
    const r = (await res.json()) as {
      ok: boolean;
      entry?: { id: string; areaM2: number };
      replaced?: boolean;
      error?: string;
    };
    if (r.ok && r.entry) {
      setSaveResult(
        "library",
        "written",
        `${r.replaced ? "replaced" : "added"} ${r.entry.id} in units/ — ${r.entry.areaM2} m², preview ${Math.round(previewBytes / 1024)} kB`
      );
      void unitBrowser.refresh(); // an open panel shows the new card at once
    } else {
      setSaveResult("library", "failed", `not written — ${r.error ?? "unknown error"}`);
    }
  } catch (err) {
    setSaveResult("library", "failed", `not written — ${(err as Error).message}`);
  }
}

/** Nothing authored yet: one floor, nothing placed, no doors, no entrances. Used
 *  to decide whether an import has anything to destroy. */
export function isEmptyProject(): boolean {
  return (
    flat.floors.length <= 1 &&
    flat.floors.every(
      (f) => f.store.instances.size === 0 && f.doors.length === 0 && f.entrances.length === 0
    )
  );
}

/** Validate, confirm, then load — keeping the app's state intact on any failure.
 *  Returns true when a project was actually loaded (the unit browser closes
 *  itself only then; a declined confirm leaves it open). */
export function importProjectText(text: string): boolean {
  // Every project replacement comes through here, so any import other than a
  // library open drops the record of which library entry is on screen.
  forgetOpenLibraryUnit();
  let parsed;
  try {
    parsed = parseProject(text);
  } catch (err) {
    const msg =
      err instanceof ProjectParseError
        ? err.message
        : W.COULD_NOT_READ_FILE;
    showToast("error", W.couldNotOpen(msg));
    return false;
  }

  // Newer-than-app files: warn prominently and fold the replace confirm in, so
  // the user makes one informed decision.
  //
  // The confirm exists to protect work in progress, so it is skipped when there
  // is none: importing into a freshly opened app has nothing to replace. That
  // also makes this whole path usable without a human present, which is what the
  // ?project= loader depends on rather than routing around.
  const replacing = !isEmptyProject();
  if (replacing || parsed.status === "newer") {
    let confirmMsg = replacing
      ? W.REPLACE_LAYOUT_CONFIRM
      : W.LOAD_PROJECT_CONFIRM;
    if (parsed.status === "newer")
      confirmMsg =
        W.newerFileConfirm(parsed.fileVersion) +
        `than you're running (v${APP_PROJECT_VERSION}). Some elements may not load correctly.` +
        (replacing ? " This will also replace your current layout." : "") +
        " Continue?";
    if (!window.confirm(confirmMsg)) return false;
  }

  let skippedRooms = 0;
  try {
    clearValidation();
    selection.deselect();
    skippedRooms = flat.loadProject(parsed.data).skipped;
    renderSidebar();
    syncNorthUI(); // a loaded file carries its own north — reflect it on the dial
    commitHistory(); // importing a project is an undoable action
  } catch (err) {
    console.error(err);
    showToast("error", W.couldNotOpen(W.FILE_MAY_BE_DAMAGED));
    return false;
  }
  // Tolerant drop, never silent — cause-neutral (collision under current
  // preset footprints, out-of-bounds, whatever made the normal path refuse).
  if (skippedRooms > 0)
    showToast("warn", W.roomsNotPlaced(skippedRooms));

  if (parsed.status === "older")
    showToast(
      "info",
      W.olderFileOpened(parsed.fileVersion)
    );
  else if (parsed.status === "newer")
    showToast(
      "warn",
      W.newerFileOpened(parsed.fileVersion, APP_PROJECT_VERSION)
    );
  else showToast("info", W.PROJECT_OPENED);
  return true;
}

/** Resolves once the file has been read and the import has finished (true
 *  when a project loaded). Callers in the app ignore it; the dev hook's ready
 *  flag waits on it (`src/app/devLoader.ts`). */
export function readAndImport(file: File): Promise<boolean> {
  return new Promise((done) => {
    const reader = new FileReader();
    reader.onload = () => {
      // A file opened FROM the landing dismisses it, and only once something
      // actually loaded: a file that fails to parse, or a replace-confirm the
      // resident declines, leaves them on the landing with their doors rather
      // than dropping them into an editor they did not ask for (run 0027).
      const loaded = importProjectText(String(reader.result ?? ""));
      if (loaded) hideLanding();
      done(loaded);
    };
    reader.onerror = () => {
      showToast("error", W.COULD_NOT_READ_FILE);
      done(false);
    };
    reader.readAsText(file);
  });
}

// Hidden native file picker, driven by the sidebar's Import button.
export let fileInput: HTMLInputElement;

/** Wire the send button and the three More buttons, and add the hidden file
 *  picker. */
export function initResults(): void {
  saveColorInput.addEventListener("input", () => {
    saveColorTouched = true;
    syncSaveDialog();
  });

  // The three things under More, each its own press (run 0036). None of them is
  // needed to send, and none of them happens unless it is pressed.
  saveProjectCopyBtn.addEventListener("click", () => {
    const n = saveDesignNumber();
    const text = projectFileText(
      serializeProject(flat.floors, flat.northAngle, flat.orientationPreference)
    );
    const name = projectFileName(n);
    downloadAs(URL.createObjectURL(new Blob([text], { type: "application/json" })), name, true);
    setSaveResult("project", "written", `${name} saved — ${flat.floors.length} floor(s), ${text.length} bytes`);
  });

  saveUnitFileBtn.addEventListener("click", () => {
    const n = saveDesignNumber();
    const built = buildUnitExport(flat, unitNameFor(n), saveColorInput.value);
    if (!built.ok) {
      setSaveResult("unit", "failed", `not saved — ${built.reason}`);
      return;
    }
    const text = unitFileText(built.file);
    const name = unitFileName(n);
    downloadAs(URL.createObjectURL(new Blob([text], { type: "application/json" })), name, true);
    setSaveResult("unit", "written", `${name} saved — ${built.file.storeys.length} storey(s), ${text.length} bytes`);
  });

  saveLibraryBtn.addEventListener("click", () => {
    const n = saveDesignNumber();
    const color = saveColorInput.value;
    // The library's own copy carries the library's name, so the row and the file
    // it points at read the same (run 0043; `src/library/libraryNames.test.ts`
    // checks that pair). The unit file a person DOWNLOADS is built beside this
    // one with `unitNameFor` and is unchanged.
    const built = buildUnitExport(flat, libraryNameFor(n), color);
    if (!built.ok) {
      setSaveResult("library", "failed", `not written — ${built.reason}`);
      return;
    }
    void saveLibraryEntry(libraryNameFor(n), libraryIdFor(n), color, built.file);
  });
  saveGoBtn.addEventListener("click", () => {
    if (sendState === "sent") {
      window.open(groupUrl(), "_blank", "noopener");
      return;
    }
    // There is no group yet, so there is nowhere to send. The landing's join is
    // where that is answered, and it is where the button goes (run 0036).
    if (!whoLine(session).ready) {
      showLanding();
      document.getElementById("landing-join")!.click();
      return;
    }
    void runSend();
  });

  fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".json,application/json";
  fileInput.style.display = "none";
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    if (file) readAndImport(file);
    fileInput.value = ""; // allow re-importing the same file
  });
  document.body.appendChild(fileInput);
}
