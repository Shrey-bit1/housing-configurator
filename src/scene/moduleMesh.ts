import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CELL_SIZE, type Cell } from "../core/grid";
import { rotatedCells, type ModuleDef } from "../core/modules";
import { edgeKey } from "../core/exteriorEdges";
import { SILL_H, LINTEL_H, type WindowVariant } from "../core/windows";
import { DOOR_OPENING_H } from "../core/door";
import { PROP_BUILDERS } from "./props";
import { buildStairGroup } from "./stairMesh";

/** Inset so neighbouring cells in a multi-cell footprint read as separate. */
const CUBE_INSET = 0.04;
const CUBE = CELL_SIZE - CUBE_INSET;

/**
 * Per-cell box + edge geometry, cached by height (in cells). Furniture cells
 * are 1 tall (0.6 m cubes); room cells extrude to the room height. Each cell
 * sits on the ground: it spans y = INSET/2 .. heightCells*CELL - INSET/2.
 */
const geometryCache = new Map<
  number,
  { box: THREE.BoxGeometry; edges: THREE.EdgesGeometry }
>();

function cellGeometry(heightCells: number) {
  let g = geometryCache.get(heightCells);
  if (!g) {
    const boxHeight = heightCells * CELL_SIZE - CUBE_INSET;
    const box = new THREE.BoxGeometry(CUBE, boxHeight, CUBE);
    g = { box, edges: new THREE.EdgesGeometry(box) };
    geometryCache.set(heightCells, g);
  }
  return g;
}

/**
 * Build a Three.js group for a module instance. Cubes are positioned at the
 * module's rotated relative cells, so the mesh footprint always matches the
 * occupancy footprint. The group's origin (local 0,0,0) is the module's origin
 * cell centre — the caller positions the group via `Grid.gridToWorld(origin)`.
 *
 * `ghost` produces a translucent, depth-test-light version for drag previews.
 */
export function buildModuleMesh(
  def: ModuleDef,
  rotation: number,
  ghost = false,
  /** Wall height (world units) for a room shell — normally the floor's true
   *  floor-to-floor height (`FloorManager.floorHeight`), passed in via
   *  `RoomsView.wallHeightProvider`. Falls back to the def's own nominal
   *  height when omitted (ghost preview, or any caller that doesn't care). */
  wallHeight?: number,
  /** Left/right footprint flip (mirror across local X, before rotation). Baked
   *  into the geometry — cells, walls, props, stairs — never a `scale.x = -1`
   *  (which would invert winding/normals). */
  mirrored = false
): THREE.Group {
  // Stairs are their own stepped geometry (placed and ghost alike), spanning up
  // to the floor above. No shell, no props, no per-cell cubes. Since run 0020
  // a stair is built at the floor's TRUE floor-to-floor height — the same
  // `wallHeight` the room shells use — so its risers are the risers the model
  // means, rather than a reference flight stretched by `scale.y`.
  if (def.category === "stair") return buildStairGroup(def, rotation, ghost, mirrored, wallHeight);

  const group = new THREE.Group();
  group.userData.moduleType = def.type;

  const material = new THREE.MeshStandardMaterial({
    color: def.color,
    roughness: 0.65,
    metalness: 0.05,
    transparent: ghost,
    opacity: ghost ? 0.45 : 1,
  });
  // Stash the base material on the group so selection/ghost tinting can find it.
  group.userData.material = material;

  const edgeMaterial = new THREE.LineBasicMaterial({
    color: ghost ? 0xffffff : 0x1a1a1a,
    transparent: ghost,
    opacity: ghost ? 0.6 : 1,
  });

  // Render mode (placed only — the drag ghost always stays a solid box preview):
  //  - connectors (Circulation/Outdoor) → a flat floor tile; their walls are
  //    drawn once per merged cluster (clusterShells.ts), never per piece.
  //  - any other room → a hollow open-top shell (floor + perimeter walls).
  //  - furniture modules → solid cube(s).
  // Purely visual; placement/occupancy/collision are unchanged.
  const isConnector = !!def.cluster;
  const asTile = !ghost && isConnector;
  const asShell = !ghost && def.category === "room" && !isConnector;

  if (asTile) {
    buildConnectorTile(group, def, rotation, material, edgeMaterial, mirrored);
  } else if (asShell) {
    // One glazing material per room group, reused across wall rebuilds. Windows
    // themselves are added by the FloorManager rebuild pass (which knows the
    // floor's occupancy/entrances), fired synchronously right after placement —
    // so the initial shell is built plain and immediately re-walled with windows.
    group.userData.glassMaterial = makeGlassMaterial();
    buildRoomShell(group, def, rotation, material, edgeMaterial, wallHeight ?? def.height * CELL_SIZE, mirrored);
  } else {
    const { box, edges: edgeGeometry } = cellGeometry(def.height);
    const centerY = (def.height * CELL_SIZE) / 2;

    for (const cell of rotatedCells(def, rotation, mirrored)) {
      const mesh = new THREE.Mesh(box, material);
      mesh.castShadow = !ghost;
      mesh.receiveShadow = !ghost;
      mesh.position.set(cell.cx * CELL_SIZE, centerY, cell.cz * CELL_SIZE);

      const edges = new THREE.LineSegments(edgeGeometry, edgeMaterial);
      // Outlines are decorative only. Three.js raycasts lines with a ~1m default
      // threshold, which would let distant edges steal clicks — exclude them.
      edges.raycast = () => {};
      mesh.add(edges);

      group.add(mesh);
    }
  }

  // Interior props (e.g. Kitchen): decorative voxel-art rendered inside the
  // room footprint. Skipped for the drag ghost (keeps the preview a clean
  // footprint). Props are built in the room's un-rotated local frame, so the
  // whole props group is rotated to match the room — same pivot (local origin
  // = cell (0,0)) the cells rotate around. As children of `group` they move,
  // rotate, and get removed with the room automatically.
  if (!ghost) {
    const buildProps = PROP_BUILDERS[def.type];
    if (buildProps) {
      // Props are mirrored in their voxel DATA (see buildPropsMesh) — never via
      // a group scale — then this rotation follows, matching the cells'
      // mirror-then-rotate order.
      const props = buildProps(mirrored);
      props.rotation.y = -rotation * (Math.PI / 2);
      group.add(props);
    }
  }

  return group;
}

