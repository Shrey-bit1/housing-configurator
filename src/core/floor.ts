import { Grid, cellKey, type Cell } from "./grid";
import { ModuleStore } from "./store";
import type { Entrance } from "./entrance";
import { doorId, doorOverlaps, nextSwing, type Door, type DoorSwing } from "./door";
import { edgeKey, SIDE_DELTA, type Side } from "./exteriorEdges";
import type { GlazingStat, WindowVariant } from "./windows";
import type { SemiExteriorPlan } from "./semiExterior";

/** What changed on a floor outside its {@link ModuleStore}, as told to
 *  {@link Floor.subscribe} listeners (the floor's view redraws from it). */
export type FloorChange =
  | { kind: "entrances" }
  | { kind: "doors" }
  /** The stairwell-hole cells were replaced; `cells` is the new set. */
  | { kind: "holes"; cells: Cell[] };

/**
 * One level of the building, as data. Each floor is self-contained: its own
 * grid (and occupancy map), its own ModuleStore (rooms and modules), its
 * entrances and doors, and the footprints, glazing and semi-exterior plan
 * derived from them. It draws nothing: its {@link FloorView}
 * (`src/scene/floorView.ts`) follows the store and {@link subscribe}.
 */
export class Floor {
  readonly grid: Grid;
  readonly store: ModuleStore;

  /** Ground-floor entrances bound to exterior edges (entry roots). */
  readonly entrances: Entrance[] = [];

  /** Authored interior doors bound to shared interior edges (any floor). Doors
   *  gate reachability (see adjacencyGraph.ts / rules.ts) and are serialized;
   *  stale ones are auto-removed by the {@link Flat} on layout change. */
  readonly doors: Door[] = [];

  /** Derived glazing achieved-vs-target per ROOM instance id, recomputed by
   *  the {@link Flat}'s window pass on every layout, entrance, door or north
   *  change. Read by the adjacency graph to expose on room nodes for the W1
   *  rule. Not serialized (windows are derived). */
  readonly windowStats = new Map<string, GlazingStat>();

  /** Derived windowed edges per ROOM instance id (ABSOLUTE edge key → variant),
   *  from the same window pass as {@link windowStats}. Kept so the flat's
   *  scene can cut them into the walls without running the window generator a
   *  second time. Not serialized. */
  readonly windowEdges = new Map<string, Map<string, WindowVariant>>();

  /** DERIVED effective footprints (core/expansion.ts): every non-furniture
   *  instance id → its effective ABSOLUTE cells (elastic = seed + claimed;
   *  fixed = seed). Recomputed by the {@link Flat} on every layout change;
   *  never serialized. Consumers fall back to the raw seed footprint when an
   *  id is absent (e.g. mid-construction, before the first derive pass). */
  readonly effectiveCells = new Map<string, Cell[]>();
  private effectiveOwner = new Map<string, string>();

  /** DERIVED semi-exterior plan (core/semiExterior.ts): which room edges carry
   *  a french window onto a qualifying balcony, which boundaries block new
   *  doors, which room↔outdoor pairs get a doorless ACCESS edge, and the
   *  open-sky test. Recomputed by the {@link Flat} on every layout change,
   *  never serialized. Undefined only before the first derive pass. */
  semiExterior?: SemiExteriorPlan;

  private listeners: ((change: FloorChange) => void)[] = [];

  constructor(readonly id: number, cols: number, rows: number) {
    this.grid = new Grid(cols, rows);
    this.store = new ModuleStore(this.grid);
  }

  /** Be told, synchronously, of every change to the entrances, the doors or
   *  the stairwell holes. (Room changes go through `store.subscribe`.) */
  subscribe(fn: (change: FloorChange) => void): void {
    this.listeners.push(fn);
  }

  private changed(change: FloorChange): void {
    for (const fn of this.listeners) fn(change);
  }

  /** Replace the derived effective footprints (see {@link effectiveCells}).
   *  Also rebuilds the cell→owner index behind {@link effectiveOwnerAt}. */
  setEffective(map: Map<string, Cell[]>): void {
    this.effectiveCells.clear();
    this.effectiveOwner.clear();
    for (const [id, cells] of map) {
      this.effectiveCells.set(id, cells);
      for (const c of cells) this.effectiveOwner.set(cellKey(c.cx, c.cz), id);
    }
  }

  /** The instance owning (cx,cz) under the EFFECTIVE occupancy — a claimed
   *  cell resolves to its elastic room. Falls back to raw grid occupancy
   *  (covers furniture, and mid-construction states before the first derive
   *  pass). This is the "what space is here" lookup; PLACEMENT collision
   *  deliberately keeps reading the raw grid (seeds are hard, claims are
   *  soft — the two-tier contract). */
  effectiveOwnerAt(cx: number, cz: number): string | undefined {
    return this.effectiveOwner.get(cellKey(cx, cz)) ?? this.grid.ownerAt(cx, cz);
  }

  /**
   * Is (cx,cz) OPEN SKY — empty of any SPACE and reachable from the grid border,
   * or out of bounds? THE floor-level "outside" test: `exteriorEdges` gates every
   * exterior edge on it (so a sealed void is not a facade), the cluster shells
   * railing test uses it, and semi-exterior qualification is built on it.
   * Furniture is deliberately transparent (a 0.6 m cube takes away no sky).
   *
   * Computed ONCE per derive pass, inside `computeSemiExterior` (the flood fill
   * is `expansion.ts`'s `borderReachableEmpty`, the one in the codebase), and
   * read from the plan here — never recomputed per call. Bound as a field so it
   * can be passed as a plain callback. Before the first derive pass a floor has
   * nothing placed, so every cell genuinely IS outside.
   */
  readonly isOutside = (cx: number, cz: number): boolean =>
    this.semiExterior?.isOutside(cx, cz) ?? true;

