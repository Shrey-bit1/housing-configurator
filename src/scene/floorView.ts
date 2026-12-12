import * as THREE from "three";
import { CELL_SIZE, type Cell } from "../core/grid";
import type { Floor, FloorChange } from "../core/floor";
import type { Side } from "../core/exteriorEdges";
import { GridView } from "./gridView";
import { RoomsView } from "./roomsView";
import { HoleView } from "./holeView";
import { EntranceView } from "./entranceView";
import { DoorView } from "./doorView";

/** Canvas background colour; dimmed floors fade toward it. Keep in sync with
 *  the scene background in sceneSetup.ts. */
const DIM_BG = new THREE.Color(0xe9e5dc);
/** How far an inactive floor's colours are pulled toward the background. */
const DIM_AMOUNT = 0.62;
/** How far a dimmed floor's opacity drops (run 0020). An inactive storey has to
 *  stay READABLE while the storey being edited reads through it, so this is a
 *  ghost rather than a veil. Paired with a gentler {@link DIM_AMOUNT}: the
 *  colour lerp was carrying the whole "inactive" reading on its own and had to
 *  go far enough to flatten everything to grey, which is exactly what hid a
 *  stair below its own opening. */
const DIM_OPACITY = 0.35;
/** Edge-outline colour at full strength (matches moduleMesh). */
const EDGE_COLOR = 0x1a1a1a;

/**
 * Draws one {@link Floor}: its grid, placed rooms, stairwell holes, entrance
 * and door markers, merged connector-cluster shells and seed outlines, all
 * parented under a single {@link group} so the whole floor can be offset
 * vertically, dimmed or hidden by transforming/styling that one group.
 *
 * Follows the floor: the rooms through {@link RoomsView} (`store.subscribe`),
 * entrances, doors and holes through `floor.subscribe`. Cluster shells and
 * seed outlines are rebuilt by the FloorManager's wall pass.
 */
export class FloorView {
  readonly group = new THREE.Group();
  /** The placed rooms' 3D objects, following the floor's store. */
  readonly rooms: RoomsView;
  readonly gridView: GridView;
  /** Renders stairwell openings cut into this floor's plate by stairs below. */
  readonly holeView: HoleView;
  /** Renders ground-floor entrance markers (only floor 0 uses these). */
  readonly entranceView: EntranceView;
  /** Renders interior-door threshold markers (any floor). */
  readonly doorView: DoorView;
  /** Holds merged connector-cluster wall shells (Circulation / Outdoor). */
  readonly clusterGroup = new THREE.Group();
  /** Thin seed-rectangle outlines for elastic rooms ("Show seeds" view toggle
   *  — pure view state, never serialized). Rebuilt with the wall pass. */
  readonly seedOutlines = new THREE.Group();
  /** Current dim state (see {@link setDimmed}) — rebuilt seed outlines read it. */
  private dimmed = false;

  constructor(readonly floor: Floor) {
    const grid = floor.grid;
    this.rooms = new RoomsView(this.group, grid, floor.store);
    this.gridView = new GridView(this.group, grid);
    this.holeView = new HoleView(this.group, grid);
    this.entranceView = new EntranceView(this.group, grid);
    this.doorView = new DoorView(this.group, grid);
    this.group.add(this.clusterGroup);
    this.seedOutlines.visible = false;
    this.group.add(this.seedOutlines);
    floor.subscribe((c) => this.onFloorChange(c));
  }

  private onFloorChange(change: FloorChange): void {
    switch (change.kind) {
      case "entrances":
        this.entranceView.rebuild(this.floor.entrances, this.widenEntrance);
        break;
      case "doors":
        this.doorView.rebuild(this.floor.doors);
        break;
      case "holes":
        this.holeView.rebuild(change.cells);
        break;
    }
  }

  /** {@link Floor.canWidenEntrance} as a bound callback for the marker view. */
  private readonly widenEntrance = (anchor: Cell, next: Cell, side: Side): boolean =>
    this.floor.canWidenEntrance(anchor, next, side);