/** Wall/floor thickness for the hollow-shell room rendering. */
export const WALL_T = 0.1;
export const FLOOR_H = 0.15;

/** Balcony-railing height for an Outdoor cluster's exterior edges — deliberately
 *  the same 900 mm as the window sill band ({@link SILL_H}), so a terrace's
 *  guard lines up with the sills of the rooms around it. */
export const RAILING_H = SILL_H;

/** Glazing pane thickness (thinner than the wall, set into the reveal). */
const GLASS_T = 0.04;
/** Tiny y inset so glazing doesn't share an exact plane with the sill top /
 *  lintel bottom (avoids z-fighting on those horizontal faces). */
const GLASS_EPS = 0.004;
/** Subtle blue-gray glass tint. */
const GLASS_COLOR = 0x9fb8c8;

/**
 * A translucent glazing material — ONE per room group (created here, stashed on
 * `group.userData.glassMaterial`, reused across wall rebuilds). Per-group (not
 * shared globally) for the same reason the wall material is: `FloorView.setDimmed`
 * mutates `material.color`, so each floor/room needs its own instance. Carries
 * `userData.baseColor` so the dim fade restores/fades it from its own tint.
 */
export function makeGlassMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    color: GLASS_COLOR,
    roughness: 0.1,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    depthWrite: false, // don't occlude what's behind (other panes / interior)
    side: THREE.DoubleSide,
  });
  m.userData.baseColor = GLASS_COLOR;
  return m;
}

