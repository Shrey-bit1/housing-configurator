import { rotatedCells } from "../core/modules";
import { type Cell } from "../core/grid";
import { setHovered } from "../scene/moduleMesh";
import { DoubleHeightController } from "../interaction/doubleHeightController";
import { showToast } from "../ui/toast";
import * as W from "../core/words";
import { canvas, selectionReadout, selectionText } from "./dom";
import { commitHistory, flatView } from "./scene";
import { picker, selection } from "./interaction";
import { clearValidation } from "./validation";

// ---- Selection readout (small persistent line showing what's selected) ----
// Fired by SelectionController's onSelectionChange callback whenever the
// module set or entrance selection changes. Floor-index is read live (not
// cached) since the readout can be stale-refreshed after a floor switch too
// (see onSwitchFloor below, where the selection itself is unaffected but the
// floor label it reports could otherwise go stale — in practice selection is
// per-floor so it's always empty right after a switch, but this stays correct
// regardless).
export function updateSelectionReadout(): void {
  const insts = selection.selectedInstances;
  const entId = selection.selectedEntranceIdValue;
  const doorSelected = selection.selectedDoorIdValue;
  let text = "";
  if (insts.length === 1) {
    const inst = insts[0];
    const bbox = (cells: { cx: number; cz: number }[]) => {
      const xs = cells.map((c) => c.cx);
      const zs = cells.map((c) => c.cz);
      return {
        w: Math.max(...xs) - Math.min(...xs) + 1,
        d: Math.max(...zs) - Math.min(...zs) + 1,
        n: cells.length,
      };
    };
    const seed = bbox(rotatedCells(inst.def, inst.rotation, inst.mirrored));
    // Effective footprint (elastic expansion): show the grown bounding box,
    // with the authored seed size noted when the room actually grew.
    const eff = flatView.active.effectiveCells.get(inst.id);
    const shown = eff && eff.length ? bbox(eff) : seed;
    const grewNote = shown.n > seed.n ? ` (seed ${seed.w}×${seed.d})` : "";
    text = `${W.roomName(inst.def.name)} · Floor ${flatView.activeIndexValue} · ${shown.w}×${shown.d}${grewNote}`;
  } else if (insts.length > 1) {
    text = `${insts.length} selected`;
  } else if (entId) {
    text = W.selectionEntrance();
  } else if (doorSelected) {
    text = W.selectionDoor(flatView.activeIndexValue);
  }
  selectionText.textContent = text;
  selectionReadout.classList.toggle("visible", !!text);

}

/** Toggle one room's double-height mark, from the palette tool. A refusal names
 *  the cells that blocked it rather than clearing them: the obstruction is
 *  authored work on another floor and deleting it silently would be the worst
 *  possible answer (see `ModuleStore.setDoubleHeight`). */
function toggleDoubleHeight(instanceId: string): { ok: boolean; blockedBy?: Cell[] } {
  const inst = flatView.active.store.instances.get(instanceId);
  if (!inst) return { ok: false };
  const want = !inst.doubleHeight;
  const res = flatView.active.store.setDoubleHeight(inst.id, want);
  if (!res.ok) {
    const cells = res.blockedBy ?? [];
    showToast(
      "error",
      cells.length
        ? `Cannot open this room upward: the floor above already holds something over ` +
            `${cells.length} of its cells (${cells
              .slice(0, 4)
              .map((c) => `${c.cx},${c.cz}`)
              .join(" · ")}${cells.length > 4 ? " …" : ""}). Clear those cells first.`
        : W.NOT_DOUBLE_HEIGHT
    );
    return res;
  }
  clearValidation();
  updateSelectionReadout();
  commitHistory(); // marking is a mutating action, so it is undoable
  showToast(
    "info",
    want
      ? `"${W.roomName(inst.def.name)}" is now double height and claims the storey above.`
      : `"${W.roomName(inst.def.name)}" is single height again.`
  );
  return res;
}

/** The double-height TOOL: arm it from the palette, click rooms, Escape to
 *  disarm — the same shape as the entrance and doorway tools. */
export let doubleHeightController: DoubleHeightController;

/** Create the double-height tool. */
export function initSelectionReadout(): void {
  doubleHeightController = new DoubleHeightController(
    canvas,
    picker,
    () => flatView.activeView.rooms,
    toggleDoubleHeight,
    // Hover feedback reuses the emissive the selection controller already uses,
    // so an armed tool highlights a room exactly the way hovering one does.
    (id) => {
      if (doubleHeightHovered && doubleHeightHovered !== id) {
        const prev = flatView.active.store.instances.get(doubleHeightHovered);
        if (prev) setHovered(flatView.activeView.rooms.objectOf(prev.id), false, false);
      }
      doubleHeightHovered = id;
      if (id) {
        const inst = flatView.active.store.instances.get(id);
        if (inst) setHovered(flatView.activeView.rooms.objectOf(inst.id), true, false);
      }
    }
  );
}

/** The room the double-height tool is hovering, so the previous one can be
 *  un-highlighted when the cursor moves on. */
let doubleHeightHovered: string | null = null;
