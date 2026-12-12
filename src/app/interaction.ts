import { GhostPreview } from "../scene/ghostPreview";
import { GroupGhostPreview } from "../scene/groupGhostPreview";
import { Picker } from "../interaction/picker";
import { DragDropController } from "../interaction/dragDrop";
import { SelectionController, type MarkerSelectionAdapter } from "../interaction/selection";
import { EntranceController } from "../interaction/entranceController";
import { DoorController } from "../interaction/doorController";
import { renderDragChrome } from "../ui/dragChrome";
import { showToast } from "../ui/toast";
import * as W from "../core/words";
import { canvas } from "./dom";
import { camera, commitHistory, controls, f0, flat, flatView, groundPlane, sizeGroundPlane } from "./scene";
import { renderSidebar } from "./sidebar";
import { doubleHeightController, updateSelectionReadout } from "./selectionReadout";
import { applyPlanVisibility, planMode, prePlanVisibility } from "./views";
import { clearValidation } from "./validation";

// ---- Interaction ----
export let ghost: GhostPreview;
let groupGhost: GroupGhostPreview;
export let picker: Picker;
export let dragDrop: DragDropController;
export let selection: SelectionController;
export let entranceController: EntranceController;
export let doorController: DoorController;

// Entrance selection/deletion adapter (entrances live on floor 0 only, and are
// only interactive while floor 0 is the active floor).
const entranceAdapter: MarkerSelectionAdapter = {
  pick(x, y) {
    if (flatView.activeIndexValue !== 0) return null;
    const hit = picker.groupAt(x, y, flatView.views[0].entranceMarkers);
    return (hit?.userData.entranceId as string | undefined) ?? null;
  },
  setSelected(id) {
    flatView.views[0].setEntranceSelected(id);
  },
  remove(id) {
    flat.floors[0].removeEntrance(id);
    flat.refreshWalls(); // the freed edge may regain a window
    clearValidation(); // drop stale entryIds / entrance highlight
  },
};

// Door selection/deletion adapter (doors live on any floor; interactive on the
// ACTIVE floor). Removing a door closes its opening in both adjacent shells.
const doorAdapter: MarkerSelectionAdapter = {
  pick(x, y) {
    const hit = picker.groupAt(x, y, flatView.activeView.doorMarkers);
    return (hit?.userData.doorId as string | undefined) ?? null;
  },
  setSelected(id) {
    flatView.activeView.setDoorSelected(id);
  },
  remove(id) {
    flatView.active.removeDoor(id);
    flat.refreshWalls(); // re-close the opening in both wall segments
    clearValidation(); // door removal changes reachability
  },
  cycleSwing(id) {
    flatView.active.cycleDoorSwing(id); // rebuilds the marker + plan arc; swing is not reachability, so no wall/validation refresh
    flatView.activeView.setDoorSelected(id); // rebuild cleared the highlight — reapply it
  },
};

/** Create the ghost, the picker and the pointer controllers, and bind floor 0
 *  to them. */
