import "./interaction";
import { buildPalette } from "../ui/palette";
import * as W from "../core/words";
import { sidebar } from "./dom";
import { commitHistory, floors, sizeGroundPlane } from "./scene";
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
        const f = floors.active;
        selection.deselect();
        clearValidation();
        f.grid.resize(cols, rows);
        f.gridView.rebuild();
        sizeGroundPlane(f.grid);
        const culled = f.store.reconcileAfterResize();
        if (culled.length > 0) {
          console.info(
            W.floorResized(cols, rows, culled.length)
          );
        }
        floors.syncStairsAndHoles(); // resize may change which cells have plate above
        renderSidebar();
        commitHistory(); // grid resize is an undoable action
      },
      onSwitchFloor(index) {
        clearValidation();
        floors.setActive(index);
        // Plan mode hides everything above the active floor — recompute which
        // floors that means now that "active" has moved (no re-frame here:
        // switching floors shouldn't yank the camera the user has panned/zoomed).
        if (planMode) applyPlanVisibility();
        renderSidebar();
      },
      onAddFloor() {
        // Stays in plan mode: `onStructureChange` extends the bookkeeping.
        floors.addFloor();
        renderSidebar();
        commitHistory(); // adding a floor is an undoable action
      },
      onDeleteFloor() {
        if (floors.floors.length <= 1) return;
        const ok = window.confirm(W.DELETE_FLOOR_CONFIRM);
        if (!ok) return;
        if (planMode) exitPlanMode();
        floors.deleteFloor();
        renderSidebar();
        commitHistory(); // deleting a floor is an undoable action
      },
      onToggleFloorVisibility(index) {
        const next = !floors.isFloorVisible(index);
        floors.setFloorVisible(index, next);
        // Keep the plan-mode snapshot in sync so exiting doesn't discard a
        // manual toggle made while it was active.
        if (planMode && index < prePlanVisibility.length) prePlanVisibility[index] = next;
        renderSidebar();
      },
      onPlaceEntrance() {
        // Entrances are ground-floor only — switch to floor 0 first if needed.
        if (floors.activeIndexValue !== 0) {
          floors.setActive(0);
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
        floors.orientationPreference = pref;
        clearValidation();
        commitHistory();
      },
    },
    {
      floors: floors.floors.map((_, i) => ({
        label: `Floor ${i}`,
        visible: floors.isFloorVisible(i),
      })),
      activeIndex: floors.activeIndexValue,
      cols: floors.active.grid.cols,
      rows: floors.active.grid.rows,
      orientationPreference: floors.orientationPreference,
    }
  );
}
renderSidebar();
