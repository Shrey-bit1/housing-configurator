import { History } from "../core/history";
import { serializeProject, type ProjectFile } from "../core/projectIO";
import { saveDraft } from "../core/draft";
import { redoBtn, undoBtn } from "./dom";
import { floors } from "./scene";
import { doorController, dragDrop, entranceController, selection } from "./interaction";
import { renderSidebar } from "./sidebar";
import { doubleHeightController } from "./selectionReadout";
import { exitPlanMode, planMode } from "./views";
import { syncNorthUI } from "./compass";
import { clearValidation } from "./validation";
import { refreshFlatFigures } from "./figures";
import { draftStore } from "./session";
import { appState } from "./state";

// ---- Undo / redo (history) ----
// Restore reuses the project-import rebuild path (floors.loadProject) minus the
// confirm/parse — the SAME code path manual building and import use. It clears
// selection + any stale validation, keeps the active floor if it still exists
// (else clamps), and leaves camera / floor-visibility untouched. Plan mode is
// exited only if the floor STACK shape changed (its per-index bookkeeping would
// otherwise be stale — matching onStructureChange's behaviour).
export function restoreState(snapshot: string): void {
  const data = JSON.parse(snapshot) as ProjectFile;
  // View state is NOT part of a snapshot — capture it so the rebuild (which
  // makes fresh, all-visible floors) doesn't disturb it. Active floor + per-
  // floor visibility are preserved by index (clamped if the stack shrank).
  const prevActive = floors.activeIndexValue;
  const prevCount = floors.floors.length;
  const prevVisible = floors.floors.map((_, i) => floors.isFloorVisible(i));

  selection.deselect();
  clearValidation();
  floors.loadProject(data); // rebuilds floors + all derived state; sets active 0
  const newCount = floors.floors.length;

  // Plan mode's per-index bookkeeping goes stale if the stack shape changed;
  // exit it (matching onStructureChange). Otherwise restore visibility by index.
  if (planMode && newCount !== prevCount) {
    exitPlanMode();
  } else if (!planMode) {
    floors.floors.forEach((_, i) => floors.setFloorVisible(i, prevVisible[i] ?? true));
  }

  floors.setActive(Math.min(prevActive, newCount - 1));
  renderSidebar();
  syncNorthUI(); // north is in the snapshot — reflect the restored angle on the dial
  refreshFlatFigures(); // an undo/redo/import changes the flat as much as any edit does
  // An undo is a change to the flat like any other, and `History.commit` is
  // deliberately a no-op while restoring, so the draft is written here too.
  // The snapshot is already in hand, so this costs no serialization (run 0036).
  saveDraft(draftStore, snapshot);
}

function updateHistoryButtons(): void {
  undoBtn.disabled = !appState.history?.canUndo;
  redoBtn.disabled = !appState.history?.canRedo;
}

/** Create the undo history, and wire the undo and redo buttons and the
 *  keyboard (Escape, Ctrl+Z/Y). */
export function initUndo(): void {
  appState.history = new History(
    () => JSON.stringify(serializeProject(floors.floors, floors.northAngle, floors.orientationPreference)),
    restoreState,
    updateHistoryButtons,
    20
  );
  updateHistoryButtons();

  undoBtn.addEventListener("click", () => appState.history?.undo());
  redoBtn.addEventListener("click", () => appState.history?.redo());

  window.addEventListener("keydown", (e) => {
    // Don't hijack shortcuts while typing in the sidebar inputs.
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "Escape") {
      // The single Escape arbitrator: one predictable key, checked in exactly
      // this priority order — cancel an in-progress GESTURE first (palette
      // ghost placement, a Shift+D duplicate ghost, or entrance/door-placement
      // mode), then clear the SELECTION, then exit PLAN MODE.
      // dragDrop/selection/entrance+doorController no longer listen for Escape
      // themselves (see their class docs), so exactly one of these things
      // happens per keypress, never more than one.
      if (dragDrop.isDragging) {
        dragDrop.cancelPlacement();
        return;
      }
      if (selection.isDuplicating) {
        selection.cancelDuplicate();
        return;
      }
      if (entranceController.isActive) {
        entranceController.cancel();
        return;
      }
      if (doubleHeightController.isActive) {
        doubleHeightController.cancel();
        return;
      }
      if (doorController.isActive) {
        doorController.cancel();
        return;
      }
      if (selection.hasSelection) {
        selection.deselect();
        return;
      }
      if (planMode) exitPlanMode();
      return;
    }

    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === "z" && !e.shiftKey) {
      e.preventDefault();
      appState.history?.undo();
    } else if (k === "y" || (k === "z" && e.shiftKey)) {
      e.preventDefault();
      appState.history?.redo();
    }
  });
}