export function initInteraction(): void {
  const v0 = flatView.viewOf(f0);
  ghost = new GhostPreview(v0.group, f0.grid, f0.store);
  groupGhost = new GroupGhostPreview(v0.group, f0.grid);
  picker = new Picker(canvas, camera, f0.grid, groundPlane);

  dragDrop = new DragDropController(canvas, picker, ghost, f0.store, v0.rooms, controls, commitHistory);
  selection = new SelectionController(
    canvas,
    picker,
    ghost,
    groupGhost,
    f0.store,
    v0.rooms,
    controls,
    dragDrop,
    commitHistory,
    entranceAdapter,
    () => updateSelectionReadout(),
    (msg) => showToast("info", msg),
    doorAdapter,
    // A placement tool (entrance/door) owns the canvas while armed — selection
    // stays out entirely (both controllers are declared below; this closure only
    // runs during pointer events, long after they're initialised).
    () => entranceController.isActive || doorController.isActive || doubleHeightController.isActive
  );

  flatView.attach({ picker, ghost, groupGhost, dragDrop, selection, groundPlane, sizeGroundPlane });

  // The drag gesture reports itself; main decides what that looks like. The
  // controller owns no DOM and no scene state beyond its ghost, so the cursor
  // chip, the validity label and the grid emphasis are all wired here.
  dragDrop.onGesture = (state) => {
    renderDragChrome(state);
    // Only the ACTIVE floor's grid gains emphasis: it is the one being placed on,
    // and lighting the others would say a drop could land there.
    flatView.views.forEach((v, i) =>
      v.gridView.setEmphasis(state !== null && i === flatView.activeIndexValue)
    );
  };

  // A stair placed on the top floor auto-creates a floor above it — refresh the
  // sidebar floor tabs when that happens. The floor stack shape changing while
  // in plan mode would leave its by-index hidden-floor bookkeeping stale, so
  // leave plan mode first (safe/simple over trying to remap indices).
  flat.onStructureChange = () => {
    // A floor was APPENDED (a stair, or a double-height room, needed somewhere to
    // go). This used to drop plan mode, which was jarring: placing a stair while
    // reading a plan threw you back into the axo view for no reason the resident
    // could see. Plan mode's only per-index bookkeeping is `prePlanVisibility`,
    // and appending a floor just leaves it one short, which `applyPlanVisibility`
    // already tolerates (`?? true`). So extend it and stay put.
    if (planMode) {
      while (prePlanVisibility.length < flat.floors.length) prePlanVisibility.push(true);
      applyPlanVisibility();
    }
    renderSidebar();
  };

  // Entrance placement (ground floor only). Binds a door marker to an exterior
  // edge of a floor-0 room/cluster; placing one drops any stale validation report.
  entranceController = new EntranceController(
    canvas,
    picker,
    controls,
    () => flat.floors[0],
    () => flatView.views[0].group,
    () => {
      // A new entrance may sit on a windowed edge — regenerate windows so the
      // door wins that edge. Entrance placement doesn't go through store.onChange.
      flat.refreshWalls();
      clearValidation();
      commitHistory(); // entrance placement is an undoable action
    }
  );

  // Interior-door placement (any floor). Binds a 2-edge door to a shared interior
  // boundary of the ACTIVE floor; placing one cuts the opening in both adjacent
  // shells and changes reachability, so it refreshes walls + drops validation.
  doorController = new DoorController(
    canvas,
    picker,
    controls,
    () => flatView.active,
    () => flatView.activeView.group,
    () => flat.doorTargets(flatView.active),
    () => {
      flat.refreshWalls(); // cut the opening in both adjacent wall segments
      flat.assignDefaultSwings(); // give the new door its default leaf swing
      if (planMode) flatView.setDoorArcsVisible(true); // show its arc if we're in plan view
      clearValidation();
      commitHistory(); // door placement is an undoable action (swing included)
    },
    // A room↔balcony boundary is already a french window — the glass IS the
    // door — so a second one there is meaningless. Existing doors are untouched
    // (isDoorValid is deliberately unchanged); only NEW authoring is blocked.
    (door) =>
      flat.isSemiExteriorDoor(flatView.active, door)
        ? { ok: false, hint: W.ALREADY_A_FRENCH_WINDOW }
        : { ok: true },
    (msg) => showToast("info", msg)
  );
}

// Exactly one placement mode may be armed at a time. Every entry point (palette
// grab, +Entrance, +Door) disarms all the others first, so a single pointer
// release can never drive two placement handlers at once (each of dragDrop /
// entrance / door / duplicate listens on its own active flag). Each cancel is a
// safe no-op when that mode isn't active.
export function cancelPlacementModes(): void {
  dragDrop.cancelPlacement();
  entranceController.cancel();
  doorController.cancel();
  selection.cancelDuplicate();
  doubleHeightController.cancel();
}
