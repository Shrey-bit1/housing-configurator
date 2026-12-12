import { CELL_SIZE, cellKey, type Cell } from "./grid";
import { Floor } from "./floor";
import { MODULE_DEFS, occupiedCells, type ModuleDef } from "./modules";
import type { ProjectFile } from "./projectIO";
import { edgeKey } from "./exteriorEdges";
import { computeWindows } from "./windows";
import {
  buildSpaceTargets,
  doorEdges,
  resolveDoorSpaces,
  computeDefaultSwing,
  DEFAULT_SWING,
  BELOW_PREFIX,
  type Door,
} from "./door";
import { computeDwellingGraph, dwellingNodeId } from "./adjacencyGraph";
import { computeEntranceDepths } from "./rules";
import { computeExpansion } from "./expansion";
import { computeSemiExterior } from "./semiExterior";
import type { OrientationPreference } from "./orientation";

/** Height (cells) assumed for a floor with no rooms yet, so spacing is stable. */
const DEFAULT_FLOOR_CELLS = 4;
/** Clearance above each floor's tallest room, added to reach the floor-to-floor
 *  height — this is also how far room/cluster walls now rise above the tallest
 *  room's nominal height, so they still meet the plate above with no gap. */
const CLEARANCE_CELLS = 1;

/** What changed in the flat, as told to {@link Flat.subscribe} listeners (its
 *  scene, `src/scene/flatView.ts`, redraws from it). */
export type FlatChange =
  /** A floor was created (added on top, auto-created above a stair, or loaded). */
  | { kind: "floorAdded"; floor: Floor }
  /** A floor was taken out of {@link Flat.floors} and emptied. */
  | { kind: "floorRemoved"; floor: Floor }
  /** The full derive pass ran ({@link Flat.syncStairsAndHoles}): holes,
   *  footprints, stale doors, windows. `structureChanged` when it appended a
   *  floor. */
  | { kind: "synced"; structureChanged: boolean }
  /** Only footprints and windows were re-derived ({@link Flat.refreshWalls}). */
  | { kind: "walls" }
  /** A whole project was loaded ({@link Flat.loadProject}). */
  | { kind: "loaded" };

/**
 * The flat as data: its stack of {@link Floor}s, its north and orientation
 * preference, and everything that changes them. It draws nothing and imports
 * no three.js; its scene (`FlatView`, `src/scene/flatView.ts`) follows
 * {@link subscribe}. Undo, saving and the unit export read this alone.
 *
 * Every floor's store fires `onChange` after a room change, which runs
 * {@link syncStairsAndHoles}: the derive pass that keeps holes, footprints,
 * doors and windows true to the placed rooms. A floor's height = its tallest
 * placed ROOM (default {@link DEFAULT_FLOOR_CELLS} when empty) +
 * {@link CLEARANCE_CELLS} slab gap.
 */
export class Flat {
  readonly floors: Floor[] = [];
  private nextId = 0;
  /** Fired after any floor's contents change (place/move/rotate/delete/reconcile).
   *  Used to invalidate a stale rules-validation report. */
  onLayoutChange?: (floor: Floor) => void;
  /** Project-level north direction, in degrees (see core/orientation.ts): the
   *  north vector is world −Z rotated clockwise (viewed from above) by this.
   *  Serialized (design state — it moves windows); biases window generation
   *  toward south and drives OR1 + the orientation report. Mutate via
   *  {@link setNorthAngle} so windows re-derive. */
  northAngle = 0;
  /** Project-level orientation preference (see core/orientation.ts). Serialized
   *  design state like {@link northAngle}, but unlike north it derives NOTHING:
   *  no geometry moves when it changes, only the OR2 rule's reading of the
   *  glazing that is already there. So it is a plain field with no setter and no
   *  rebuild, and the caller commits history when it edits it. */
  orientationPreference: OrientationPreference = {};
  /** Fired when the floor STACK changes structurally (a stair auto-created a
   *  floor above). Lets main rebuild the sidebar floor tabs. */
  onStructureChange?: () => void;
  /** Re-entrancy guard for {@link syncStairsAndHoles}. */
  private syncing = false;
  private listeners: ((change: FlatChange) => void)[] = [];

  constructor(
    private defaultCols: number,
    private defaultRows: number
  ) {
    // Floor 0 exists immediately so controllers can bind to its grid/store.
    this.createFloor(defaultCols, defaultRows);
  }

