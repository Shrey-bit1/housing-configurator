---
id: "0048"
title: A clean repo, a short state file, and main.ts in pieces
source: 0048-a-clean-repo.md (pasted into the session as "0047"; see Deviations)
status: complete
branch: run/0048
commit: 9c55071
completed: 2026-12-11
---

## Summary

The first cleanup run. All 26 GitHub branches other than main were already
merged, and all 26 are deleted. `PENDING.md` now holds the two open items.
`PROJECT_STATE.md` is rewritten from the code at 190 lines (it was 5,294).
CLAUDE.md now says how that file is kept. `src/main.ts` (2,566 lines) is split
into 22 files under `src/app/`, and main.ts keeps a 53-line start-up. Checks
before and after give identical test counts, and loading the same flat in the
browser gives the same 16 values with the old and new main.ts. Nothing is
pushed except the branch deletions, and nothing is merged into main beyond the
two merges you asked for at the start (see Deviations).

## What I did

- Merged `origin/main` (PR #1, A0002) and the unmerged local `run/0047`
  ("A room that knows what it wants") into local `main`, as you chose
  in-session. One conflict, in `_cowork/LOG.md`: both rows were kept, 0047
  before A0002. Merge commits `cebbb7e` and `24b417c`. Then branched
  `run/0048` from there.
- Deleted 26 branches on GitHub (list under Findings). Kept none.
- Created `PENDING.md` (59 lines): 1. the french-window export gap, 2. tests
  and guidelines, with what is weak in the tests (the 2 tests now red on main
  are listed there).
- Rewrote `PROJECT_STATE.md` (190 lines): what the app is, how to run it, the
  file map, data, conventions, the bridge, and known gaps pointing to
  `PENDING.md`. Every fact was read from the code (e.g. 42 rules = 15 hard /
  21 soft / 6 note, counted in `src/core/rules.ts:501-1341`).
- `CLAUDE.md:7-11`: the update rule now says keep it current, at most 200
  lines, replace text rather than add to it, no run history, open problems in
  `PENDING.md`.
- Split `src/main.ts` with a script that cuts at the `// ---- ... ----`
  section headers, exports each top-level name another file uses, and writes
  each file's imports. The new files, with line counts:

  | File | Lines | Section(s) of the old main.ts |
  |---|---|---|
  | `src/main.ts` | 53 | start-up (old lines 2497-2530, 2566) |
  | `src/app/dom.ts` | 60 | the lines before "Scene": constants, landing insertion, element lookups |
  | `src/app/scene.ts` | 46 | Scene, Floors, Undo/redo history |
  | `src/app/interaction.ts` | 168 | Interaction |
  | `src/app/sidebar.ts` | 114 | Sidebar |
  | `src/app/selectionReadout.ts` | 114 | Selection readout (with the double-height tool) |
  | `src/app/views.ts` | 144 | Shortcuts legend, Camera framing, Plan view, Bubble diagram, Display card |
  | `src/app/saveOpenMenu.ts` | 34 | Save / Open menu |
  | `src/app/compass.ts` | 108 | North compass + orientation-aware windows |
  | `src/app/preview.ts` | 108 | One axonometric for every flat |
  | `src/app/validation.ts` | 64 | Layout rules validation |
  | `src/app/save.ts` | 101 | One save, three outputs; "More" |
  | `src/app/figures.ts` | 272 | The flat's own figures |
  | `src/app/steps.ts` | 68 | Two steps, one panel at a time |
  | `src/app/landing.ts` | 253 | The landing |
  | `src/app/session.ts` | 195 | The session |
  | `src/app/results.ts` | 389 | Result lines |
  | `src/app/library.ts` | 89 | Unit library browser |
  | `src/app/devLoader.ts` | 81 | Dev-only `?project=` loader |
  | `src/app/fileDrop.ts` | 39 | (no section; see Findings) |
  | `src/app/undo.ts` | 122 | Undo / redo (history) |
  | `src/app/render.ts` | 48 | Resize handling, Render loop |
  | `src/app/state.ts` | 21 | new: `appState` |

- `src/chromeWiring.test.ts:2,27-28,114`: the test reads source text, so it
  now reads `main.ts` plus every file in `src/app/`, and its one expected line
  says `appState.session` where it said `session`. The assertions are
  otherwise unchanged.

## Findings

- Deleted branches (26): `claude/project-thread-u7y6wc`, `elastic-rooms`,
  `run/0018` to `run/0029` (12), `run/0034` to `run/0037` (4), `run/0039` to
  `run/0046` (8). Each was checked with `git merge-base --is-ancestor <b>
  origin/main` first.
- Assumption 1 held: all 26 remote branches were merged. But there was an
  unmerged LOCAL branch, `run/0047`, holding a finished run with the same
  number.
- Assumption 2 held: `it.fails` at `src/core/unitExport.slow.test.ts:194`.
  Its comment cites `unitExport.ts:311`; the line is now 344
  (`PENDING.md` item 1 says so).
- Assumption 3 did not hold. On the merged base, before any change of mine:
  fast 540 tests, 538 pass, **2 fail**; slow 59 pass + 1 expected fail. The 2
  fails are `src/landingShared.test.ts:80` and `:90`. Commit `70a21c9`
  (local main, never pushed) gave the landing's intro paragraph `data-for`,
  and the test's door-finder (`landingShared.test.ts:70`) matches any `<p>`
  with `data-for`. The page is right; the test is too loose. Left as is,
  because this run does not change tests.
- Assumption 4 held: no written test guidelines exist.
- Did not fit a section: old lines 2349-2383, dropping a `.json` onto the
  viewport. They sat under "Dev-only `?project=` loader" but are not dev-only
  and not gated, so they became `src/app/fileDrop.ts`. Old lines 2497-2530
  (forget on `?fresh`, restore the draft, first refresh, show the landing)
  sat under "Resize handling" and are the start-up, so they stayed in
  main.ts.
- Shared variables: 7 of main.ts's 20 top-level `let`s are assigned from more
  than one file: `history`, `designNumber`, `sendState`, `complaints`,
  `saveColorTouched`, `session`, `openLibraryUnitId`. They live on `appState`,
  which is 76 references across 10 files.
- Weak spots in the tests (details in `PENDING.md` item 2): undo has no test
  at all; no test imports any file in `src/interaction/` (6),
  `src/scene/` (12), `src/ui/` (6) or `src/app/` (22); 3 test files check
  source text (49 `toContain` checks), and one of them had to change for
  this pure move.

## Evidence

- Base counts: `npm test` → `Tests 2 failed | 538 passed (540)`;
  `npm run test:slow` → `Tests 59 passed | 1 expected fail (60)`, run on the
  merged base before the split.
- After the split, at 9c55071:
  1. `npx tsc --noEmit` clean; `npm run build` clean (`built in 11.17s`; the
     only warning is the chunk-size note about the bundled three.js).
  2. `npm test` → `Tests 2 failed | 538 passed (540)`, the same 2 tests;
     `npm run test:slow` → `59 passed | 1 expected fail (60)`.
  3. `wc -l PROJECT_STATE.md` → 190.
- Browser A/B, Vite on 5173: load `?project=flat-1-two-storey.json`, then
  read 2 floors, 65 rooms, figures (126 m², 2 storeys, 7.2 glazing,
  "1 thing to fix"); enter and leave plan view; open the check sheet; add a
  floor 2 → 3, undo → 2, redo → 3; switch step to send and back. The same
  script gave identical output with the old main.ts swapped back in. No
  console errors with either. A bare reload restored the draft through
  main.ts's start-up.
- `npm run dev` (Netlify dev) did not come up in this session: nothing
  listened on 8888 after about 20 s, and its log stopped at `netlify dev`.
  So the store-backed paths (send, join a group) were **not** exercised in
  the browser. They are covered only by `tsc` and the unchanged tests.

## Artifacts produced

- `PENDING.md`, `PROJECT_STATE.md`, `src/app/*.ts`.
- `_cowork/done/0048-a-clean-repo.md`: the pasted prompt, with a note on the
  renumbering.

## Decisions and rationale

- **appState instead of a strict "no new names".** An ES module cannot assign
  an imported variable, so a pure move of the 7 shared variables was only
  possible by keeping every section that writes them in one file, about
  1,100 lines (estimated). You chose a small shared state object instead.
  Each variable still gets its first value at the line where main.ts
  declared it, so the timing is unchanged.
- **The import chain.** Splitting changes when top-level code runs, because
  ES modules evaluate depth-first and a call between sections becomes an
  import that can pull a later file in first. Each file in `src/app/`
  therefore imports the previous one as its first line, and main.ts imports
  the last. That evaluates the files' code in the old top-to-bottom order.
  `PROJECT_STATE.md` (Conventions) records this, so a new file goes into the
  chain on purpose.
- Small adjacent sections were joined into one file where they concern the
  same thing (`views.ts`, `save.ts`, `render.ts`), rather than files of 3-15
  lines.

## Deviations from the prompt

- **Run number 0048, not 0047.** 0047 was already "A room that knows what it
  wants" (report and LOG row present, branch `run/0047` local and unmerged).
  You chose to merge it first and run this as 0048.
- **Local main was changed.** It had split from GitHub main: 1 unpushed
  commit locally (`70a21c9`) and PR #1 only on GitHub. As you chose, both are
  merged into local main, then `run/0047` on top. Nothing was pushed. The
  prompt said to leave local branches alone; this was your call in-session.
- **One test file edited**, `src/chromeWiring.test.ts`, only where it reads
  its source text (see What I did). Without that edit the split cannot keep
  the counts the same.
- `local-backup-9dec/` does not exist in this checkout, so there was nothing
  to leave alone.
- One ordering change: `lastFrameMs` (`src/app/render.ts`) now starts before
  the start-up block instead of after it, so the first frame's delta covers
  the start-up time. It is clamped to 0.1 s (`src/app/render.ts:27`)
  and nothing is animating on the first frame.

## Blocked / did not do

- Did not push or merge `run/0048`, as asked.
- Did not fix the 2 red tests or the stale line number in the
  `unitExport.slow.test.ts` comment: this run leaves tests alone.

## Open questions for you

None.

## Suggested next prompt

The second cleanup run, as planned: separate the flat's data from the 3D
drawing. Start from `src/app/scene.ts` and `src/core/floorManager.ts`
(1,014 lines), which today owns both the model and its meshes. Return the
same three checks, plus the browser A/B used here.