/**
 * Generate the perimeter wall meshes for an arbitrary set of occupied cells —
 * the shared boundary-tracing + clean-corner logic used by BOTH per-room shells
 * ({@link buildRoomShell}) and merged connector clusters (clusterShells.ts).
 *
 * `centerX(cx)` / `centerZ(cz)` map a cell index to its centre in the target
 * local frame (cell-relative for a room; world XZ via gridToWorld for a
 * cluster) — so the same logic serves both without a separate path.
 *
 * Corner handling: walls are inset to the INTERIOR side of their boundary line
 * (no protrusion). N/S walls (running in x) take full length and "own" the
 * corner squares; E/W walls (running in z) are trimmed by one wall thickness at
 * any end where this same cell also has a perpendicular boundary (a convex
 * corner). At concave corners the two walls belong to different cells and meet
 * edge-to-edge with no overlap — one clean edge everywhere.
 *
 * Returns merged meshes tagged with `userData.wallNormal` so the cutaway pass
 * can hide camera-facing walls. Up to four SOLID wall meshes (one per outward
 * normal ±x/±z) plus — when `windows` is supplied — up to four GLAZING meshes
 * (also `wallNormal`-tagged, so panels + glass hide together with their face).
 *
 * WINDOWS: a windowed exterior edge (its local `edgeKey` present in `windows`)
 * has its full-height solid segment replaced by a sill panel (0→{@link SILL_H}),
 * an optional lintel panel (framed variant: top {@link LINTEL_H}), and a
 * translucent glazing pane filling the gap. Sill/lintel are still SOLID wall
 * (same material, merged into the same per-normal wall mesh, so they tint/dim/
 * cutaway exactly like wall); glass uses `glassMaterial` in its own per-normal
 * mesh. Panel heights are absolute (stay fixed on taller floors; the glazing
 * gap absorbs the extra height). Windows are only ever passed for room shells;
 * cluster shells call without them.
 *
 * CORNER-WRAPPED WINDOWS (the window generator, windows.ts, may glaze BOTH of
 * a convex corner's perpendicular edges — an L or U band in plan): sill/lintel
 * need no special handling here at all — they're solid boxes using the exact
 * same (xMin,xMax,zMin,zMax) footprint a plain wall segment would, so they
 * already wrap the corner cleanly via the ordinary corner-ownership trim below
 * (N/S "owns" the square; E/W is trimmed away from it) — the same mechanism
 * that already closes a plain solid wall's corners. Only the GLAZING needs an
 * explicit fix: it's normally a thin `GLASS_T` sliver centred in the wall
 * thickness, INSET from the trim boundary, so two independent wrapped panes
 * would otherwise fall short of each other by half a wall thickness each,
 * leaving a gap. Fix: when this cell's OWN perpendicular edge is ALSO
 * windowed (only possible at a convex corner — see windows.ts's
 * `cornerCheckSide` doc comment for why), the E/W pane's glazing extends past
 * its usual trim boundary to the TRUE corner (matching the N/S pane, which
 * already spans the full untrimmed width and needs no change) — the two
 * panes now overlap slightly right at the corner instead of falling short,
 * closing with no gap. Deliberately asymmetric (extend E/W only, leave N/S
 * alone) rather than meeting exactly at the shared centreline: it means EACH
 * leg still fully covers its own face on its own, so cutaway hiding one leg
 * (camera-facing) never exposes a hole at the seam through the OTHER leg's
 * now-orphaned corner — the remaining leg was never shrunk. No corner post —
 * true glass-to-glass.
 *
 * DOORS: a doored INTERIOR edge (its `edgeKey` present in `doors` — LOCAL for a
 * room, ABSOLUTE for a cluster, matching the `windows` key convention) gets an
 * OPENING from 0→{@link DOOR_OPENING_H} with a SOLID header panel above it up to
 * `fullH` — the INVERSE of a window (fixed 2100 mm opening, the panel grows on
 * taller floors). No sill, no glazing. Doors are checked before windows; the two
 * never coincide (windows are exterior-only, doors interior-only). A door onto a
 * stair cuts only the room/cluster side — the caller simply never adds the
 * stair side to `doors` (a stair has no shell wall).
 *
 * `opts` (visual batch — see PROJECT_STATE §2n):
 *  - `skip`: edges to DISSOLVE — no segment at all (a room↔Outdoor boundary, so
 *    the room opens onto its balcony). Corner ownership follows the segment
 *    actually BUILT, not merely the boundary: a dissolved N/S edge means this
 *    cell's E/W wall keeps its full length and owns that corner square itself
 *    (no trim ⇒ no notch; nothing to overlap ⇒ no z-fighting).
 *  - `rails` + `railHeight`: edges built at HALF height (an Outdoor cluster's
 *    exterior edge = a balcony railing). Rail geometry is merged into its own
 *    meshes which deliberately carry NO `wallNormal`, so the cutaway pass never
 *    hides them — a balcony must read as a balcony from every angle.
 */
export interface BoundaryWallOpts {
  skip?: Set<string>;
  rails?: Set<string>;
  railHeight?: number;
}

