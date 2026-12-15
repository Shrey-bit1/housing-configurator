# PROJECT_STATE.md

What is true now. No run history (`_cowork/outbox/` and git keep it, including
older versions of this file). Open problems: `PENDING.md`.

## What the app is

**(Re)Configure**, the flat app: one resident draws the flat they want in a
browser, on a 0.6 m grid (`CELL_SIZE`, `src/core/grid.ts:4`), in a 3D
axonometric view. Rooms, halls, outdoor spaces and stairs come from a palette;
entrances, interior doors and double-height rooms from tools; floors are added
as needed. A layout check (42 rules: 15 hard, 21 soft, 6 notes,
`src/core/rules.ts:501`) reports what is wrong.

The flat is then **sent** to a group: a shared store (Netlify function + Blobs)
holding every resident's flat, wishes, messages and votes. A separate repo,
**bottom-up-design** (run from `.claude/bottomup.cmd`), reads the group and
packs the flats into a building. Hand-off format: `dwelling-unit` v1
(`docs/bridge-format.md`).

Both apps share one landing page in `_cowork/design/landing/` (`landing.html`,
`landing.css`), inlined here at build time.

Screen flow: landing → step 01 "Draw your flat" → step 02 "Send it".

## How to run it

Node is at `C:\Program Files\nodejs`; shells opened before its install need it
prepended to `PATH` (the `.claude/*.cmd` launchers do this). Under npm 12,
`allowScripts` in `package.json` lets only esbuild's install script run
(pinned per version; re-approve after an upgrade).

| Command | What it does |
|---|---|
| `npm run dev` | `netlify dev`: app on 8888, Vite behind it on 5173, store at `/api/session/*` |
| `npm run dev:vite` | Vite alone on 5173: the editor works, the store does not |
| `npm run build` | `tsc` then `vite build` into `dist/` |

The browser suite (Playwright) lives in `bottom-up-design/tests/` and drives
this app through `window.__app`. The one check here,
`node scripts/check-flats.mjs`, opens every flat in `public/units/` and
compares each `__app.summary()` with `scripts/check-flats.baseline.json`
(`--update` rewrites it), in about 35 s; run it before and after a change.
It reuses a dev server on 5173 (`CHECK_URL`) or starts Vite itself, and
takes Playwright from `../bottom-up-design/node_modules`.

Dev-only helpers (behind `import.meta.env.DEV`, so none ship):

- `?project=<file>` opens a project at start; a bare name resolves against
  `testflats/` (`src/app/devLoader.ts`).
- `window.__app` (`src/app/devLoader.ts`) for browser tests and scripted
  checks: `ready` (nothing in flight, two frames since the last input or
  finished work), `summary()` (per-floor room counts, doors, entrances; rule
  counts and failed ids; phase, send state, group), `fixCamera("axo"|"plan")`,
  `setAnimations(false)` (CSS, orbit damping, scene tweens via
  `instantMotion`, read in `render.ts`); also `flat`, `flatView`, the camera, plan
  mode, `buildUnit`, `capture`, `capturePreview`, `loadAndCapturePreview`.
- Middleware in `vite.config.ts`: `/__capture` writes a PNG to `captures/`;
  `/__library/save|rename|delete|preview` write the library in `public/units/`.

`?fresh` (not dev-only) first forgets this browser's draft and session.

`scripts/` (run with `node` against a running `npm run dev`): `gen-flat.mjs`
(a flat from a room graph; arithmetic in `flatLayout.ts`), `fill-group.mjs`
(twenty residents into one group; table in `fillGroupTable.mjs`),
`vote-group.mjs` (the twenty vote).

## File map

`src/main.ts` is start-up only: it calls each `src/app/` file's init function
in file-map order (`initDom` ... `initRender`, plus `renderSidebar` and
`resetToExtent`), then forgets on `?fresh`, restores the draft, does the first
refresh of figures and step, shows the landing, and starts the render loop. The
wiring is in `src/app/`, one file per section of the former 2,566-line `main.ts`:

| `src/app/` | Holds |
|---|---|
| `dom.ts` | landing fragment insertion; every element lookup |
| `scene.ts` | three.js scene, `flat` (`Flat`), `flatView` (`FlatView`), `commitHistory` |
| `interaction.ts` | ghost, picker, drag-drop, selection, entrance and door tools |
| `sidebar.ts` | palette and floor tabs (`renderSidebar`) |
| `selectionReadout.ts` | selection line; double-height tool |
| `views.ts` | shortcuts panel, zoom to extent, plan view, bubble diagram, Display card |
| `saveOpenMenu.ts` | top-bar Open menu |
| `compass.ts` | north dial and badge; Cutaway/Seeds/Structure/Interface toggles |
| `preview.ts` | `captureFlatPreview`: a flat's one 800×600 axonometric |
| `validation.ts` | `runCheck` / `clearValidation` |
| `save.ts` | save-column constants; the "More" fold |
| `figures.ts` | figures (area, storeys, glazing, check); empty-state hint |
| `steps.ts` | the two steps (`setStep`) |
| `landing.ts` | landing doors: start, open, start a group, join, start again |
| `session.ts` | who you are, which group; draft and session storage |
| `results.ts` | sending (`runSend`), result lines, file writes, import |
| `library.ts` | unit library browser |
| `devLoader.ts` | `?project=` and `window.__app` |
| `fileDrop.ts` | dropping a `.json` onto the viewport |
| `undo.ts` | `restoreState`, the `History`, Escape and Ctrl+Z/Y |
| `render.ts` | resize handling; `animate` |

Rest of `src/`:

| Folder | Holds |
|---|---|
| `core/` | the model, no DOM and no three.js except `grid.ts` (`gridToWorld` returns a `THREE.Vector3`): grid, modules catalogue, `ModuleStore`, floors (`Floor`), the flat (`Flat`), stairs, doors, entrances, windows, expansion, adjacency graph, rules, project file, unit export, history, draft, flat state, save plan, words |
| `interaction/` | pointer controllers (picker, drag-drop, selection, entrance, door, double height) |
| `scene/` | three.js meshes and views (the flat's scene in `flatView.ts`, a floor's drawing in `floorView.ts`, placed rooms' objects in `roomsView.ts`, rooms, stairs, shells, doors, holes, cutaway, highlights, ghosts); `props/` furnishes rooms from `props/data/*.json` voxel props |
| `ui/` | DOM widgets: palette, bubble-diagram `GraphView`, validation panel, compass dial, drag chrome, toast |
| `library/` | unit library: manifest, ids, naming, browser |
| `session/` | `session.ts` (client calls, session line), `store.ts` (the whole store handler) |

Elsewhere: `netlify/functions/session.mts` (11-line Netlify entry handing
`store.ts` a Blobs store), `public/units/` (committed unit library and
`index.json`), `testflats/` (fixtures), `docs/` (contracts `bridge-format.md`,
`library-format.md`, `store.md`, `words.md`; rules reference HTML/PDF),
`design/` (design-system pages), `_cowork/` (the bridge), `WRITING.md` (how
to write anything here).

Biggest files: `src/core/rules.ts` 1,439 lines, `src/session/store.ts` 1,137,
`src/scene/moduleMesh.ts` 736.

## Data

Source of truth: the project file (`src/core/projectIO.ts:74`), format
`"flat-configurator-project"`, version 1:

```
ProjectFile { format, version, floors: FloorData[], northAngle?, orientationPreference? }
FloorData   { cols, rows, instances: InstanceData[], entrances: EntranceData[], doors: DoorData[] }
InstanceData { type, cx, cz, rotation, mirrored?, doubleHeight? }
EntranceData { cx, cz, side }          DoorData { cx, cz, side, swing? }
```

Optional fields are additive: older files load with defaults, no migration. In
memory a `Floor` (`src/core/floor.ts`) is data only: `grid` (occupancy,
holes), `store` (`ModuleStore` of `ModuleInstance`s, `src/core/store.ts:12`:
`id`, `def`, `origin`, `rotation`, `mirrored`, `doubleHeight`), `entrances`,
`doors`, derived `effectiveCells`, `windowStats`, `windowEdges`, `semiExterior`.
The `Flat` (`src/core/flat.ts`, no three.js) holds the floors, north and
orientation preference and changes them (add, delete, load, north; the derive
pass `syncStairsAndHoles` each store change runs: holes, footprints, stale
doors, windows). Undo, saving, the unit export and `gen-flat.mjs` read it
alone. The `FlatView` (`src/scene/flatView.ts`) follows its `subscribe`: a
view per floor (`viewOf(f)`, `activeView`, `views`), stacking, stair rises,
walls, and the view state (active floor, visibility, dimming, display views).
A `FloorView` (`src/scene/floorView.ts`) draws one floor: the
group (stack offset, visibility, dimming), grid, holes, entrance and door
markers (redrawn on `floor.subscribe`), cluster shells, seed outlines, and
`view.rooms` (`RoomsView`: room objects following `store.subscribe`, told
before `onChange`; `objectOf(id)`).

Derived on every load and change, never saved: cluster shells, expansion, wall
heights, stair holes, windows and french windows, adjacency graph, rules.

Other formats:

- `dwelling-unit` v1 (`src/core/unitExport.ts:127`): per-storey cells, edges
  classed `entrance | glazed | open | blank`, room types, the untouched
  `sourceProject`. Contract: `docs/bridge-format.md`.
- The store (`src/session/store.ts`, contract `docs/store.md`), per group code:
  `{code}/index` (summaries, residents, wishes, messages, rounds, votes, last
  building run), `{code}/flats/{id}` (the `dwelling-unit` text),
  `{code}/flats/{id}.preview` (JPEG, base64). No login: the code is the only key.
- Browser storage: `reconfigure.draft` (the flat as drawn, same string as the
  latest undo snapshot) and `reconfigure.session` (name, group code). Neither
  holds view state.

## Conventions

- Derive, don't store: only the fields above are saved; a loaded project goes
  through the same path as one built by hand (`flat.loadProject`).
- Placement and collision go through a floor's occupancy map (`ModuleStore`)
  and the grid-to-world helpers in `src/core/grid.ts`.
- Every change to placements, entrances, doors or floors calls `commitHistory`
  (`src/app/scene.ts`): it snapshots for undo (`src/core/history.ts`, 20 steps)
  and saves the draft. Undo restores via `restoreState` (`src/app/undo.ts`),
  the same rebuild an import uses.
- View state (camera, active floor, visibility, plan mode, toggles) is never saved.
- Walls are true-height geometry; stairs are the only element scaled to fit.
- Rules are data in `RULES` (`src/core/rules.ts`); room types via `ctx.is.*`,
  never listed by name.
- On-screen words come from `src/core/words.ts` (guide `docs/words.md`); a few
  are still inline in `src/app/selectionReadout.ts`.
- `src/app/` files only define things when loaded; anything done at start-up
  goes in the file's `initX()`, called from `src/main.ts` where it must run.
  Elements and objects made at start-up are `export let`, assigned by the init.
- Each piece of app state has one owner file that alone assigns it (`export
  let`; others read it or call the owner): `undoHistory` (`undo.ts`); `session`
  (`setSession`, `rereadSession`), design number (`session.ts`); `sendState`
  (`sendStateAfterEdit`, `resetSendState`), `saveColorTouched` (`results.ts`);
  `phase`, `complaints` (`figures.ts`); open library entry (`library.ts`).
- LF in git, CRLF on Windows disk (`.gitattributes`). Tests: `../bottom-up-design/tests/`.
- After a `rules.ts` change, regenerate `docs/rules-reference.html` and its PDF
  (`python docs/build-pdf.py ...`).

## The Cowork bridge

Prompts `_cowork/inbox/` → `done/`; reports `outbox/` plus a `LOG.md` row (contract
`.claude/bridge/PROTOCOL.md`); committed with their code, never deleted.

## Known gaps

`PENDING.md`: french windows missing from the unit export; stale test comments.