  /** Be told, synchronously, of every change listed in {@link FlatChange}. */
  subscribe(fn: (change: FlatChange) => void): void {
    this.listeners.push(fn);
  }

  private changed(change: FlatChange): void {
    for (const fn of this.listeners) fn(change);
  }

  /** Default grid size for new floors / reset (mirrors the app default). */
  get defaults(): { cols: number; rows: number } {
    return { cols: this.defaultCols, rows: this.defaultRows };
  }

  private createFloor(cols: number, rows: number): Floor {
    const floor = new Floor(this.nextId++, cols, rows);
    // A stair needs clear floor plate on the floor ABOVE to open into — the grid
    // alone can't see that, so the store consults the stack here. The topmost
    // floor is always allowed (a floor above is auto-created on placement).
    floor.store.extraPlacementCheck = (def: ModuleDef, cells: Cell[]) => {
      if (def.category !== "stair") return true;
      const above = this.floorAbove(floor);
      return above ? above.grid.plateAvailable(cells) : true;
    };
    // A room may only claim the volume above it if that volume is free. The
    // grid cannot see across floors, so the check lives here, and it returns
    // the obstructing cells rather than a boolean so the refusal can name them.
    floor.store.doubleHeightObstruction = (cells: Cell[]) => {
      const above = this.floorAbove(floor);
      // No floor above yet is not an obstruction: `syncStairsAndHoles` creates
      // one the moment the mark commits, exactly as it does for a stair, and a
      // floor that does not exist cannot be holding anything.
      if (!above) return [];
      return cells.filter((c) => !above.grid.plateAvailable([c]));
    };
    floor.store.onChange = () => {
      // syncStairsAndHoles re-derives holes, footprints and windows across every
      // floor and prunes any door a layout change just invalidated; the scene
      // then rebuilds walls, stair rises and the stack. All synchronous, before
      // the action's history commit — so a pruned stale door lands in the SAME
      // undo snapshot as the move that stranded it.
      this.syncStairsAndHoles();
      this.onLayoutChange?.(floor);
    };
    this.floors.push(floor);
    // The scene makes the floor's view now, so the view subscribes to the store
    // before any room change, and is told of each before `onChange` runs.
    this.changed({ kind: "floorAdded", floor });
    return floor;
  }

  /** The floor directly above `floor` in the stack, or null if it's topmost. */
  floorAbove(floor: Floor): Floor | null {
    const i = this.floors.indexOf(floor);
    return i >= 0 && i + 1 < this.floors.length ? this.floors[i + 1] : null;
  }

  /** The floor directly below `floor` in the stack, or null if it's the ground.
   *  A stair on the floor below projects a hole up into this floor, which upper
   *  rooms can door onto — so door target/validity needs it. */
  floorBelow(floor: Floor): Floor | null {
    const i = this.floors.indexOf(floor);
    return i > 0 ? this.floors[i - 1] : null;
  }

  /** Absolute cells occupied by all stairs on `floor` (their footprints). */
  private stairCells(floor: Floor): Cell[] {
    const out: Cell[] = [];
    for (const inst of floor.store.instances.values())
      if (inst.def.category === "stair")
        out.push(...occupiedCells(inst.def, inst.origin, inst.rotation, inst.mirrored));
    return out;
  }

  /**
   * Absolute cells of every DOUBLE-HEIGHT room on `floor` (run 0021). These
   * claim the volume of the floor above, so the floor above must not build a
   * plate over them or let anything be placed there.
   *
   * THE EFFECTIVE FOOTPRINT, not the seed. An elastic room that grew is that
   * bigger room, and the void has to be the room: reading the seed left a
   * grown double-height living room roofed over the part it had grown into,
   * which is a floor hanging in the middle of a two-storey space. The seed is
   * only the fallback for the moment before the first derive pass, when no
   * effective footprint exists yet.
   *
   * This is what makes the derivation ORDER matter — see
   * {@link deriveVoidsAndExpansion}.
   */
  private doubleHeightCells(floor: Floor): Cell[] {
    const out: Cell[] = [];
    for (const inst of floor.store.instances.values())
      if (inst.doubleHeight)
        out.push(
          ...(floor.effectiveCells.get(inst.id) ??
            occupiedCells(inst.def, inst.origin, inst.rotation, inst.mirrored))
        );
    return out;
  }