export function buildBoundaryWalls(
  cells: Cell[],
  centerX: (cx: number) => number,
  centerZ: (cz: number) => number,
  fullH: number,
  material: THREE.Material,
  edgeMaterial: THREE.Material,
  windows?: Map<string, WindowVariant>,
  glassMaterial?: THREE.Material,
  doors?: Set<string>,
  opts?: BoundaryWallOpts
): THREE.Mesh[] {
  const key = (x: number, z: number) => `${x},${z}`;
  const occupied = new Set(cells.map((c) => key(c.cx, c.cz)));
  const H = CELL_SIZE / 2;
  const isRail = (cx: number, cz: number, side: string) =>
    !!opts?.rails?.has(edgeKey(cx, cz, side as never));
  const railH = opts?.railHeight ?? fullH;

  const walls = { nx: [], px: [], nz: [], pz: [] } as Record<string, THREE.BufferGeometry[]>;
  const glass = { nx: [], px: [], nz: [], pz: [] } as Record<string, THREE.BufferGeometry[]>;
  /** Half-height railings — merged separately so they can stay cutaway-proof. */
  const rails = { nx: [], px: [], nz: [], pz: [] } as Record<string, THREE.BufferGeometry[]>;

  /** A box spanning an explicit y band (yMin..yMax). */
  const box = (
    xMin: number, xMax: number, zMin: number, zMax: number, yMin: number, yMax: number
  ) => {
    const g = new THREE.BoxGeometry(xMax - xMin, yMax - yMin, zMax - zMin);
    g.translate((xMin + xMax) / 2, (yMin + yMax) / 2, (zMin + zMax) / 2);
    return g;
  };

  /**
   * Emit one boundary edge into the given solid + glass arrays. Non-windowed →
   * one full-height box. Windowed → sill (+ optional lintel) as solid, plus a
   * glazing pane (thinner, centred in the wall thickness along `thin`).
   *
   * `glassZMin`/`glassZMax` (E/W panes only, `thin === "x"`) override the
   * glazing pane's z-extent to reach a wrapped corner's true edge instead of
   * the ordinary trim boundary — see the corner-wrapped-windows doc comment
   * above. Omit (or pass `zMin`/`zMax`) for the untouched, non-wrapped extent.
   */
  const emit = (
    side: string,
    cx: number, cz: number,
    solid: THREE.BufferGeometry[], glazing: THREE.BufferGeometry[],
    xMin: number, xMax: number, zMin: number, zMax: number,
    thin: "x" | "z",
    glassZMin = zMin,
    glassZMax = zMax
  ) => {
    // A railing edge (Outdoor cluster exterior) tops out at railHeight instead
    // of the floor-to-floor height. Windows/doors can never coincide with one
    // (clusters get no windows; an exterior edge takes no interior door), so
    // the plain-segment path below covers it.
    const topH = isRail(cx, cz, side) ? railH : fullH;
    // Door wins the edge: a fixed 0→DOOR_OPENING_H opening, solid header above.
    if (doors?.has(edgeKey(cx, cz, side as any))) {
      const top = Math.min(DOOR_OPENING_H, topH);
      if (topH - top > 0.001) solid.push(box(xMin, xMax, zMin, zMax, top, topH));
      return;
    }
    const variant = windows?.get(edgeKey(cx, cz, side as any));
    if (!variant) {
      solid.push(box(xMin, xMax, zMin, zMax, 0, topH));
      return;
    }
    // FRENCH WINDOW (semi-exterior edge, core/semiExterior.ts): glass from the
    // floor to the DOOR HEAD, solid wall above — the glass IS the door onto the
    // balcony. Geometrically the door opening's inverse: the opening height is
    // the fixed constant and the panel above grows on taller floors.
    if (variant === "french") {
      const head = Math.min(DOOR_OPENING_H, topH);
      if (topH - head > 0.001) solid.push(box(xMin, xMax, zMin, zMax, head, topH));
      if (glassMaterial && head > 2 * GLASS_EPS) {
        let gxMin = xMin, gxMax = xMax, gzMin = zMin, gzMax = zMax;
        if (thin === "x") {
          const cxm = (xMin + xMax) / 2;
          gxMin = cxm - GLASS_T / 2;
          gxMax = cxm + GLASS_T / 2;
          gzMin = glassZMin;
          gzMax = glassZMax;
        } else {
          const czm = (zMin + zMax) / 2;
          gzMin = czm - GLASS_T / 2;
          gzMax = czm + GLASS_T / 2;
        }
        glazing.push(box(gxMin, gxMax, gzMin, gzMax, GLASS_EPS, head - GLASS_EPS));
      }
      return;
    }
    // Sill (always) + lintel (framed only) — solid wall. Uses the SAME
    // (xMin,xMax,zMin,zMax) a plain wall box would, so it already wraps a
    // corner cleanly via the ordinary trim (see the corner-wrapped-windows
    // doc comment above) — no wrap-specific handling needed here.
    solid.push(box(xMin, xMax, zMin, zMax, 0, SILL_H));
    const glassTop = variant === "framed" ? topH - LINTEL_H : topH;
    if (variant === "framed") solid.push(box(xMin, xMax, zMin, zMax, topH - LINTEL_H, topH));
    // Glazing pane in the gap — skip if the gap collapsed (never at real heights).
    if (glassMaterial && glassTop - SILL_H > 0.05) {
      let gxMin = xMin, gxMax = xMax, gzMin = zMin, gzMax = zMax;
      if (thin === "x") {
        const cxm = (xMin + xMax) / 2;
        gxMin = cxm - GLASS_T / 2;
        gxMax = cxm + GLASS_T / 2;
        gzMin = glassZMin;
        gzMax = glassZMax;
      } else {
        const czm = (zMin + zMax) / 2;
        gzMin = czm - GLASS_T / 2;
        gzMax = czm + GLASS_T / 2;
      }
      glazing.push(box(gxMin, gxMax, gzMin, gzMax, SILL_H + GLASS_EPS, glassTop - GLASS_EPS));
    }
  };

  for (const c of cells) {
    const x = centerX(c.cx);
    const z = centerZ(c.cz);

    const emptyN = !occupied.has(key(c.cx, c.cz - 1)); // -z edge (north)
    const emptyS = !occupied.has(key(c.cx, c.cz + 1)); // +z edge (south)
    const emptyW = !occupied.has(key(c.cx - 1, c.cz)); // -x edge (west)
    const emptyE = !occupied.has(key(c.cx + 1, c.cz)); // +x edge (east)

    // A DISSOLVED edge (room↔Outdoor) is a boundary that builds no segment.
    // Everything below keys off "is a wall actually built here" rather than
    // "is this a boundary", so partial dissolution keeps corners exact.
    const wallN = emptyN && !opts?.skip?.has(edgeKey(c.cx, c.cz, "north"));
    const wallS = emptyS && !opts?.skip?.has(edgeKey(c.cx, c.cz, "south"));
    const wallW = emptyW && !opts?.skip?.has(edgeKey(c.cx, c.cz, "west"));
    const wallE = emptyE && !opts?.skip?.has(edgeKey(c.cx, c.cz, "east"));

    // Convex-corner glazing wrap (see the doc comment above): this cell's OWN
    // north/south edge being ALSO windowed means the E/W pane below meets a
    // perpendicular pane at that end — extend the glazing (only) to the true
    // corner there instead of the ordinary trim boundary.
    const wrapN = wallN && !!windows?.get(edgeKey(c.cx, c.cz, "north"));
    const wrapS = wallS && !!windows?.get(edgeKey(c.cx, c.cz, "south"));

    // Height of each of this cell's four segments (0 = not built / dissolved).
    const hOf = (built: boolean, side: string) =>
      built ? (isRail(c.cx, c.cz, side) ? railH : fullH) : 0;
    const hN = hOf(wallN, "north");
    const hS = hOf(wallS, "south");
    const hW = hOf(wallW, "west");
    const hE = hOf(wallE, "east");

    // CORNER OWNERSHIP — generalised to unequal heights: the TALLER of two
    // perpendicular segments owns the corner square, the shorter is trimmed
    // back by one wall thickness. With equal heights this is exactly the
    // original convention (N/S owns, E/W trimmed), so ordinary walls are
    // untouched. It matters when a half-height railing meets a full wall: the
    // rail must give the corner up (trimming the tall wall instead would leave
    // an open notch above the rail), and when an edge is DISSOLVED (height 0)
    // it owns nothing, so its partner runs full length across the corner.
    const zMinFor = (hSelf: number) => z - H + (hN > 0 && hN >= hSelf ? WALL_T : 0);
    const zMaxFor = (hSelf: number) => z + H - (hS > 0 && hS >= hSelf ? WALL_T : 0);
    const xMinFor = (hSelf: number) => x - H + (hW > hSelf ? WALL_T : 0);
    const xMaxFor = (hSelf: number) => x + H - (hE > hSelf ? WALL_T : 0);

    if (wallW) {
      const zMin = zMinFor(hW);
      const zMax = zMaxFor(hW);
      emit("west", c.cx, c.cz, isRail(c.cx, c.cz, "west") ? rails.nx : walls.nx, glass.nx,
        x - H, x - H + WALL_T, zMin, zMax, "x", wrapN ? z - H : zMin, wrapS ? z + H : zMax);
    }
    if (wallE) {
      const zMin = zMinFor(hE);
      const zMax = zMaxFor(hE);
      emit("east", c.cx, c.cz, isRail(c.cx, c.cz, "east") ? rails.px : walls.px, glass.px,
        x + H - WALL_T, x + H, zMin, zMax, "x", wrapN ? z - H : zMin, wrapS ? z + H : zMax);
    }

    // N/S walls run in x, inset in z — full cell length unless a TALLER
    // perpendicular wall takes the corner (see above).
    if (wallN)
      emit("north", c.cx, c.cz, isRail(c.cx, c.cz, "north") ? rails.nz : walls.nz, glass.nz,
        xMinFor(hN), xMaxFor(hN), z - H, z - H + WALL_T, "z");
    if (wallS)
      emit("south", c.cx, c.cz, isRail(c.cx, c.cz, "south") ? rails.pz : walls.pz, glass.pz,
        xMinFor(hS), xMaxFor(hS), z + H - WALL_T, z + H, "z");
  }

  const dirs: Array<{ key: string; normal: THREE.Vector3 }> = [
    { key: "nx", normal: new THREE.Vector3(-1, 0, 0) },
    { key: "px", normal: new THREE.Vector3(1, 0, 0) },
    { key: "nz", normal: new THREE.Vector3(0, 0, -1) },
    { key: "pz", normal: new THREE.Vector3(0, 0, 1) },
  ];
  const meshes: THREE.Mesh[] = [];
  for (const { key: dk, normal } of dirs) {
    const solidGeos = walls[dk];
    if (solidGeos.length) {
      const wallMesh = new THREE.Mesh(mergeGeometries(solidGeos, false), material);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      wallMesh.userData.isWall = true;
      wallMesh.userData.wallNormal = normal;
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(wallMesh.geometry),
        edgeMaterial
      );
      edges.raycast = () => {};
      wallMesh.add(edges);
      meshes.push(wallMesh);
    }

    // Railings (Outdoor exteriors): same material/edges as a wall, but tagged
    // WITHOUT `wallNormal` — the cutaway pass only ever flips wallNormal-tagged
    // meshes, so a railing stays visible from every angle (it is too low to
    // block the interior, and a balcony must read as a balcony).
    const railGeos = rails[dk];
    if (railGeos.length) {
      const railMesh = new THREE.Mesh(mergeGeometries(railGeos, false), material);
      railMesh.castShadow = true;
      railMesh.receiveShadow = true;
      railMesh.userData.isWall = true;
      railMesh.userData.railing = true;
      const railEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(railMesh.geometry),
        edgeMaterial
      );
      railEdges.raycast = () => {};
      railMesh.add(railEdges);
      meshes.push(railMesh);
    }

    const glassGeos = glass[dk];
    if (glassGeos.length && glassMaterial) {
      const glassMesh = new THREE.Mesh(mergeGeometries(glassGeos, false), glassMaterial);
      glassMesh.userData.isWall = true; // hide with its face in the cutaway pass
      glassMesh.userData.wallNormal = normal;
      glassMesh.userData.isGlass = true;
      glassMesh.renderOrder = 1; // draw after opaque geometry
      glassMesh.raycast = () => {}; // don't steal picks from the room shell
      meshes.push(glassMesh);
    }
  }
  return meshes;
}

