# `dwelling-unit` v1 — the flat → building bridge format

The handoff file from **Re_Configure** (the flat editor, the export side) to
**bottom-up-design** (the building packer, the import side). Direction is
deliberate and load-bearing: *the inhabitant designs the dwelling first; the
building aggregates authored dwellings.* The building never hands down
envelopes, and it never mutates a flat's interior — a placed unit is
inviolable. Edge classifications flow **upward as requirements** (glazed/open
edges want facade, the entrance edge needs corridor, blank edges are free
party-wall material), and the packer treats them advisorily: it **scores
against burying authored intent rather than forbidding it**, and reports the
conflict — the same advisory-not-blocking stance both apps already hold at
their own scales.

This document is the format's **source of truth**. The exporter lives in
Re_Configure (`src/core/unitExport.ts`); the importer lives in
bottom-up-design (`bridgeImport.ts`). The JSON file is the *entire* interface
— neither codebase depends on the other.

## The JSON shape

```jsonc
{
  "format": "dwelling-unit",       // fixed discriminator
  "version": 1,
  "name": "…",                     // user-facing unit name (from the export dialog)
  "color": "#rrggbb",              // hex STRING (bottom-up convention)
  "cellSize": 0.6,                 // meters — the contract is 0.6 VERBATIM (see Grid contract)
  "northAngle": 0,                 // the flat's authored north, degrees — informational (see Orientation)
  "storeys": [                     // index 0 = entry storey (Re_Configure floor 0)
    {
      "cells": [[x, z], …],        // occupied cells, normalized (see Normalization)
      "cellKinds": ["room"|"outdoor"|"circulation"|"stair", …],  // OPTIONAL — coarse, see below
      "cellRooms": ["living"|"bathroom_large"|"outdoor_single"|…, …],  // OPTIONAL — fine, see below
      "openCeilings": [[x, z], …],  // OPTIONAL — cells with no floor above, see below
      "edges": [                   // EVERY exterior boundary edge of this storey, classified
        { "cell": [x, z], "side": "N|S|E|W", "class": "entrance|glazed|open|blank" }
      ],
      "height": 3.0                // this storey's floor-to-floor, meters
    }
  ],
  "roomTypes": [                   // OPTIONAL legend for the ids used by cellRooms
    { "id": "living", "name": "Living Room", "displayName": "Living room", "color": "#d32f2f" }
  ],
  "sourceProject": { … }           // the full flat-configurator-project JSON, embedded VERBATIM
}
```

## Coordinate convention and the exact mapping

Re_Configure is **Y-up**: the plan is the X/Z plane, cells are `{cx, cz}`
objects, floors stack along +Y. bottom-up is **Z-up** (tekto convention): the
plan is the X/Y plane, cells are `[x, y]` tuples, storeys stack along +Z.

**All conversion happens in bottom-up's importer — never inside either core.**
The file itself is written in Re_Configure's plan terms: a cell is `[x, z]`
(that is, `[cx, cz]`), a storey index counts Re_Configure floors bottom-up.

The importer's mapping is the direct axis relabel:

| file (Re_Configure plan) | bottom-up plan |
|---|---|
| `x` (= `cx`) | `x` |
| `z` (= `cz`) | `y` |
| storey index | `z` (storey) |

Side letters map to bottom-up neighbour deltas the same way (Re_Configure's
`SIDE_DELTA`: north = −z, south = +z, east = +x, west = −x):

| side | Re_Configure neighbour | bottom-up neighbour `[dx, dy]` |
|---|---|---|
| `N` | `(cx, cz−1)` | `[0, −1]` |
| `S` | `(cx, cz+1)` | `[0, +1]` |
| `E` | `(cx+1, cz)` | `[+1, 0]` |
| `W` | `(cx−1, cz)` | `[−1, 0]` |

Because cells and edges pass through the *same* relabel, edge↔cell
registration and footprint **chirality are preserved by construction** — the
mapping introduces no reflection. What the relabel does *not* fix is the
real-world compass bearing of the axes; v1 deliberately doesn't score
orientation (see Orientation below), so that is a recorded limitation, not a
bug.

## Normalization — one translation per unit

The exporter computes the minimum `x` and minimum `z` over the **union of ALL
storeys' cells**, and applies that single translation to every storey's cells
AND edges. Storeys are **never normalized independently** — storey footprints
may differ, and their mutual registration (where the stair lands on the storey
above) is meaningful. After normalization the unit's bounding box starts at
`[0, 0]` but an individual storey's own min corner may not.

Nothing about the flat's world/grid position is recorded — placement is
entirely the building's decision.

## Grid contract — 0.6 m verbatim, no rationalization