  /** Rebuild the seed outlines: one thin rectangle per elastic instance's
   *  TRANSFORMED seed footprint (always a rectangle — presets are rects).
   *  Fresh materials re-apply the floor's current dim state (outlines rebuild
   *  on every wall pass — without this they'd pop back to full colour on a
   *  dimmed floor). */
  rebuildSeedOutlines(rects: { min: Cell; max: Cell }[]): void {
    for (const child of [...this.seedOutlines.children]) {
      this.seedOutlines.remove(child);
      (child as THREE.Line).geometry?.dispose();
      ((child as THREE.Line).material as THREE.Material)?.dispose();
    }
    const H = CELL_SIZE / 2;
    // Clear of the walls: WALL_T = 0.1 boxes start AT the cell boundary, so an
    // un-grown side's outline must sit past the wall's INNER face or it is
    // depth-buried inside the opaque wall (invisible / cutaway-popping).
    const INSET = 0.14;
    const y = 0.15 + 0.03; // slab top + a hair
    for (const r of rects) {
      const a = this.floor.grid.gridToWorld(r.min.cx, r.min.cz);
      const b = this.floor.grid.gridToWorld(r.max.cx, r.max.cz);
      const x0 = a.x - H + INSET, z0 = a.z - H + INSET;
      const x1 = b.x + H - INSET, z1 = b.z + H - INSET;
      const mat = new THREE.LineBasicMaterial({ color: EDGE_COLOR });
      mat.userData.baseColor = EDGE_COLOR;
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(x0, y, z0),
          new THREE.Vector3(x1, y, z0),
          new THREE.Vector3(x1, y, z1),
          new THREE.Vector3(x0, y, z1),
        ]),
        mat
      );
      line.raycast = () => {};
      this.seedOutlines.add(line);
    }
    fade(this.seedOutlines, this.dimmed, EDGE_COLOR);
  }

  /**
   * Whether this floor renders at all. A separate concept from {@link setDimmed}:
   * dimming still draws a floor (colour-faded, for the "not the active edit
   * floor" reading); hidden means the floor's whole group — geometry, holes,
   * entrances, everything — is skipped by the renderer entirely, e.g. to see
   * a floor below without an upper floor in the way. Pure VIEW state (not
   * serialized — see projectIO.ts): always true again on a fresh load.
   */
  get visible(): boolean {
    return this.group.visible;
  }
  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /** Re-derive the entrance markers against current occupancy. The leaf's
   *  second cell is derived, so a room placed beside an entrance would
   *  otherwise leave the door drawn across a party wall until the next reload.
   *  Called from the FloorManager's shell rebuild, alongside the walls whose
   *  occupancy it reads. No-op when this floor has no entrances. */
  refreshEntranceMarkers(): void {
    if (this.floor.entrances.length === 0) return;
    this.entranceView.rebuild(this.floor.entrances, this.widenEntrance);
  }

  /** Marker meshes for raycast picking (entrance selection). */
  get entranceMarkers(): THREE.Object3D[] {
    return this.entranceView.markers;
  }

  /** Apply the selection highlight to the entrance marker `id` (null clears). */
  setEntranceSelected(id: string | null): void {
    this.entranceView.setSelectedId(id);
  }

  /** Marker meshes for raycast picking (door selection). */
  get doorMarkers(): THREE.Object3D[] {
    return this.doorView.markers;
  }

  /** Apply the selection highlight to the door marker `id` (null clears). */
  setDoorSelected(id: string | null): void {
    this.doorView.setSelectedId(id);
  }

  /** Re-run the colour pass at the dim state already in force. Needed when
   *  something changed a material's `baseColor` without changing the dimming,
   *  which is what the Interface view does when it neutralises room colours. */
  refreshColors(): void {
    this.setDimmed(this.dimmed);
  }

  /**
   * Dim when inactive, full colour when active. Dimming fades each material's
   * COLOUR toward the canvas background while keeping geometry fully OPAQUE.
   *
   * (We deliberately don't use alpha transparency for this: a floor is many
   * overlapping cell-boxes, and translucent + depthWrite:false makes them
   * occlude each other inconsistently as the camera orbits — geometry appears
   * sliced, which reads exactly like near-plane clipping. Opaque colour-fade
   * has no depth-sort dependence, so it's stable at every angle.)
   *
   * Only placed rooms/modules and the grid are touched — the drag ghost (which
   * only ever lives on the active floor) is left alone.
   */
  setDimmed(dimmed: boolean): void {
    this.dimmed = dimmed; // remembered so rebuilt seed outlines re-apply it
    // Per-instance rooms/modules: fall back to the room colour.
    for (const inst of this.floor.store.instances.values()) {
      const group = this.rooms.objectOf(inst.id);
      fade(group, dimmed, inst.def.color);
      hideProps(group, dimmed);
    }
    // Merged connector-cluster walls: their materials carry their own baseColor.
    fade(this.clusterGroup, dimmed, EDGE_COLOR);
    fade(this.seedOutlines, dimmed, EDGE_COLOR);
    this.gridView.setDimmed(dimmed);
    this.holeView.setDimmed(dimmed);
    this.entranceView.setDimmed(dimmed);
    this.doorView.setDimmed(dimmed);
  }
}

