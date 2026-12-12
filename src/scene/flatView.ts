import * as THREE from "three";
import type { Grid, Cell } from "../core/grid";
import type { Floor } from "../core/floor";
import type { Flat, FlatChange } from "../core/flat";
import { FloorView } from "./floorView";
import { occupiedCells, isElastic, isWet, isBedroom, type ModuleDef } from "../core/modules";
import { edgeKey, parseEdgeKey, SIDES, isFacadeEdge, type Side } from "../core/exteriorEdges";
import type { WindowVariant } from "../core/windows";
import { buildSpaceTargets, doorWallCuts } from "../core/door";
import type { Picker } from "../interaction/picker";
import type { GhostPreview } from "./ghostPreview";
import type { GroupGhostPreview } from "./groupGhostPreview";
import type { DragDropController } from "../interaction/dragDrop";
import type { SelectionController } from "../interaction/selection";
import { markCutawayDirty } from "./cutaway";
import { rebuildClusterShells } from "./clusterShells";
import { rebuildRoomWalls } from "./moduleMesh";
import { rebuildStairRise } from "./stairMesh";

/**
 * THE bedroom-tint flag for the Interface view. Whether bedroom POSITIONS belong
 * in the binding level is still open: the 28 July meeting asked at 30:20 for a
 * view showing "only the outline and the units", while the export list for the
 * same meeting names bedroom positions among the things a unit communicates.
 * Flip this one line to settle it either way. `true` marks each bedroom with a
 * tinted plate; `false` leaves bedrooms indistinguishable from the open area.
 */
export const INTERFACE_TINT_BEDROOMS = true;

/** The neutral plate colour every stripped room falls back to in the Interface
 *  view, so the freed area reads as one continuous surface. */
const OPEN_PLATE = 0xd8d4cb;
/** The bedroom position tint, used only when {@link INTERFACE_TINT_BEDROOMS}. */
const BEDROOM_TINT = 0xa9bcd0;
/** The bare plate every non-fixed space falls back to in the Structure view.
 *  A touch darker than {@link OPEN_PLATE} so the two views never produce the
 *  same picture from a screenshot alone. */
const STRUCTURE_PLATE = 0xc9c5bb;

interface FloorDeps {
  picker: Picker;
  ghost: GhostPreview;
  /** Multi-instance ghost for a GROUP move (selection.ts) — kept in sync with
   *  the active floor exactly like `ghost`. */
  groupGhost: GroupGhostPreview;
  dragDrop: DragDropController;
  selection: SelectionController;
  groundPlane: THREE.Object3D;
  /** Re-fit the raycast ground plane to the given (active) grid. */
  sizeGroundPlane: (grid: Grid) => void;
}

/**
 * The flat's scene: one {@link FloorView} per floor of the {@link Flat}, made
 * and dropped as the flat adds and removes floors, stacked bottom-up, with the
 * active floor (interactive) drawn normally and the rest dimmed. It follows
 * the flat through {@link Flat.subscribe}: after each derive pass it restacks,
 * rebuilds stair rises and rebuilds every floor's walls, glazing and door
 * openings from the derived data. It also holds the view state the flat never
 * sees: the active floor, floor visibility, and the Seeds, Interface and
 * Structure views.
 */
export class FlatView {
  /** Each floor's view (its 3D objects), made with the floor and dropped with it. */
  private viewByFloor = new Map<Floor, FloorView>();
  private activeIndex = 0;
  private deps!: FloorDeps;
  /** "Show seeds" view flag (see {@link setSeedOutlinesVisible}). */
  private seedOutlinesVisible = false;
  /** "Structure" fixed-layer view flag (see {@link setStructureView}). */
  private structureView = false;
  /** "Interface view" flag (see {@link setInterfaceView}). */
  private interfaceView = false;

  constructor(
    private scene: THREE.Scene,
    readonly flat: Flat
  ) {
    for (const f of flat.floors) this.addView(f);
    flat.subscribe((c) => this.onFlatChange(c));
  }

  private onFlatChange(change: FlatChange): void {
    switch (change.kind) {
      case "floorAdded":
        this.addView(change.floor);
        break;
      case "floorRemoved":
        this.scene.remove(this.viewOf(change.floor).group);
        this.viewByFloor.delete(change.floor);
        // Keep the active index on a floor that exists (deleting the active
        // top floor moves it down; loading empties the stack, so it is 0).
        this.activeIndex = Math.max(0, Math.min(this.activeIndex, this.flat.floors.length - 1));
        break;
      case "synced":
        this.recomputeStack();
        this.updateStairScales();
        this.rebuildAllShells();
        if (change.structureChanged) this.applyDim(); // the new floor renders dimmed (inactive)
        markCutawayDirty(); // walls may have been added/removed/rebuilt
        break;
      case "walls":
        this.rebuildAllShells();
        markCutawayDirty();
        break;
      case "loaded":
        this.setActive(0);
        break;
    }
  }