  /** Add an entrance on the exterior edge (cell, side). No-op if one already
   *  exists on that exact edge. */
  addEntrance(cell: Cell, side: Side): void {
    const id = edgeKey(cell.cx, cell.cz, side);
    if (this.entrances.some((e) => e.id === id)) return;
    this.entrances.push({ id, cell: { cx: cell.cx, cz: cell.cz }, side });
    this.changed({ kind: "entrances" });
  }

  /** Replace the whole entrance list (used by load). */
  setEntrances(list: Entrance[]): void {
    this.entrances.length = 0;
    this.entrances.push(...list);
    this.changed({ kind: "entrances" });
  }

  /** Remove the entrance with `id`. Returns true if one was removed. (Frees
   *  the edge — a window may reappear there; the caller triggers the
   *  wall/window refresh.) */
  removeEntrance(id: string): boolean {
    const i = this.entrances.findIndex((e) => e.id === id);
    if (i < 0) return false;
    this.entrances.splice(i, 1);
    this.changed({ kind: "entrances" });
    return true;
  }

  /**
   * May an entrance leaf anchored on (`anchor`, `side`) widen onto `next`?
   *
   * A front door is two cells wide but an {@link Entrance} stores one, so the
   * second cell is derived at draw time and this is the test that decides it
   * (see scene/entranceView.ts `entranceSpan`). Two conditions, both needed.
   * `next` has to be the SAME space as the anchor, or another module of the same
   * connector cluster, because a corridor is several instances merged and a leaf
   * that straddled two different rooms would draw one opening where the graph
   * roots reachability in a single node. And `next`'s own edge on this side has
   * to face open sky by the same {@link isOutside} test every exterior edge uses,
   * because otherwise the far half of the leaf would sit in a party wall.
   *
   * Nothing here is stored: the answer is recomputed on every marker rebuild, so
   * a room placed beside an entrance narrows the leaf again on the next pass.
   */
  canWidenEntrance(anchor: Cell, next: Cell, side: Side): boolean {
    const a = this.spaceDefAt(anchor.cx, anchor.cz);
    const b = this.spaceDefAt(next.cx, next.cz);
    if (!a || !b) return false;
    if (a.id !== b.id && !(a.cluster && a.cluster === b.cluster)) return false;
    const [dx, dz] = SIDE_DELTA[side];
    const ox = next.cx + dx;
    const oz = next.cz + dz;
    return !this.effectiveOwnerAt(ox, oz) && this.isOutside(ox, oz);
  }

  /** The ROOM-category instance owning (cx,cz) under effective occupancy, as
   *  its id plus its cluster tag (undefined for a plain room). Furniture and
   *  stairs answer undefined — neither hosts an entrance. */
  private spaceDefAt(cx: number, cz: number): { id: string; cluster?: string } | undefined {
    const id = this.effectiveOwnerAt(cx, cz);
    const inst = id ? this.store.instances.get(id) : undefined;
    if (!id || !inst || inst.def.category !== "room") return undefined;
    return { id, cluster: inst.def.cluster };
  }

  /** Add an interior door anchored at (cell, side). Returns false (no-op) if
   *  it OVERLAPS an existing door on any physical boundary edge — which covers
   *  both an exact duplicate placed from the other side AND a collinear door
   *  sharing a middle edge (see {@link doorOverlaps}), so a boundary never
   *  carries two doors. (Space validity — that both edges bound the same two
   *  spaces — is the caller's responsibility.) */
  addDoor(cell: Cell, side: Side, swing?: DoorSwing): boolean {
    const door: Door = { id: doorId(cell, side), cell: { cx: cell.cx, cz: cell.cz }, side, swing };
    if (doorOverlaps(door, this.doors)) return false;
    this.doors.push(door);
    this.changed({ kind: "doors" });
    return true;
  }

  /** Cycle the swing of door `id` to the next of its 4 states. Returns true if
   *  the door exists. Mutating → the caller commits ONE history snapshot
   *  (S-key, main.ts). */
  cycleDoorSwing(id: string): boolean {
    const d = this.doors.find((x) => x.id === id);
    if (!d) return false;
    d.swing = nextSwing(d.swing);
    this.changed({ kind: "doors" });
    return true;
  }

  /** Replace the whole door list (used by load). */
  setDoors(list: Door[]): void {
    this.doors.length = 0;
    this.doors.push(...list);
    this.changed({ kind: "doors" });
  }

  /** Remove the door with `id`. Returns true if one was removed. (The caller
   *  triggers the wall/opening rebuild.) */
  removeDoor(id: string): boolean {
    const i = this.doors.findIndex((d) => d.id === id);
    if (i < 0) return false;
    this.doors.splice(i, 1);
    this.changed({ kind: "doors" });
    return true;
  }

  /** Tell listeners the doors changed in place (the {@link Flat} fills in
   *  default swings directly on the door objects). */
  doorsChanged(): void {
    this.changed({ kind: "doors" });
  }

  /** Set the stairwell-hole cells (from stairs on the floor below): the
   *  occupancy block ({@link Grid.setHoles}); the view draws the opening. */
  setHoles(cells: Cell[]): void {
    this.grid.setHoles(cells);
    this.changed({ kind: "holes", cells });
  }
}