/**
 * Recolour every material under `root`, fading toward the background if dimmed.
 * A material's own `userData.baseColor` wins; outlines use the edge colour;
 * otherwise `fallback` (the room colour).
 *
 * A DIMMED FLOOR IS ALSO TRANSLUCENT (run 0020). Colour-fading alone turned an
 * inactive storey into flat grey, which is opaque, so a stair on the floor
 * below was hidden behind the plate you were standing on and the flight
 * underneath could not be read through its own opening. Dimming now drops
 * opacity as well, so the lower storey reads as a ghost of itself rather than
 * as a wall. Each material's own transparency is remembered on first touch and
 * restored exactly when the floor becomes active again, which is what keeps
 * glazing (already transparent, with its own opacity) from being flattened.
 */
function fade(root: THREE.Object3D, dimmed: boolean, fallback: number): void {
  root.traverse((o) => {
    if (o.userData.noDim) return; // e.g. multi-colour voxel props (instanceColor)
    const mat = (o as THREE.Mesh | THREE.LineSegments).material as
      | (THREE.Material & { color?: THREE.Color })
      | undefined;
    if (!mat || !("color" in mat) || !mat.color) return;
    const base =
      mat.userData?.baseColor ??
      ((o as THREE.LineSegments).isLineSegments ? EDGE_COLOR : fallback);
    mat.color.set(base);

    // Remember what this material is when NOT dimmed, once.
    if (mat.userData.baseOpacity === undefined) {
      mat.userData.baseOpacity = mat.opacity;
      mat.userData.baseTransparent = mat.transparent;
    }
    if (dimmed) {
      mat.color.lerp(DIM_BG, DIM_AMOUNT);
      mat.transparent = true;
      mat.opacity = (mat.userData.baseOpacity as number) * DIM_OPACITY;
      mat.depthWrite = false; // so the flight below shows through, not z-fights
      // Draw dimmed storeys BEFORE the active one among the transparents. A
      // transparent object's place in the queue is otherwise its centroid
      // distance, which flips as the camera orbits, so an inactive floor could
      // paint over the floor being edited from one angle and not the next.
      o.renderOrder = -2;
    } else {
      mat.transparent = mat.userData.baseTransparent as boolean;
      mat.opacity = mat.userData.baseOpacity as number;
      mat.depthWrite = !mat.transparent;
      o.renderOrder = 0;
    }
    mat.needsUpdate = true;
  });
}

/**
 * Furniture on an inactive floor is HIDDEN, not faded.
 *
 * Voxel props carry `userData.noDim` because their colour lives in an
 * instanceColor buffer rather than a material, so the colour pass cannot fade
 * them and they stayed at full strength on a floor that was otherwise a ghost:
 * a dimmed storey read as a grey shell full of bright furniture. Ghosting them
 * properly is not worth it either, since the reason to look at a floor you are
 * not editing is its walls, its stair and its openings. So they simply go
 * away, and come back when their floor does.
 */
function hideProps(root: THREE.Object3D, dimmed: boolean): void {
  root.traverse((o) => {
    if (o.userData.props) o.visible = !dimmed;
  });
}