  private addView(floor: Floor): void {
    // The view subscribes to the store now, so it is told of every room
    // change before the store's `onChange` runs the derive pass.
    const view = new FloorView(floor);
    this.viewByFloor.set(floor, view);
    // A new/rebuilt room shell builds its walls directly at the floor's true
    // height — no post-build rescale (see rebuildAllShells()).
    view.rooms.wallHeightProvider = () => this.flat.floorHeightOf(floor);
    view.seedOutlines.visible = this.seedOutlinesVisible;
    this.scene.add(view.group);
  }

  /** Wire the interaction layer and activate floor 0. Call once after the
   *  controllers (which depend on floor 0's grid/store) are constructed. */
  attach(deps: FloorDeps): void {
    this.deps = deps;
    this.setActive(0);
  }

  get active(): Floor {
    return this.flat.floors[this.activeIndex];
  }

  get activeIndexValue(): number {
    return this.activeIndex;
  }

  /** The view drawing `floor`. */
  viewOf(floor: Floor): FloorView {
    return this.viewByFloor.get(floor)!;
  }

  /** The active floor's view. */
  get activeView(): FloorView {
    return this.viewOf(this.active);
  }

  /** Every floor's view, in stack order (bottom first). */
  get views(): FloorView[] {
    return this.flat.floors.map((f) => this.viewOf(f));
  }

  /**
   * Keep each stair's rise equal to its floor's actual floor-to-floor height.
   *
   * Until run 0020 this stretched `group.scale.y` from a fixed 3.0 m reference
   * flight, which meant the risers on screen were never the risers the model
   * meant and the 2R + T proportion drifted with the floor height. Stairs are
   * now BUILT at the true rise (scene/stairMesh.ts, from core/stairSpec.ts), so
   * this reconciles by rebuilding the geometry when the height has actually
   * moved, exactly as {@link rebuildAllShells} does for walls, and holds
   * `scale.y` at 1. `rebuildStairRise` is a no-op when nothing changed, which
   * is the common case.
   */
  private updateStairScales(): void {
    for (const floor of this.flat.floors) {
      const height = this.flat.floorHeightOf(floor);
      for (const inst of floor.store.instances.values()) {
        if (inst.def.category !== "stair") continue;
        const group = this.viewOf(floor).rooms.objectOf(inst.id);
        group.scale.y = 1;
        rebuildStairRise(group, inst.def, inst.rotation, inst.mirrored, height);
      }
    }
  }