/**
 * A hollow, open-top room shell for ONE room instance: a thin floor slab under
 * every footprint cell plus the perimeter walls (via {@link buildBoundaryWalls},
 * extruded directly to `wallHeight` — no post-build rescale). Built from the
 * already-rotated footprint in the room's local frame (cell (0,0) at local
 * origin); the room group is not rotated, so wall normals are world-axis-aligned.
 */
function buildRoomShell(
  group: THREE.Group,
  def: ModuleDef,
  rotation: number,
  material: THREE.Material,
  edgeMaterial: THREE.Material,
  wallHeight: number,
  mirrored = false
): void {
  const cells = rotatedCells(def, rotation, mirrored);

  const floorGeos = cells.map((c) => {
    const g = new THREE.BoxGeometry(CELL_SIZE, FLOOR_H, CELL_SIZE);
    g.translate(c.cx * CELL_SIZE, FLOOR_H / 2, c.cz * CELL_SIZE);
    return g;
  });
  const floorMesh = new THREE.Mesh(mergeGeometries(floorGeos, false), material);
  floorMesh.castShadow = true;
  floorMesh.receiveShadow = true;
  floorMesh.userData.isSlab = true; // so the elastic rebuild can replace it
  group.add(floorMesh);

  for (const wall of buildBoundaryWalls(
    cells,
    (cx) => cx * CELL_SIZE,
    (cz) => cz * CELL_SIZE,
    wallHeight,
    material,
    edgeMaterial
  ))
    group.add(wall);
}

