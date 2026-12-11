# PROJECT_STATE.md

The current state of this repo, for anyone (or any agent) starting work here.
It describes what is true now. It holds no run history: the bridge reports in
`_cowork/outbox/` keep that, and git keeps the older, longer versions of this
file. Open problems are in `PENDING.md`.

## What the app is

**(Re)Configure**, the flat app: a browser tool in which one resident draws
the flat they want to live in, on a 0.6 m grid (`CELL_SIZE`, `src/core/grid.ts:4`),
in a 3D axonometric view. Rooms, halls, outdoor spaces and stairs are placed
from a palette; entrances, interior doors and double-height rooms are added
with tools; floors are added as needed. A layout check (42 rules: 15 hard,
21 soft, 6 notes, `src/core/rules.ts:501`) reports what is wrong.

The flat is then **sent** to a group: a shared store (Netlify function +
Blobs) that holds every resident's flat, their wishes, messages and votes.
A second app, **bottom-up-design** (a separate repo, run from
`.claude/bottomup.cmd`), reads the group and packs the flats into a building.
The hand-off format is `dwelling-unit` v1 (`docs/bridge-format.md`).

Both apps share one landing page, kept in `_cowork/design/landing/`
(`landing.html`, `landing.css`) and inlined into this app at build time.

Screen flow: landing → step 01 "Draw your flat" → step 02 "Send it".

## How to run it

Node is at `C:\Program Files\nodejs`; shells opened before it was installed
need it prepended to `PATH` (the `.claude/*.cmd` launchers do this).

| Command | What it does |
|---|---|
| `npm run dev` | `netlify dev`: the app on port 8888, Vite behind it on 5173, and the store at `/api/session/*` |
| `npm run dev:vite` | Vite alone on 5173: the editor works; anything that talks to the store does not |
| `npm run build` | `tsc` then `vite build` into `dist/` |
| `npm test` | the fast suite (Vitest, no DOM, no three.js render layer) |
| `npm run test:slow` | `*.slow.test.ts` only (`vitest.slow.config.ts`); load three.js |

Dev-only helpers, all behind `import.meta.env.DEV` so none ship:

- `?project=<file>` opens a project at start; a bare name resolves against
  `testflats/` (`src/app/devLoader.ts`).
- `window.__app` exposes `floors`, the camera, plan mode, `buildUnit`,
  `capture` and `capturePreview` for scripted checks (`src/app/devLoader.ts`).
- Vite middleware in `vite.config.ts`: `/__capture` writes a PNG to
  `captures/`; `/__library/save|rename|delete|preview` write the unit
  library in `public/units/`.
- `?fresh` (not dev-only) forgets this browser's draft and session first.