  /** Rebuild every floor's SHELLS — merged connector clusters AND per-room wall
   *  meshes (in place — floor slab and props untouched, see
   *  {@link rebuildRoomWalls}) — extruded directly at that floor's true
   *  floor-to-floor height ({@link Flat.floorHeightOf}), not just their own
   *  room's nominal height, closing the gap to the plate above with real
   *  geometry (no scale hack). Into them it cuts:
   *   - DERIVED WINDOWS: the glazed edges the flat's window pass left in
   *     `floor.windowEdges`.
   *   - AUTHORED DOOR OPENINGS: each door cuts a 2100 mm opening in BOTH
   *     adjacent spaces' wall segments — room segments via LOCAL door edges,
   *     cluster segments via ABSOLUTE door edges ({@link doorWallCuts}).
   *  Both room walls AND cluster shells rebuild across ALL floors on every
   *  change (clusters are cheap) so a door referencing a stair on the floor
   *  below re-cuts correctly when that stair moves. Stairs are intentionally
   *  excluded — their rise is rebuilt separately (see
   *  {@link updateStairScales}). */
  private rebuildAllShells(): void {
    this.flat.floors.forEach((floor) => {
      const view = this.viewOf(floor);
      const height = this.flat.floorHeightOf(floor);
      const { rooms: roomDoors, clusters: clusterDoors } = this.doorWallSets(floor);

      // Merged connector clusters (Circulation / Outdoor), with any door openings.
      rebuildClusterShells(floor, view.clusterGroup, floor.grid, height, clusterDoors);

      // What the Interface view's facade test needs: the floor's occupied set
      // (the same `buildSpaceTargets` map the window pass uses) and the
      // room↔outdoor half of the test, read off the derived semi-exterior plan
      // so a SEALED COURTYARD (an outdoor cluster that reaches no sky) confers
      // nothing here either.
      const occupied = this.interfaceView
        ? new Set(buildSpaceTargets(floor, this.flat.floorBelow(floor)).keys())
        : null;
      const isSemiExterior = (x: number, z: number, s: Side) =>
        floor.semiExterior?.boundary.has(edgeKey(x, z, s)) ?? false;

      const seedRects: { min: Cell; max: Cell }[] = [];
      for (const inst of floor.store.instances.values()) {
        if (inst.def.category !== "room" || inst.def.cluster) continue; // shells only
        // EFFECTIVE footprint (expansion.ts): elastic rooms grow into claimed
        // gap cells; fixed rooms pass through as their seed. Walls, slab, and
        // windows all build on this shape.
        const seedCells = occupiedCells(inst.def, inst.origin, inst.rotation, inst.mirrored);
        const cells = floor.effectiveCells.get(inst.id) ?? seedCells; // absolute
        // Absolute windowed edges → LOCAL edge keys (walls are built from the
        // mirrored+rotated LOCAL cells = absolute − origin; side is unchanged
        // since the room group carries no rotation/mirror transform — both are
        // baked into the cells, so the local frame stays world-axis-aligned).
        const localWindows = new Map<string, WindowVariant>();
        for (const [absKey, variant] of floor.windowEdges.get(inst.id) ?? []) {
          const e = parseEdgeKey(absKey);
          localWindows.set(edgeKey(e.cx - inst.origin.cx, e.cz - inst.origin.cz, e.side), variant);
        }
        // Elastic rooms: walls + slab rebuild on the effective LOCAL cells
        // (absolute − origin); the "Show seeds" outline records the authored
        // minimum. Fixed rooms keep the untouched original path.
        const elastic = isElastic(inst.def);
        // NOTE: rooms keep ALL their own walls. The dissolve (§2n) is ONE-SIDED
        // — only the Outdoor/Circulation CLUSTER drops its boundary segment
        // (clusterShells), so the doubled back-to-back wall becomes the room's
        // single wall face and the connector reads as open to it.
        // A DOUBLE-HEIGHT room's walls rise through BOTH storeys (run 0021).
        // The room is open-top already (buildRoomShell draws no ceiling), so
        // the only thing standing between it and a two-storey space was the
        // wall height, plus the plate the floor above would otherwise draw over
        // it — and that plate is gone, because the footprint is a hole up there
        // (voidCells). The height added is the floor ABOVE's own height, not a
        // doubling of this one, so a tall lower storey under a normal upper one
        // comes out right.
        const above = this.flat.floorAbove(floor);
        const roomHeight =
          inst.doubleHeight && above ? height + this.flat.floorHeightOf(above) : height;
        rebuildRoomWalls(
          view.rooms.objectOf(inst.id), inst.def, inst.rotation, roomHeight, localWindows, inst.mirrored,
          roomDoors.get(inst.id), // LOCAL door-edge keys for this room (or undefined)
          elastic
            ? cells.map((c) => ({ cx: c.cx - inst.origin.cx, cz: c.cz - inst.origin.cz }))
            : undefined,
          // INTERFACE VIEW: dissolve this room's INTERIOR partitions and keep the
          // segments that sit on the flat's outer boundary, so the perimeter and
          // its glazing survive while the inside opens up. Reuses the `skip` set
          // the Outdoor dissolve already introduced, which is why the view needs
          // no new geometry path (see setInterfaceView).
          occupied && !isWet(inst.def)
            ? { skip: this.partitionEdges(cells, occupied, inst.origin, floor.isOutside, isSemiExterior) }
            : undefined
        );
        if (elastic) {
          const xs = seedCells.map((c) => c.cx);
          const zs = seedCells.map((c) => c.cz);
          seedRects.push({
            min: { cx: Math.min(...xs), cz: Math.min(...zs) },
            max: { cx: Math.max(...xs), cz: Math.max(...zs) },
          });
        }
      }
      view.rebuildSeedOutlines(seedRects);
      // The entrance leaf's second cell is derived from the same occupancy the
      // walls just used, so it re-derives here rather than only at placement.
      view.refreshEntranceMarkers();
    });
    // Walls are brand-new meshes after this pass — re-apply the Structure view.
    this.applyStructureView();
  }