  /**
   * Every cell of `floor` whose CEILING is open: a stairwell, or a
   * double-height room claiming the storey above. This is the one list the
   * floor above turns into blocked plate, and the one the export reads to tell
   * the building app which seams carry no floor (`openCeilings`,
   * docs/bridge-format.md).
   *
   * Stairs and double-height rooms are different intentions with the same
   * consequence, which is why they meet here rather than being tracked apart.
   */
  voidCells(floor: Floor): Cell[] {
    return [...this.stairCells(floor), ...this.doubleHeightCells(floor)];
  }

  /**
   * Reconcile everything derived from the placed rooms: auto-create a floor
   * above the top one if it now holds a stair or double-height room, recompute
   * every floor's stairwell holes (each floor's holes = the voids of the floor
   * directly below, projected straight up) and footprints, prune stranded
   * doors, and re-derive windows. Then the scene restacks and rebuilds walls
   * and stair rises. Idempotent and re-entrancy-guarded; safe to call from any
   * store change or after resize.
   */
  syncStairsAndHoles(): void {
    if (this.syncing) return;
    this.syncing = true;

    let structureChanged = false;
    const top = this.floors[this.floors.length - 1];
    if (this.voidCells(top).length > 0) {
      // The topmost floor has something opening upward with nowhere to go —
      // a stair, or a double-height room — so give it a floor above,
      // inheriting the grid size so the projected hole cells are guaranteed.
      // Both cases read `voidCells` because both mean the same thing here: the
      // storey above is claimed, so it had better exist.
      this.createFloor(top.grid.cols, top.grid.rows);
      structureChanged = true;
    }

    // Holes and effective footprints, in one bottom-up pass — see
    // deriveVoidsAndExpansion for why the order is what it is. Runs BEFORE door
    // pruning and the window pass, both of which read effective space.
    this.deriveVoidsAndExpansion();
    this.pruneStaleDoors();
    this.deriveWindows();
    this.changed({ kind: "synced", structureChanged });

    if (structureChanged) this.onStructureChange?.();
    this.syncing = false;
  }

  /**
   * DERIVED WINDOWS for every floor: which exterior edges of each room are
   * glazed, recomputed from room type + exterior edges + the floor's true
   * height ({@link computeWindows}). Fills `floor.windowStats` (for the W1 rule)
   * and `floor.windowEdges` (cut into the walls by the scene).
   */
  private deriveWindows(): void {
    this.floors.forEach((floor, fi) => {
      const height = this.floorHeight(floor);
      // The floor's occupied set — what makes an edge "exterior" (open sky) for
      // window generation. Sourced from the SAME `buildSpaceTargets` map the door
      // system + adjacency graph use (rooms + clusters + this-floor stairs + the
      // stair-HOLE PROJECTIONS from the floor below), so a room bordering the
      // stairwell void never windows onto it. One source of truth per convention.
      const occupied = new Set(buildSpaceTargets(floor, this.floorBelow(floor)).keys());
      // Entrance edges (floor 0 only) are skipped by windows — a door wins there.
      const entranceEdges = new Set(
        fi === 0 ? floor.entrances.map((e) => edgeKey(e.cell.cx, e.cell.cz, e.side)) : []
      );

      floor.windowStats.clear();
      floor.windowEdges.clear();
      for (const inst of floor.store.instances.values()) {
        if (inst.def.category !== "room" || inst.def.cluster) continue; // shells only
        // EFFECTIVE footprint (expansion.ts): elastic rooms grow into claimed
        // gap cells; fixed rooms pass through as their seed. Walls, slab, and
        // windows all build on this shape.
        const cells =
          floor.effectiveCells.get(inst.id) ??
          occupiedCells(inst.def, inst.origin, inst.rotation, inst.mirrored); // absolute
        // French windows on this room's semi-exterior (balcony) boundary are
        // placed by construction; the band generator then only makes up the
        // shortfall (§2o).
        const french = floor.semiExterior?.glazedByRoom.get(inst.id);
        const plan = computeWindows(
          cells, inst.def.type, height, occupied, floor.isOutside,
          entranceEdges, this.northAngle, french
        );
        floor.windowStats.set(inst.id, {
          targetRatio: plan.targetRatio,
          achievedRatio: plan.achievedRatio,
          belowTarget: plan.belowTarget,
          sectors: plan.sectors, // derived glazing orientation (OR1 + report)
          northLit: plan.northLit,
        });
        floor.windowEdges.set(inst.id, plan.edges);
      }
    });
  }