/**
 * Rebuild ONLY the wall meshes of an already-built room shell group, in
 * place, at `wallHeight` — used when a floor's true floor-to-floor height
 * changes (e.g. a taller room placed elsewhere on the same floor) so
 * existing rooms' walls still reach the plate above, and to (re)apply the
 * derived `windows` assignment (which edges are glazed). Leaves the floor
 * slab and any interior props untouched; reuses the group's existing shared
 * wall material (`userData.material`) and glazing material
 * (`userData.glassMaterial`), both set in {@link buildModuleMesh}, so
 * selection/dim tinting keeps working on the rebuilt walls. A fresh
 * edge-outline material is cheap to recreate (it carries no tinting state).
 *
 * `windows` keys are LOCAL edge keys (cell coords relative to the room origin,
 * matching the mirrored+rotated local cells the walls are built from) → variant.
 * Omit for a plain (windowless) rebuild. `doors` is the LOCAL edge-key set of
 * interior openings to cut in this room's walls (same local-key convention).
 *
 * `cellsOverride` (elastic rooms, core/expansion.ts): build walls on these
 * LOCAL cells (absolute effective − origin) instead of the def's transformed
 * seed footprint, and rebuild the FLOOR SLAB to match (the slab normally never
 * changes after placement; a grown/receded effective footprint moves it).
 * Props are untouched either way — furniture stays inside the seed (v1).
 */