  /**
   * The LOCAL edge keys of `cells` that are NOT facade, which is exactly the set
   * of interior partitions the interface view dissolves. Facade is decided by
   * {@link isFacadeEdge}, the one definition this and the room-has-facade rule
   * (F2) both use, so the drawing and the check can never disagree about where
   * the enclosure runs.
   *
   * A balcony boundary is facade and stays. The first version tested only
   * whether the neighbour cell was occupied, which dissolved the wall between a
   * room and its balcony along with its french-window glazing, because an
   * outdoor cell is occupied like any other. An edge onto CIRCULATION is
   * interior and still dissolves.
   *
   * Walls are only ever built where a room's own footprint ends, so classifying
   * the neighbour is enough to cover every segment that exists. Local keys,
   * because walls are built in the room's local frame (absolute − origin),
   * matching the window and door key convention.
   */
  private partitionEdges(
    cells: Cell[],
    occupied: Set<string>,
    origin: Cell,
    isOutside: (cx: number, cz: number) => boolean,
    isSemiExterior: (cx: number, cz: number, side: Side) => boolean
  ): Set<string> {
    const skip = new Set<string>();
    for (const c of cells)
      for (const side of SIDES) {
        if (isFacadeEdge(c.cx, c.cz, side, occupied, isOutside, isSemiExterior)) continue;
        skip.add(edgeKey(c.cx - origin.cx, c.cz - origin.cz, side));
      }
    return skip;
  }

  /**
   * INTERFACE VIEW (view state, never serialized). The thesis reads a unit at
   * two levels: the binding one, which is where the wet cells, the stair, the
   * balconies, the entrance and the facade sit, and the exchangeable one, which
   * is how the rest of the interior is divided. This view shows only the first.
   *
   * With it on, wet rooms, stairs, balconies, terraces and the entrance marker
   * are untouched, and every other room loses its interior partitions, its
   * furniture, its interior door markers and its own colour, so the freed area
   * reads as one open plate inside a perimeter that stays standing. Bedrooms
   * keep a tinted plate marking position, behind {@link INTERFACE_TINT_BEDROOMS}.
   *
   * Two mechanisms, both filters rather than model changes. Walls go through the
   * shell rebuild, because a room's wall meshes are merged one-per-direction and
   * a single mesh therefore holds both facade and partition segments, so mesh
   * visibility cannot separate them. Furniture, colour and door markers are
   * plain visibility and material state, applied here.
   */
  setInterfaceView(on: boolean): void {
    // Mutually exclusive with the Structure view — see setStructureView for why.
    if (on && this.structureView) this.setStructureView(false);
    this.interfaceView = on;
    this.rebuildAllShells();  // walls: partitions dissolve, perimeter stays
    this.applyInterfaceView(); // furniture, colour, door markers
  }

  private applyInterfaceView(): void {
    const on = this.interfaceView;
    for (const floor of this.flat.floors) {
      const view = this.viewOf(floor);
      for (const inst of floor.store.instances.values()) {
        if (inst.def.category !== "room" || inst.def.cluster) continue;
        const stripped = on && !isWet(inst.def);
        const group = view.rooms.objectOf(inst.id);
        for (const child of group.children)
          if (child.userData.props) child.visible = !stripped;
        // Colour goes through `baseColor`, which the dim pass already treats as
        // authoritative (floorView.ts `fade`), so the view composes with dimming and
        // with the cutaway instead of fighting them for the same material.
        const mat = group.userData.material as THREE.Material | undefined;
        if (mat) {
          const tint = INTERFACE_TINT_BEDROOMS && isBedroom(inst.def);
          if (stripped) mat.userData.baseColor = tint ? BEDROOM_TINT : OPEN_PLATE;
          else delete mat.userData.baseColor;
        }
      }
      view.refreshColors();      // re-run `fade` so the baseColor change lands
      view.doorView.setVisible(!on);
    }
  }