  /** Cell → space-token map for a floor (incl. stair holes projected from the
   *  floor below), the resolver door placement/validity and the adjacency graph
   *  share. Public so the door-placement controller can test candidate edges. */
  doorTargets(floor: Floor): Map<string, string> {
    return buildSpaceTargets(floor, this.floorBelow(floor));
  }

  /** Fill in a DEFAULT `swing` for any door that lacks one (freshly placed, or
   *  loaded from a pre-swing file). Builds the dwelling graph + entrance depths
   *  ONCE (only if some door actually needs a default) so the "deeper-from-
   *  entrance = more private" rule can run; circulation-adjacency and the
   *  hinge-corner rule are local. Tells each floor it changed, so its view
   *  redraws markers and arcs. Called after door placement and after load. */
  assignDefaultSwings(): void {
    if (!this.floors.some((f) => f.doors.some((d) => d.swing === undefined))) return;
    const graph = computeDwellingGraph(this.floors);
    const depths = computeEntranceDepths(graph);
    const circ = new Set(
      graph.nodes.filter((n) => n.kind === "cluster" && n.roomTypeId === "circulation").map((n) => n.id)
    );
    this.floors.forEach((floor, fi) => {
      let changed = false;
      const targets = this.doorTargets(floor);
      const targetAt = (cx: number, cz: number) => targets.get(cellKey(cx, cz)) ?? null;
      // space token → dwelling node id (mirrors adjacencyGraph.toNode: a below-
      // floor stair hole's token resolves to the stair's node on floor fi-1).
      const nodeId = (tok: string) =>
        tok.startsWith(BELOW_PREFIX)
          ? dwellingNodeId(fi - 1, tok.slice(BELOW_PREFIX.length))
          : dwellingNodeId(fi, tok);
      for (const d of floor.doors) {
        if (d.swing !== undefined) continue;
        const spaces = resolveDoorSpaces(d, targetAt);
        d.swing = spaces
          ? computeDefaultSwing(
              d,
              spaces,
              (tok) => circ.has(nodeId(tok)),
              (tok) => depths.get(nodeId(tok)) ?? Infinity,
              targetAt
            )
          : DEFAULT_SWING;
        changed = true;
      }
      if (changed) floor.doorsChanged(); // the view redraws markers and arcs
    });
  }

  /** Whether `door` currently binds a valid shared interior boundary on `floor`
   *  (both edges join the same two distinct spaces). Deliberately unchanged by
   *  the semi-exterior pass: a door AUTHORED on a room↔balcony boundary before
   *  french windows existed stays valid, keeps rendering, and is never pruned —
   *  old files lose nothing. Only NEW authoring is blocked, see
   *  {@link isDoorAuthorable}. */
  isDoorValid(floor: Floor, door: Door): boolean {
    const targets = this.doorTargets(floor);
    return resolveDoorSpaces(door, (cx, cz) => targets.get(cellKey(cx, cz)) ?? null) !== null;
  }

  /** May a NEW door be authored here? Valid, and not on a SEMI-EXTERIOR
   *  boundary — a room↔balcony boundary is already a french window, and the
   *  glass IS the door (core/semiExterior.ts), so a second one is meaningless. */
  isDoorAuthorable(floor: Floor, door: Door): boolean {
    if (!this.isDoorValid(floor, door)) return false;
    return !this.isSemiExteriorDoor(floor, door);
  }

  /** True when ANY of `door`'s edges lies on a qualifying room↔outdoor
   *  boundary (either cell/side representation). Drives the placement hint. */
  isSemiExteriorDoor(floor: Floor, door: Door): boolean {
    const boundary = floor.semiExterior?.boundary;
    if (!boundary || boundary.size === 0) return false;
    return doorEdges(door).some((e) => boundary.has(edgeKey(e.cx, e.cz, e.side)));
  }

  /** Remove any door whose edges no longer bind two distinct spaces (a space
   *  moved/resized/was deleted, or the edge went exterior). Runs inside the
   *  synchronous store-change pass so the removal shares the triggering action's
   *  undo snapshot — one Ctrl+Z restores both the move and the door. Doors do
   *  NOT travel with rooms; they are absolute edge-bound and simply vanish when
   *  stranded. */
  private pruneStaleDoors(): void {
    for (const floor of this.floors) {
      if (floor.doors.length === 0) continue;
      const targets = this.doorTargets(floor);
      const targetAt = (cx: number, cz: number) => targets.get(cellKey(cx, cz)) ?? null;
      const stale = floor.doors.filter((d) => resolveDoorSpaces(d, targetAt) === null);
      for (const d of stale) floor.removeDoor(d.id);
    }
  }