export function rebuildRoomWalls(
  group: THREE.Group,
  def: ModuleDef,
  rotation: number,
  wallHeight: number,
  windows?: Map<string, WindowVariant>,
  mirrored = false,
  doors?: Set<string>,
  cellsOverride?: Cell[],
  opts?: BoundaryWallOpts
): void {
  const material = group.userData.material as THREE.Material;
  let glassMaterial = group.userData.glassMaterial as THREE.Material | undefined;
  if (!glassMaterial) {
    glassMaterial = makeGlassMaterial();
    group.userData.glassMaterial = glassMaterial;
  }
  // `isWall` tags both solid walls AND glazing panes, so both rebuild together.
  for (const child of [...group.children]) {
    if (!child.userData.isWall) continue;
    group.remove(child);
    disposeWallMesh(child as THREE.Mesh);
  }
  const edgeMaterial = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
  const cells = cellsOverride ?? rotatedCells(def, rotation, mirrored);
  if (cellsOverride) {
    for (const child of [...group.children]) {
      if (!child.userData.isSlab) continue;
      group.remove(child);
      (child as THREE.Mesh).geometry.dispose();
    }
    const floorGeos = cells.map((c) => {
      const g = new THREE.BoxGeometry(CELL_SIZE, FLOOR_H, CELL_SIZE);
      g.translate(c.cx * CELL_SIZE, FLOOR_H / 2, c.cz * CELL_SIZE);
      return g;
    });
    const floorMesh = new THREE.Mesh(mergeGeometries(floorGeos, false), material);
    floorMesh.castShadow = true;
    floorMesh.receiveShadow = true;
    floorMesh.userData.isSlab = true;
    group.add(floorMesh);
  }
  for (const wall of buildBoundaryWalls(
    cells,
    (cx) => cx * CELL_SIZE,
    (cz) => cz * CELL_SIZE,
    wallHeight,
    material,
    edgeMaterial,
    windows,
    glassMaterial,
    doors,
    opts
  ))
    group.add(wall);
}

function disposeWallMesh(mesh: THREE.Mesh): void {
  mesh.geometry.dispose();
  for (const child of mesh.children) {
    const line = child as THREE.LineSegments;
    if (line.isLineSegments) line.geometry.dispose();
  }
}

/**
 * A connector piece (Circulation / Outdoor) renders as just a thin floor tile —
 * NO walls. Walls for connectors are drawn once per merged cluster of adjacent
 * same-type pieces (clusterShells.ts), so a chain reads as one shell with walls
 * only on its outer perimeter. The tile keeps the piece visible and selectable.
 */