  /**
   * STRUCTURE VIEW (view state, never serialized): the FIXED LAYER of a unit,
   * meaning the parts whose position is decided by servicing and by the section
   * rather than by how a household chooses to live. Bathrooms, kitchens and
   * stairs render exactly as built, walls and furniture included. Everything
   * else, which is the dry rooms and the circulation and outdoor clusters
   * alike, drops to a bare neutral plate with no walls and no furniture, so the
   * fixed parts stand alone on the footprint they have to hold.
   *
   * WHAT THIS REPLACED. Until this change the view was an elastic x-ray: it hid
   * the wall and glazing meshes of instances passing {@link isElastic}, which is
   * Living Room, Bedroom and Recreation Room, and touched nothing else. That
   * left corridor and balcony walls standing, because cluster walls are built
   * once per merged component into the floor view's `clusterGroup` and were
   * never in the loop, and it left every stripped room in its own colour, so
   * the picture read as a partly demolished flat rather than as a layer. The
   * new filter is by FIXEDNESS instead of by elasticity, which is why a Kitchen,
   * which is neither elastic nor previously special-cased here, now survives
   * whole.
   *
   * Two mechanisms, mirroring {@link setInterfaceView}. Room walls, glazing and
   * cluster shells hide by mesh visibility, which works here where it did not
   * work for the interface view, because this view removes a stripped space's
   * walls WHOLE and never has to split one merged mesh into facade and
   * partition. Furniture and plate colour are visibility and material state.
   * `structureHidden` is also what tells the cutaway pass to leave a hidden wall
   * alone (see scene/cutaway.ts), so the two never fight over the same mesh.
   *
   * Mutually exclusive with the interface view rather than composing: both
   * express a stripped room through `material.userData.baseColor`, so a shared
   * on/off would have one view's exit clear the other's tint, and the overlap
   * itself answers no question, since one view asks what the building fixes and
   * the other asks what the unit contract binds.
   */
  setStructureView(on: boolean): void {
    if (on && this.interfaceView) this.setInterfaceView(false);
    this.structureView = on;
    this.applyStructureView();
  }

  /** Whether the structure view is on, so the UI can drop the other toggle's
   *  active state when one view turns the other off. */
  get structureViewOn(): boolean {
    return this.structureView;
  }
  get interfaceViewOn(): boolean {
    return this.interfaceView;
  }

  /** The FIXED layer: what the structure view renders as built. Wet rooms are
   *  fixed because their drains bind them to a stack, and stairs because the
   *  section binds them to the floor above. */
  private isFixedLayer(def: ModuleDef): boolean {
    return def.category === "stair" || isWet(def);
  }

  private applyStructureView(): void {
    const on = this.structureView;
    for (const floor of this.flat.floors) {
      const view = this.viewOf(floor);
      for (const inst of floor.store.instances.values()) {
        // Furniture modules are neither a space nor its contents, so the view
        // has nothing to say about them and leaves them exactly as placed.
        if (inst.def.category !== "room") continue;
        const stripped = on && !this.isFixedLayer(inst.def);
        const group = view.rooms.objectOf(inst.id);
        for (const child of group.children) {
          if (child.userData.isWall) {
            child.userData.structureHidden = stripped;
            child.visible = !stripped;
          } else if (child.userData.props) {
            child.visible = !stripped;
          }
        }
        const mat = group.userData.material as THREE.Material | undefined;
        if (mat) {
          if (stripped) mat.userData.baseColor = STRUCTURE_PLATE;
          else delete mat.userData.baseColor;
        }
      }
      // Circulation and outdoor walls are merged per component into the floor's
      // cluster group, not into any instance, so they are stripped here. Their
      // floor tiles live on the instances above and stay, which is what makes a
      // corridor read as bare plate rather than disappear.
      for (const child of view.clusterGroup.children) {
        child.userData.structureHidden = on;
        child.visible = !on;
      }
      view.refreshColors(); // re-run `fade` so the baseColor change lands
    }
    markCutawayDirty(); // let the cutaway pass re-take control of what's shown
  }

  /**
   * The per-space door openings for `floor`, split into room (LOCAL edge keys,
   * by instance id) and cluster (ABSOLUTE edge keys) sets, driving
   * {@link rebuildRoomWalls} and {@link rebuildClusterShells}. Resolves each door
   * edge's two sides via live grid occupancy; a door onto a stair cuts only the
   * room/cluster side (a stair owner classifies as "other" → no shell wall).
   */
  private doorWallSets(floor: Floor): { rooms: Map<string, Set<string>>; clusters: Set<string> } {
    return doorWallCuts(
      floor.doors,
      // EFFECTIVE occupancy: a door on an expanded boundary must cut the
      // elastic room's wall — its edge cells are claimed, not seed cells.
      (cx, cz) => floor.effectiveOwnerAt(cx, cz),
      (id) => {
        const inst = floor.store.instances.get(id);
        if (!inst) return null;
        const kind = inst.def.cluster
          ? "cluster"
          : inst.def.category === "room"
            ? "room"
            : "other"; // stair / furniture — no shell wall to cut
        return { kind, origin: inst.origin };
      }
    );
  }

