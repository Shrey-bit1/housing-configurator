import * as THREE from "three";
import type { Grid } from "../core/grid";
import type { ModuleInstance, ModuleStore } from "../core/store";
import { buildModuleMesh, setSelected } from "./moduleMesh";

/** What a placed room's 3D object was last drawn from. */
interface Drawn {
  inst: ModuleInstance;
  group: THREE.Group;
  rotation: number;
  mirrored: boolean;
  /** Last world position written, so an unchanged room is not moved (a
   *  drop's settle animation runs on `position.y`). */
  x: number;
  y: number;
  z: number;
}

/**
 * The 3D objects of one floor's placed rooms, modules and stairs. The
 * {@link ModuleStore} holds the rooms as plain data; this view follows it
 * (`store.subscribe`) and, on every change, adds an object for each new
 * room, removes the object of each removed one, rebuilds one whose rotation
 * or mirror changed (rotation and mirror are baked into the geometry), and
 * moves one whose position changed. It is told of a change before the
 * store's `onChange`, so the Flat's derive pass and the FlatView's wall and stair passes always
 * find an up-to-date object.
 */
export class RoomsView {
  private drawn = new Map<string, Drawn>();

  /** Wall height (world units) a new or rebuilt room shell builds its walls
   *  to: the floor's true floor-to-floor height. Set by the FlatView;
   *  `buildModuleMesh` falls back to the def's nominal height when unset. */
  wallHeightProvider?: () => number;

  constructor(
    private container: THREE.Object3D,
    private grid: Grid,
    private store: ModuleStore
  ) {
    store.subscribe(() => this.sync());
  }

  /** The 3D object of placed room `id`. */
  objectOf(id: string): THREE.Group {
    return this.drawn.get(id)!.group;
  }

  /** Every room's object, for raycasting. */
  get groups(): THREE.Group[] {
    return [...this.store.instances.values()].map((i) => this.objectOf(i.id));
  }

  /** Resolve an object (or any descendant) back to its placed room. */
  instanceFromObject(obj: THREE.Object3D | null): ModuleInstance | null {
    let o = obj;
    while (o) {
      for (const d of this.drawn.values()) {
        if (d.group === o) return d.inst;
      }
      o = o.parent;
    }
    return null;
  }

  private build(inst: ModuleInstance): THREE.Group {
    return buildModuleMesh(
      inst.def, inst.rotation, false, this.wallHeightProvider?.(), inst.mirrored
    );
  }

  /** Bring the objects in line with the store. */
  private sync(): void {
    for (const [id, d] of this.drawn) {
      if (this.store.instances.get(id) !== d.inst) {
        this.container.remove(d.group);
        this.drawn.delete(id);
      }
    }
    for (const inst of this.store.instances.values()) {
      let d = this.drawn.get(inst.id);
      if (!d) {
        const group = this.build(inst);
        this.container.add(group);
        d = { inst, group, rotation: inst.rotation, mirrored: inst.mirrored, x: NaN, y: NaN, z: NaN };
        this.drawn.set(inst.id, d);
      } else if (d.rotation !== inst.rotation || d.mirrored !== inst.mirrored) {
        const prevMat = d.group.userData.material as THREE.MeshStandardMaterial | undefined;
        const selected = !!prevMat && prevMat.emissive.getHex() !== 0;
        this.container.remove(d.group);
        d.group = this.build(inst);
        this.container.add(d.group);
        d.rotation = inst.rotation;
        d.mirrored = inst.mirrored;
        d.x = d.y = d.z = NaN; // a fresh object needs its position
        if (selected) setSelected(d.group, true);
      }
      const w = this.grid.gridToWorld(inst.origin.cx, inst.origin.cz);
      if (w.x !== d.x || w.y !== d.y || w.z !== d.z) {
        d.group.position.copy(w);
        d.x = w.x;
        d.y = w.y;
        d.z = w.z;
      }
    }
  }
}