  /** Re-derive footprints and windows, and have the scene rebuild the walls,
   *  for changes that don't go through the store's `onChange` (placing/removing
   *  an entrance — a freed edge may regain a window — or placing/removing a
   *  door, which cuts/closes an opening in both adjacent shells). Does NOT
   *  prune (those callers never strand a door). */
  refreshWalls(): void {
    this.deriveVoidsAndExpansion(); // cheap + idempotent; occupancy rarely changed here
    this.deriveWindows();
    this.changed({ kind: "walls" });
  }

  /** Re-derive every floor's effective footprints (see core/expansion.ts) and,
   *  on top of them, its semi-exterior plan (core/semiExterior.ts — french
   *  windows onto qualifying balconies). Strictly per-floor; both are pure
   *  functions of the placed seeds + holes, and neither is ever serialized. */
  private deriveVoidsAndExpansion(): void {
    // BOTTOM-UP, INTERLEAVED, and it has to be. The dependencies look circular
    // and are not:
    //
    //   holes(N)      ← voidCells(N-1) ← effective(N-1)
    //   effective(N)  ← holes(N)  and  ← RAW occupancy(N+1)
    //
    // The first is a chain up the stack, so floor N-1 is always finished before
    // floor N starts. The second reaches DOWNWARD only as far as raw placed
    // cells, which are source of truth and derived from nothing, so it closes
    // no loop. Doing all the holes first and all the expansion after, as this
    // used to, meant a floor's holes were computed from the PREVIOUS pass's
    // effective footprints: a grown double-height room kept a ceiling over the
    // area it had just grown into until something else happened to trigger
    // another sync.
    for (let j = 0; j < this.floors.length; j++) {
      const floor = this.floors[j];
      const below = j > 0 ? this.floors[j - 1] : null;
      floor.setHoles(below ? this.voidCells(below) : []);

      const above = j + 1 < this.floors.length ? this.floors[j + 1] : null;
      floor.setEffective(
        computeExpansion(
          floor,
          above ? (cx, cz) => !above.grid.plateAvailable([{ cx, cz }]) : undefined
        )
      );
    }
    // Semi-exterior derives FROM the effective footprints (a grown elastic room
    // gets french windows on whatever boundary it grew into contact with), so
    // it runs in a second pass, after every floor's expansion is settled.
    for (const floor of this.floors)
      floor.semiExterior = computeSemiExterior(floor, this.floorBelow(floor));
  }

  /** Set the project north (degrees) and re-derive windows against it. No-op if
   *  unchanged, so a click-without-drag on the dial costs nothing. Normalizes
   *  to [0,360). The caller commits history + syncs the dial/arrow display. */
  setNorthAngle(deg: number): void {
    const a = ((deg % 360) + 360) % 360;
    if (a === this.northAngle) return;
    this.northAngle = a;
    this.refreshWalls(); // seed-run south-bias re-scores → windows move
  }

  /** Add a floor above the topmost one, inheriting its grid size. */
  addFloor(): Floor {
    const top = this.floors[this.floors.length - 1];
    return this.createFloor(top.grid.cols, top.grid.rows);
  }

  /** Delete floor `index` (never the last one). Floors above shift down. */
  deleteFloor(index: number): void {
    if (this.floors.length <= 1) return;
    const [removed] = this.floors.splice(index, 1);
    this.disposeFloor(removed);
    // Holes/stairs may now be stale (a stair lost its floor above, or a floor's
    // hole source is gone); reconcile. If a stair is left on the new top floor,
    // this re-creates a floor above it (a stair always needs a destination).
    this.syncStairsAndHoles();
  }

  /** Empty a floor already taken out of {@link floors}, and tell the scene. */
  private disposeFloor(floor: Floor): void {
    floor.store.onChange = undefined; // avoid stack-recompute churn while clearing
    for (const id of [...floor.store.instances.keys()]) floor.store.remove(id);
    this.changed({ kind: "floorRemoved", floor });
  }

  /** Public read of {@link floorHeight} — the scene builds walls and stairs at
   *  it, and the unit exporter carries per-storey heights in the bridge file
   *  (docs/bridge-format.md). */
  floorHeightOf(floor: Floor): number {
    return this.floorHeight(floor);
  }