  /** Show/hide the plan-view door-swing arcs on every floor (main.ts toggles
   *  with plan/top view — arcs are a plan symbol). */
  setDoorArcsVisible(visible: boolean): void {
    for (const v of this.views) v.doorView.setArcsVisible(visible);
  }

  /** Show/hide the elastic seed-rectangle outlines on every floor ("Show
   *  seeds" — view state, never serialized; new floors follow the flag). */
  setSeedOutlinesVisible(visible: boolean): void {
    this.seedOutlinesVisible = visible;
    for (const v of this.views) v.seedOutlines.visible = visible;
  }

  /** Make floor `index` the active/interactive one; rebind input + ghost to it. */
  setActive(index: number): void {
    this.deps.selection.deselect();
    this.deps.ghost.clear();
    this.deps.groupGhost.clear();
    this.activeIndex = Math.max(0, Math.min(index, this.flat.floors.length - 1));

    const f = this.active;
    const v = this.viewOf(f);
    this.deps.picker.grid = f.grid;
    this.deps.dragDrop.store = f.store;
    this.deps.dragDrop.rooms = v.rooms;
    this.deps.selection.store = f.store;
    this.deps.selection.rooms = v.rooms;
    this.deps.ghost.grid = f.grid;
    this.deps.ghost.parent = v.group;
    this.deps.ghost.store = f.store; // cross-floor stair validity for the ghost
    this.deps.groupGhost.grid = f.grid;
    this.deps.groupGhost.parent = v.group;
    this.deps.sizeGroundPlane(f.grid);

    this.applyDim();
    this.recomputeStack();
  }

  private applyDim(): void {
    this.views.forEach((v, i) => v.setDimmed(i !== this.activeIndex));
  }

  /** Stack floors bottom-up; park the ground raycast plane on the active floor. */
  recomputeStack(): void {
    let y = 0;
    for (const f of this.flat.floors) {
      this.viewOf(f).group.position.y = y;
      y += this.flat.floorHeightOf(f);
    }
    this.deps.groundPlane.position.y = this.activeView.group.position.y;
  }

  /** Show/hide floor `i` entirely (see {@link FloorView.setVisible}). Independent
   *  of the active-floor concept — the active floor can be hidden; its store
   *  stays bound to interaction regardless of whether it's drawn. */
  setFloorVisible(i: number, visible: boolean): void {
    const f = this.flat.floors[i];
    if (f) this.viewOf(f).setVisible(visible);
  }
  isFloorVisible(i: number): boolean {
    const f = this.flat.floors[i];
    return f ? this.viewOf(f).visible : false;
  }

  /**
   * World-space bounding box of the current content — every placed room/
   * module/stair and merged connector-cluster shell, on every VISIBLE floor —
   * for camera "zoom to extent" framing. Falls back to the visible floors'
   * grid footprints if nothing is placed, and further to a small box at the
   * origin if no floor is visible at all (so framing is always well-defined).
   */
  contentBox(): THREE.Box3 {
    // Box3.setFromObject reads matrixWorld directly; force it fresh first so a
    // floor repositioned earlier in the SAME synchronous tick (e.g. a stack
    // recompute right before a caller asks for the extent) isn't measured at
    // its stale position — matrixWorld otherwise only updates on the next
    // render pass.
    this.scene.updateMatrixWorld(true);
    const box = new THREE.Box3();
    let any = false;
    for (const v of this.views) {
      if (!v.visible) continue;
      for (const inst of v.floor.store.instances.values()) {
        box.union(new THREE.Box3().setFromObject(v.rooms.objectOf(inst.id)));
        any = true;
      }
      if (v.clusterGroup.children.length > 0) {
        box.union(new THREE.Box3().setFromObject(v.clusterGroup));
        any = true;
      }
    }
    if (!any) {
      for (const v of this.views) {
        if (!v.visible) continue;
        const halfW = v.floor.grid.worldWidth / 2;
        const halfD = v.floor.grid.worldDepth / 2;
        const y = v.group.position.y;
        box.union(
          new THREE.Box3(
            new THREE.Vector3(-halfW, y, -halfD),
            new THREE.Vector3(halfW, y + 0.01, halfD)
          )
        );
        any = true;
      }
    }
    if (!any)
      box.union(new THREE.Box3(new THREE.Vector3(-3, -0.1, -3), new THREE.Vector3(3, 0.1, 3)));
    return box;
  }
}