function buildConnectorTile(
  group: THREE.Group,
  def: ModuleDef,
  rotation: number,
  material: THREE.Material,
  edgeMaterial: THREE.Material,
  mirrored = false
): void {
  const tiles = rotatedCells(def, rotation, mirrored).map((c) => {
    const g = new THREE.BoxGeometry(CELL_SIZE, FLOOR_H, CELL_SIZE);
    g.translate(c.cx * CELL_SIZE, FLOOR_H / 2, c.cz * CELL_SIZE);
    return g;
  });
  const tileMesh = new THREE.Mesh(mergeGeometries(tiles, false), material);
  tileMesh.castShadow = true;
  tileMesh.receiveShadow = true;
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(tileMesh.geometry),
    edgeMaterial
  );
  edges.raycast = () => {};
  tileMesh.add(edges);
  group.add(tileMesh);
}

/** Design-system ink and accent (see src/style.css `--ink` / `--accent`). The
 *  ghost is scene geometry rather than DOM, so it cannot read the CSS variables
 *  and carries the two values it needs as numbers. Keep them in step by hand. */
const GHOST_INK = 0x141317;
const GHOST_ACCENT = 0xd2232e;
/** Ghost opacity per state. Valid stays translucent enough to read the plate
 *  under it; invalid is stronger than the design's 0.20 because that alpha was
 *  specified over paper and disappears against a lit 3D scene at room height. */
const GHOST_ALPHA_VALID = 0.55;
const GHOST_ALPHA_INVALID = 0.45;
/** How far the valid ghost's own room colour is pulled toward ink — the
 *  `rgba(20,19,23,.10)` overlay the design puts over the room colour. */
const GHOST_INK_MIX = 0.1;

const ghostInk = new THREE.Color(GHOST_INK);

/**
 * Tint a ghost group to signal a valid or invalid drop.
 *
 * VALID keeps the module's own colour, pulled a tenth toward ink, so a room
 * still reads as itself while it is being placed. INVALID goes to the accent
 * red. Green was retired because it competed with the balcony green (`--out`
 * #2E6B4F) and with the room palette generally; the system's rule is that red
 * marks the active and the failing, and neutral ink means fine.
 *
 * Edge colour follows the fill. The design asks for 2px edges, which WebGL
 * cannot give: `LineBasicMaterial.linewidth` is ignored by every browser's
 * WebGL renderer and always draws 1px. Widening them would need a line library,
 * which is a new dependency and out of scope, so the weight is 1px and only the
 * colour carries the state.
 */
export function setGhostValidity(group: THREE.Group, valid: boolean): void {
  const mat = group.userData.material as THREE.MeshStandardMaterial;
  const base = (group.userData.ghostBaseColor as number | undefined) ?? mat.color.getHex();
  group.userData.ghostBaseColor = base; // first call captures the room's own colour
  if (valid) mat.color.setHex(base).lerp(ghostInk, GHOST_INK_MIX);
  else mat.color.setHex(GHOST_ACCENT);
  mat.opacity = valid ? GHOST_ALPHA_VALID : GHOST_ALPHA_INVALID;

  // The outline is a child LineSegments built beside the fill; recolour it so
  // the state reads at the silhouette as well as through the body.
  group.traverse((o) => {
    const lm = (o as THREE.LineSegments).material as THREE.LineBasicMaterial | undefined;
    if (lm && lm.isLineBasicMaterial) lm.color.setHex(valid ? GHOST_INK : GHOST_ACCENT);
  });
}

/** Toggle the selected look (emissive glow) on a placed module group. */
export function setSelected(group: THREE.Group, selected: boolean): void {
  const mat = group.userData.material as THREE.MeshStandardMaterial;
  mat.emissive.setHex(selected ? 0xffffff : 0x000000);
  mat.emissiveIntensity = selected ? 0.35 : 0;
}

/** Subtler emissive intensity than {@link setSelected}'s 0.35 — hover reads as
 *  a light cue, never competing with the selection glow. */
const HOVER_INTENSITY = 0.15;

/**
 * Toggle a subtle hover cue — distinct (lower-intensity) from the selection
 * glow, so click targets stay legible even with several instances selected.
 * Deliberately a no-op when `selected` is true (selection's own glow already
 * reads as "this is under focus"; hover shouldn't fight or double it) or when
 * a rules-violation tint currently owns this material (`userData.hiPrev` is
 * set by `highlight.ts` — that signal is rarer and more important than a
 * passing mouseover, so hover yields to it rather than clobbering it).
 */
export function setHovered(group: THREE.Group, hovered: boolean, selected: boolean): void {
  const mat = group.userData.material as THREE.MeshStandardMaterial | undefined;
  if (!mat || selected || mat.userData.hiPrev !== undefined) return;
  mat.emissive.setHex(hovered ? 0xffffff : 0x000000);
  mat.emissiveIntensity = hovered ? HOVER_INTENSITY : 0;
}