Scripts in `scripts/` (run with `node`, against a running `npm run dev`):
`gen-flat.mjs` (a flat from a room graph, arithmetic in `flatLayout.ts`),
`fill-group.mjs` (twenty residents into one group, table in
`fillGroupTable.mjs`), `vote-group.mjs` (the twenty vote),
`store-roundtrip.mjs` (the store's calls end to end).

## File map

`src/main.ts` holds the start-up only: forget on `?fresh`, restore the draft,
first refresh of the figures and step, show the landing, start the render
loop. The rest of the app's wiring is in `src/app/`, one file per section of
what used to be one 2,566-line `main.ts`:

| `src/app/` | Holds |
|---|---|
| `dom.ts` | the landing fragment insertion and every element lookup the app uses |
| `scene.ts` | the three.js scene, the `FloorManager`, and `commitHistory` |
| `interaction.ts` | ghost, picker, drag-drop, selection, entrance and door tools |
| `sidebar.ts` | the palette and floor tabs (`renderSidebar`) |
| `selectionReadout.ts` | the selection line and the double-height tool |
| `views.ts` | shortcuts panel, zoom to extent, plan view, bubble diagram, Display card |
| `saveOpenMenu.ts` | the Open menu in the top bar |
| `compass.ts` | north dial and badge, Cutaway/Seeds/Structure/Interface toggles |
| `preview.ts` | `captureFlatPreview`: the one 800×600 axonometric of a flat |
| `validation.ts` | `runCheck` / `clearValidation` |
| `save.ts` | save-column constants and the "More" fold |
| `figures.ts` | the flat's figures (area, storeys, glazing, check) and the empty-state hint |
| `steps.ts` | the two steps (`setStep`) |
| `landing.ts` | the landing's doors: start, open, start a group, join, start again |
| `session.ts` | who you are and which group; draft and session storage |
| `results.ts` | sending (`runSend`), the result lines, file writes, import |
| `library.ts` | the unit library browser |
| `devLoader.ts` | `?project=` and `window.__app` |
| `fileDrop.ts` | dropping a `.json` onto the viewport |
| `undo.ts` | `restoreState`, the `History`, the Escape and Ctrl+Z/Y keys |
| `render.ts` | resize handling and `animate` |
| `state.ts` | `appState`: the 7 variables more than one file assigns |

The rest of `src/`:

| Folder | Holds |
|---|---|
| `core/` | the model, with no DOM: grid, modules catalogue, `ModuleStore`, floors, stairs, doors, entrances, windows, expansion, adjacency graph, rules, project file, unit export, history, draft, flat state, save plan, words |
| `interaction/` | pointer controllers (picker, drag-drop, selection, entrance, door, double height) |
| `scene/` | three.js meshes and views (rooms, stairs, shells, doors, holes, cutaway, highlights, ghosts); `props/` furnishes rooms from `props/data/*.json` voxel props |
| `ui/` | DOM widgets: palette, bubble-diagram `GraphView`, validation panel, compass dial, drag chrome, toast |
| `library/` | unit library: manifest, ids, naming, the browser |
| `session/` | `session.ts` (client calls and the session line), `store.ts` (the whole store handler) |

Elsewhere: `netlify/functions/session.mts` (the 11-line Netlify entry that hands
`store.ts` a Blobs store), `public/units/` (the committed unit library and its
`index.json`), `testflats/` (fixtures), `docs/` (format contracts:
`bridge-format.md`, `library-format.md`, `store.md`, `words.md`; the rules
reference HTML/PDF), `design/` (design-system pages), `_cowork/` (the bridge,
below), `WRITING.md` (how to write anything here).

Biggest files: `src/core/rules.ts` 1,439 lines, `src/session/store.ts` 1,137,
`src/core/floorManager.ts` 1,014.

## Data

Source of truth is the project file (`src/core/projectIO.ts:74`), format
`"flat-configurator-project"`, version 1:

```
ProjectFile { format, version, floors: FloorData[], northAngle?, orientationPreference? }
FloorData   { cols, rows, instances: InstanceData[], entrances: EntranceData[], doors: DoorData[] }
InstanceData { type, cx, cz, rotation, mirrored?, doubleHeight? }
EntranceData { cx, cz, side }          DoorData { cx, cz, side, swing? }
```

Optional fields are additive: older files load with defaults and no
migration. In memory every placed room, module and stair is a
`ModuleInstance` (`src/core/store.ts:12`: `id`, `def`, `origin`, `rotation`,
`mirrored`, `doubleHeight`, `group`), owned by a floor's `ModuleStore`.

Derived on every load and change, never stored: cluster shells, elastic
expansion, wall heights, stair holes, windows and french windows, the
adjacency graph, rule results.

Other formats:

- `dwelling-unit` v1 (`src/core/unitExport.ts:127`): per-storey cells and
  edges classed `entrance | glazed | open | blank`, room types, and the
  untouched `sourceProject`. Contract in `docs/bridge-format.md`.
- The store (`src/session/store.ts`, contract `docs/store.md`): per group
  code, `{code}/index` (summaries, residents, wishes, messages, rounds,
  votes, last building run), `{code}/flats/{id}` (the `dwelling-unit` text)
  and `{code}/flats/{id}.preview` (JPEG, base64). No login: the group code
  is the only key.
- Browser storage: `reconfigure.draft` (the flat as you draw, the same string
  as the latest undo snapshot) and `reconfigure.session` (name and group code).
  View state is in neither.

## Conventions

- Derive, don't store: only the fields above are saved; everything else is
  rebuilt from them, and a loaded project goes through the same code path as
  one built by hand (`floors.loadProject`).
- All placement and collision go through a floor's shared occupancy map
  (`ModuleStore`) and the grid-to-world helpers in `src/core/grid.ts`.
- Every action that changes placements, entrances, doors or floors calls
  `commitHistory` (`src/app/scene.ts`). It snapshots the project for undo
  (`src/core/history.ts`, 20 steps) and saves the draft. Undo restores
  through `restoreState` (`src/app/undo.ts`), the same rebuild an import uses.
- View state (camera, active floor, floor visibility, plan mode, the display
  toggles) is never saved.
- Walls are true-height geometry; stairs are the only element scaled to fit.
- Rules are data in `RULES` (`src/core/rules.ts`); room types are referenced
  through `ctx.is.*`, never by listing type names.
- Words on screen come from `src/core/words.ts` (guide: `docs/words.md`).
  A few are still written inline in `src/app/` (`selectionReadout.ts`).
- `src/app/` start-up order: each file's first import is the file before it
  (`import "./dom"` in `scene.ts`, and so on), and `main.ts` imports the last
  one, `render.ts`. So the files' top-level code runs in the order listed in
  the file map. A new file goes into that chain at the point where its code
  must run.
- A variable assigned from more than one file lives on `appState`
  (`src/app/state.ts`), because an import cannot be assigned to. Anything
  else stays a plain `let` in its own file.
- Line endings: LF in git, CRLF on disk on Windows, set by `.gitattributes`.
- Tests: the fast suite must stay fast, so anything that loads three.js goes
  in a `*.slow.test.ts`. A known defect is marked with `it.fails` beside a
  test that measures it.
- After a change to `rules.ts`, regenerate `docs/rules-reference.html` and
  its PDF (`python docs/build-pdf.py ...`).

## The Cowork bridge

Prompts arrive in `_cowork/inbox/` and move to `_cowork/done/`; reports go to
`_cowork/outbox/` with a row in `_cowork/LOG.md`. The contract is
`.claude/bridge/PROTOCOL.md`. Reports and prompts are committed with the code
they describe and never deleted.

## Known gaps

See `PENDING.md`. In short: french windows are missing from the unit export;
the tests are thin around the editor and undo, have no written guidelines,
and 2 fast tests are red on main.