`cellSize` is **0.6** and the importer **rejects any other value** (never
rescales). In bridge mode the building runs its fine grid at `fineXY = 0.6`,
so flat footprints transfer **cell-for-cell**. Native bottom-up preset types
use `moduleCells = 4` (2.4 m modules) so they keep sensible apartment-scale
granularity on the fine grid; imported units use the per-type **`module: 1`**
override (already present in `UnitType`) so their cells ARE fine cells.

> Note: no native preset exercised `module: 1` before the bridge; the importer
> work verified it end-to-end (placement, orientations, corridor door-finding)
> before building on it.

## Vertical contract

Bridge mode sets the building's uniform `cellZ` to **3.0 m** — Re_Configure's
default derived floor height (`(max(4, tallest room) + 1) × 0.6`). Exported
storey heights are carried **per storey** in the file; if any imported
storey's `height ≠ cellZ`, the importer accepts it and surfaces an **advisory
warning per unit** (report, don't block). There are **no per-unit floor
heights in the building grid in v1** — a taller-than-3.0 flat still occupies
one 3.0 m storey slab in the building model; the warning is the honest record
of that mismatch.

## Orientation — quarter-turns only, never mirror

The packer may rotate an imported unit through the **4 quarter-turns**; edge
metadata rotates **with** the footprint. The packer must **NEVER mirror** an
imported unit — a designed flat is chiral (its rooms, door swings, and
furnishing have handedness). bottom-up's `orientations()` already contains no
mirror; the bridge makes that property **load-bearing** — do not add one.
Orientation de-duplication must compare **edges as well as cells**: two
rotations with identical cell sets but different edge classifications are
distinct orientations.

**Recorded v1 limitation:** `glazed` edges were derived under the flat's
authored `northAngle` with a south bias. Rotating the unit in the building
changes those edges' real-world bearing, and **v1 does not score
orientation** — glazing burial is scored, glazing *bearing* is not. That is
the future `SunPosition` upgrade. `northAngle` is carried informationally
for that future and for provenance.

**Click-through rule (future, binding on implementers):** any future
click-through from a placed unit back into the flat editor must **compose the
placement rotation into `northAngle`** before opening `sourceProject`, so
re-derived windows match the as-built unit rather than the pre-placement
authoring orientation.

## Storey count

A unit may have **any number of storeys** (index 0 = entry storey). Native
presets stop at 2; the importer/placement loop iterates storeys generically —
implementations must not cap the count.

## Entrance semantics

- The exporter emits an `entrance` edge for every **NON-blocked** authored
  entrance on storey 0 (blocked = the entrance's host cell no longer resolves
  to a room/cluster, or its edge is no longer exterior — the same
  re-validation the adjacency graph performs). At least one is required for
  export (a hard export gate).
- In the building, a placement is **feasible only if, after packing, the
  corridor network can reach at least one authored entrance edge**. The
  corridor "door" cell is the free cell directly adjacent to (outward of)
  such an edge. For imported units, bottom-up's corridor Dijkstra **target
  set is constrained to exactly those cells**, replacing its native "cheapest
  adjacent free cell" freedom. Native presets keep their free-door behaviour.
- A unit placeable nowhere (no position/orientation reaches any entrance
  edge) is skipped and counted under its own counter — distinct from the
  pre-existing `unreached` counter, which means *placed but corridor-failed*.
- Surplus entrance edges that end up buried are **counted and reported**, and
  weigh into fitness more heavily than glazing (a dead door is worse than a
  blocked window — see below).

## Glazing / open-air semantics

- `glazed` — a derived window (Re_Configure's `computeWindows`) places
  glazing on this edge.
- `open` — an exterior edge of an **Outdoor** cluster (balcony/terrace):
  never glazed, but needs open air just as much.
- Both want facade. In the building, an edge is **buried** when its
  outward-facing neighbour cell is occupied (unit/corridor/core) **or**
  belongs to an **enclosed empty pocket with no path to the building
  exterior** (classified by a border flood fill — the facade/void distinction
  of `lib/voxelFaces.ts` — not naive same-storey adjacency, so a sealed
  1-cell slot counts as buried).
- Burying is **legal but penalized**: per unit,
  `w_g · buriedGlazedLength + w_g · buriedOpenLength + w_e · buriedEntranceCount`,
  lengths in meters (absolute, not fractions), `w_e > w_g` scaled so one dead
  door outweighs a typical window band. The penalty subtracts from the
  building's `fitness()`; the status report carries per-building and per-unit
  advisory lines. Units with zero glazed/open length contribute 0 and report
  as "no authored glazing" (never 0% or NaN).
- `blank` edges are free party-wall material — no cost, ever.

Edge class priority when one physical edge qualifies twice (e.g. an entrance
authored on an Outdoor cluster's edge): `entrance > glazed > open > blank`.
(`glazed`/`open` cannot actually collide — clusters never receive windows —
and windows already skip entrance edges; the ordering is stated for
completeness.)

## `sourceProject` — provenance, opaque

The full `flat-configurator-project` JSON, embedded **verbatim** (byte-
identical to a normal Save at export time). The importer carries it — and
`northAngle` — attached to the unit as **opaque provenance**; it must not
parse or interpret it. It exists for the future click-through back into the
flat editor (see the click-through rule under Orientation).

## `cellKinds` — what each cell IS (optional, additive)

`cellKinds` is a parallel array to `cells`, **index for index**: the kind of
each occupied cell — `"room"`, `"outdoor"` (balcony/terrace), `"circulation"`,
or `"stair"` (including the void over a stair on the floor below). It exists so
the building can show a balcony as a **recess** rather than solid mass.

**The field is OPTIONAL and the format stays at `"version": 1`.** An importer
that never heard of `cellKinds` reads exactly the same `cells`, `edges` and
`height` it read before and produces byte-identical results — absent means
"treat every cell as `room`", which *is* the pre-existing behaviour. Bumping the
version would force the collaborator to touch a working importer to gain
nothing, so the additive field is the kinder call.

Anything that reorders `cells` MUST reorder `cellKinds` with it (the exporter's
one normalization translation does not, since it only shifts coordinates).

Semi-exterior edges — a room's boundary onto a balcony, rendered as a french
window in Re_Configure — are INTERIOR to the unit and never appear in `edges`.
A balcony's own outward edges still export as `open`, exactly as before.

## `cellRooms` + `roomTypes` — the flat as its author made it (optional, additive)

`cellKinds` is the COARSE layer (four classes, enough to carve a balcony out of
the mass). `cellRooms` is the FINE one: a parallel array to `cells`, **index for
index**, naming the **module type id** that owns each cell — `"living"`,
`"bedroom_small"`, `"bathroom_large"`, `"kitchen"`, `"recreation"`,
`"circulation_single"`, `"outdoor_double"`, `"stair"`, and so on. It exists so
the building can show a dwelling **as it was actually configured** — rooms in
their own colours, partitions where the flat has interior walls — instead of a
monochrome token.

`roomTypes` is the accompanying top-level legend: `{ id, name, displayName, color }` for
every id any storey uses, sorted by id, colours as `"#rrggbb"`. **Read colours
from here.** The reader must never keep its own copy of the configurator's
catalog: one app owns the palette and the other is told, so adding a room
preset upstream can never leave the two apps disagreeing about what blue means.
An id absent from the legend (a hand-edited file) is a reader's own fallback
decision — treat it as an unknown room, don't guess a colour.

**Both fields are OPTIONAL and the format stays at `"version": 1`** — the same
reasoning as `cellKinds`. An importer that ignores them reads exactly the same
`cells`, `cellKinds`, `edges` and `height` as before and produces byte-identical
results. They are written together: `roomTypes` is present iff `cellRooms` is.

**The two layers must AGREE where they overlap.** A cell whose kind is
`"outdoor"` carries an outdoor type id; `"circulation"` a circulation id;
`"stair"` the stair id; `"room"` a real room preset. The exporter derives both
from one owner lookup per cell and then asserts the agreement, failing the
export rather than shipping a contradictory file. A reader may rely on it.

### Room names: `name` is the key, `displayName` is what a person reads

Each legend entry carries two names for the same room. `name` is the stored
preset name (`ModuleDef.name` in `src/core/modules.ts`), for example
`"Bedroom — Small"`. It is the stable key and it never changes, because every
flat already sitting in a group carries it. `displayName` is what the flat
app's screens say for that room, for example `"Small bedroom"`: the palette,
the selection read-out, the diagram and the layout report all show it.

**A reader shows `displayName` and falls back to `name`.** `displayName` was
added in December 2026, still at `"version": 1`, so unit files written before
then (including every seed in `public/units/`) lack it. Never key, match or
sort on `displayName`; it is words for a person and may be reworded.

The exporter fills `displayName` from `roomName()` in `src/core/words.ts`,
which reads the `ROOM_NAMES` table there. That table is the source of truth;
the copy below is for the building app, which should keep the same table so a
file without `displayName` still reads the same words. A test in
`src/core/words.test.ts` checks that every preset has a row.

| `id` | `name` (stored, the key) | `displayName` (on screen) |
|---|---|---|
| `stair_straight` | `Stair — Straight` | Straight stair |
| `stair_dogleg` | `Stair — Dogleg` | Dogleg stair |
| `stair_dogleg_wide` | `Stair — Dogleg, generous` | Generous dogleg stair |
| `stair_spiral` | `Stair — Spiral` | Spiral stair |
| `stair_c` | `Stair — C, three flights` | C stair, three flights |
| `stair` | `Stair (dogleg, retired)` | Dogleg stair, retired |
| `living` | `Living Room` | Living room |
| `kitchen` | `Kitchen` | Kitchen |
| `bedroom_small` | `Bedroom — Small` | Small bedroom |
| `bedroom_large` | `Bedroom — Large` | Large bedroom |
| `bathroom_small` | `Bathroom — Small` | Small bathroom |
| `bathroom_large` | `Bathroom — Large` | Large bathroom |
| `wc` | `WC — minimal` | Minimal WC |
| `bathroom_full` | `Bathroom — Full` | Full bathroom |
| `bathroom_full_compact` | `Bathroom — Full, compact` | Compact full bathroom |
| `recreation` | `Recreation Room` | Recreation room |
| `circulation_single` | `Circulation — Single` | Single hall |
| `circulation_double` | `Circulation — Double` | Double hall |
| `outdoor_single` | `Outdoor — Single` | Single outdoor space |
| `outdoor_double` | `Outdoor — Double` | Double outdoor space |

Two more rows name a group rather than a preset. Circulation and outdoor cells
that touch become ONE node in the adjacency graph, labelled with the preset's
group, so a reader that labels merged halls or balconies should use these:

| Group label (stored) | On screen |
|---|---|
| `Circulation` | Hall |
| `Outdoor` | Outdoor space |

**Elastic rooms** (Re_Configure's derived expansion) label their GROWN cells
with the owner's type — the effective occupancy is what exists. The
seed/claimed distinction is configurator-internal and deliberately does not
cross the bridge.

Anything that reorders `cells` MUST reorder `cellKinds` **and** `cellRooms`
with it.

## Versioning

`version` starts at 1. **Additive fields are tolerated** — a reader must
ignore fields it doesn't know and default fields that are absent (the same
tolerant stance as `flat-configurator-project`). Any **breaking** change to an
existing field's meaning or shape bumps `version`.


## `openCeilings` — which seams carry no floor (added run 0021, still v1)

**The question this answers.** For every cell of every storey, does the floor
above that cell exist? The building app needs that per cell, to know where to
draw a slab between two stacked storeys of the same flat.

`storeys[i].openCeilings` is the list of cells **of storey i** over which no
floor is drawn between storey i and storey i+1. Cells are `[x, z]` in the same
normalized unit-local space as `cells`, and every entry also appears in that
storey's `cells`. The **topmost storey never lists any**: what is above it is
the roof, which this format says nothing about.

**Two causes, one list.** A cell appears here when a **double-height room**
below claims the volume above it, or when a **stairwell** opens through. Those
are different intentions in the editor and the same fact for the reader, so
they are reported together and the reader never has to learn the cause. The
editor derives both from one place (`FloorManager.voidCells`).

**Why per cell rather than a room-level flag.** A room-level "this room is
double height" property would match how the editor thinks, and it would make
the building app re-derive which cells that room covers and which storey it
sits on before it could answer anything. That is precisely the relationship
that gets lost across a bridge. The per-cell list is a direct answer to the
consumer's own question, it needs no inference, and it stays correct as the
editor grows further ways to open a ceiling.

**Version stays 1, and must.** The field is optional and purely additive.
**Absent or empty means every seam is floored**, which is exactly what every
file written before run 0021 meant, so an importer that ignores `openCeilings`
behaves the way it always did rather than the way it would if the default were
reversed. That is the same additive rule `cellKinds` and `cellRooms` were added
under.

### Worked example

A two-storey flat whose ground-floor living room is double height. The living
room covers four cells at the north-west corner; the storey above has no floor
over exactly those four.

```jsonc
{
  "format": "dwelling-unit",
  "version": 1,
  "name": "Unit 7",
  "storeys": [
    {
      // Ground storey. Its living room is marked double height in the editor,
      // so the four cells it covers carry no ceiling.
      "cells": [[0,0],[1,0],[0,1],[1,1],[2,0],[2,1]],
      "cellRooms": ["living","living","living","living","kitchen","kitchen"],
      "openCeilings": [[0,0],[1,0],[0,1],[1,1]],
      "edges": [ /* … */ ],
      "height": 3.0
    },
    {
      // Upper storey. The void is part of its footprint (you can look down into
      // it) but nothing stands there, and it lists no open ceilings of its own
      // because it is the top storey.
      "cells": [[0,0],[1,0],[0,1],[1,1],[2,0],[2,1]],
      "cellRooms": ["living","living","living","living","bedroom_small","bedroom_small"],
      "openCeilings": [],
      "edges": [ /* … */ ],
      "height": 3.0
    }
  ]
}
```

Reading it: for a cell `[x, z]` on storey `i`, the floor above exists unless
`storeys[i].openCeilings` contains `[x, z]`. One lookup, no inference.