  /** Floor height in world units: tallest room (or default) + slab clearance. */
  private floorHeight(floor: Floor): number {
    const base = Math.max(DEFAULT_FLOOR_CELLS, floor.store.maxRoomHeightCells);
    return (base + CLEARANCE_CELLS) * CELL_SIZE;
  }

  /**
   * Replace the entire floor stack with a loaded project. Tears down all
   * existing floors, rebuilds them in order, and re-places every saved instance
   * through the SAME {@link ModuleStore.place} path manual placement uses — so a
   * loaded design is byte-for-byte the same occupancy/derived state (and, through
   * the scene, the same drawing) as a hand-built one.
   *
   * Unknown types (e.g. a room type added in a newer app version) are skipped
   * gracefully rather than crashing. Assumes `data` is already validated /
   * normalized by {@link import("./projectIO").parseProject}.
   *
   * Returns how many saved instances could NOT be placed (collision /
   * out-of-bounds under the CURRENT preset footprints — e.g. an old file whose
   * L-shaped rooms interlocked where today's rectangles collide). Tolerant by
   * design: what fits is placed through the normal paths, the rest is dropped;
   * the import UI surfaces the count as a toast (no silent loss). Same-session
   * snapshots (undo/redo) can never skip — their footprints match by
   * construction.
   */
  loadProject(data: ProjectFile): { skipped: number } {
    // North is project-level design state — restore it BEFORE any rebuild so the
    // window generator (which reads this.northAngle) re-derives against the
    // loaded angle. Tolerant: a pre-north file has no field → default 0.
    const rawNorth =
      typeof data.northAngle === "number" && Number.isFinite(data.northAngle) ? data.northAngle : 0;
    this.northAngle = ((rawNorth % 360) + 360) % 360;
    // The preference derives no geometry, so it only has to be in place before
    // the next Check Layout; restoring it here keeps it beside north, which is
    // where a reader looks for project-level design state.
    this.orientationPreference = { ...(data.orientationPreference ?? {}) };

    for (const f of this.floors.splice(0)) this.disposeFloor(f);

    const floorsData = data.floors.length
      ? data.floors
      : [{ cols: this.defaultCols, rows: this.defaultRows, instances: [], entrances: [], doors: [] }];

    // Create ALL floors first, THEN place instances — so a stair on floor N sees
    // the (saved) floor N+1 already present and doesn't spuriously auto-create a
    // duplicate. Holes + stair rises rebuild reactively via store.onChange.
    let skipped = 0;
    const created = floorsData.map((fd) => this.createFloor(fd.cols, fd.rows));
    created.forEach((floor, k) => {
      for (const inst of floorsData[k].instances) {
        if (!MODULE_DEFS[inst.type]) {
          console.warn(`Skipping unknown module type "${inst.type}" while loading.`);
          continue;
        }
        const placed = floor.store.place(
          inst.type, { cx: inst.cx, cz: inst.cz }, inst.rotation, inst.mirrored ?? false
        );
        if (!placed) skipped++;
        // The double-height mark is restored DIRECTLY rather than through
        // `setDoubleHeight`, because that method checks the floor above and the
        // floors above this one are still being filled in at this point. The
        // saved file already represents a state that passed the check when it
        // was authored, so re-validating mid-load would reject valid projects
        // purely on loop order.
        else if (inst.doubleHeight) placed.doubleHeight = true;
      }
      // Entrances + doors are authored data (not in the store); restore them.
      // Doors go on after all this floor's instances (and, by the create-all-
      // floors-first order above, after the floor below's stair) so their two
      // spaces already exist to bind.
      for (const ent of floorsData[k].entrances)
        floor.addEntrance({ cx: ent.cx, cz: ent.cz }, ent.side);
      for (const d of floorsData[k].doors)
        floor.addDoor({ cx: d.cx, cz: d.cz }, d.side, d.swing); // swing absent → default filled below
    });

    // Cut door openings (and prune any door that doesn't bind two live spaces —
    // tolerant of hand-edited files) now that every floor is fully populated;
    // the per-place onChange fired during the loop rebuilt walls doorless.
    this.syncStairsAndHoles();
    this.assignDefaultSwings(); // fill swing for pre-swing files (kept for files that had it)
    this.changed({ kind: "loaded" });
    return { skipped };
  }
}
