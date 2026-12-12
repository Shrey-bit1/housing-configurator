import { buildPalette } from "../ui/palette";
import * as W from "../core/words";
import { sidebar } from "./dom";
import { commitHistory, flat, flatView, sizeGroundPlane } from "./scene";
import { cancelPlacementModes, doorController, dragDrop, entranceController, selection } from "./interaction";
import { doubleHeightController } from "./selectionReadout";
import { applyPlanVisibility, exitPlanMode, planMode, prePlanVisibility } from "./views";
import { clearValidation } from "./validation";

// ---- Sidebar (rebuilt whenever floor state changes) ----
export function renderSidebar(): void {
  buildPalette(
    sidebar,
    {
      onGrabModule(type) {
        cancelPlacementModes(); // disarm any entrance/door tool or duplicate ghost
        selection.deselect();
        dragDrop.startPlacement(type);
      },
      onApplyGridSize(cols, rows) {
        const f = flatView.active;
        selection.deselect();
        clearValidation();
        f.grid.resize(cols, rows);
        flatView.viewOf(f).gridView.rebuild();
        sizeGroundPlane(f.grid);
        const culled = f.store.reconcileAfterResize();
        if (culled.length > 0) {
          console.info(
            W.floorResized(cols, rows, culled.length)
          );
        }
        flat.syncStairsAndHoles(); // resize may change which cells have plate above
        renderSidebar();
        commitHistory(); // grid resize is an undoable action
      },
      onSwitchFloor(index) {
        clearValidation();
        flatView.setActive(index);
        // Plan mode hides everything above the active floor — recompute which
        // floors that means now that "active" has moved (no re-frame here:
        // switching floors shouldn't yank the camera the user has panned/zoomed).
        if (planMode) applyPlanVisibility();
        renderSidebar();
      },
      onAddFloor() {
        // Stays in plan mode: `onStructureChange` extends the bookkeeping.
        flat.addFloor();
        flatView.setActive(flat.floors.length - 1); // work on the new floor
        renderSidebar();
        commitHistory(); // adding a floor is an undoable action
      },
      onDeleteFloor() {
        if (flat.floors.length <= 1) return;
        const ok = window.confirm(W.DELETE_FLOOR_CONFIRM);
        if (!ok) return;
        if (planMode) exitPlanMode();
        flat.deleteFloor(flatView.activeIndexValue);
        flatView.setActive(flatView.activeIndexValue); // rebind input to the floor now active
        renderSidebar();
        commitHistory(); // deleting a floor is an undoable action
      },
      onToggleFloorVisibility(index) {
        const next = !flatView.isFloorVisible(index);
        flatView.setFloorVisible(index, next);
        // Keep the plan-mode snapshot in sync so exiting doesn't discard a
        // manual toggle made while it was active.
        if (planMode && index < prePlanVisibility.length) prePlanVisibility[index] = next;
        renderSidebar();
      },
      onPlaceEntrance() {
        // Entrances are ground-floor only — switch to floor 0 first if needed.
        if (flatView.activeIndexValue !== 0) {
          flatView.setActive(0);
          renderSidebar();
        }
        cancelPlacementModes(); // disarm palette drag / door tool / duplicate ghost
        selection.deselect();
        entranceController.start();
      },
      onPlaceDoor() {
        // Doors go on any floor — place on whatever floor is active.
        cancelPlacementModes(); // disarm palette drag / entrance tool / duplicate ghost
        selection.deselect();
        doorController.start();
      },
      onMarkDoubleHeight() {
        // Marks a room on the active floor; same arming shape as the two above.
        cancelPlacementModes();
        selection.deselect();
        doubleHeightController.start();
      },
      onSetOrientationPreference(pref) {
        // Design state, so it is undoable and it lands in the project file. No
        // geometry re-derives: the preference only changes how OR2 reads the
        // glazing that is already there, so the stale report is dropped and
        // nothing is rebuilt.
        flat.orientationPreference = pref;
        clearValidation();
        commitHistory();
      },
    },
    {
      floors: flat.floors.map((_, i) => ({
        label: `Floor ${i}`,
        visible: flatView.isFloorVisible(i),
      })),
      activeIndex: flatView.activeIndexValue,
      cols: flatView.active.grid.cols,
      rows: flatView.active.grid.rows,
      orientationPreference: flat.orientationPreference,
    }
  );
}
