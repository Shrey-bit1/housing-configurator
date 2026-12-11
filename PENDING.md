# Pending

Open items only. Delete one when done; `_cowork/outbox/` keeps the history.

## 1. French windows are missing from the unit export

Glass onto a balcony (a french window) is built in 3D but never written to the
`dwelling-unit` export.

- Cause: `src/core/unitExport.ts:344` lists the envelope with
  `exteriorEdges(cells, occupied, floor.isOutside)`, which skips edges whose
  neighbour is occupied (`src/core/exteriorEdges.ts:131`). A balcony cell is
  occupied, so the `glazed` class `glazedKeys` (`unitExport.ts:305`) holds for
  that edge is never used.
- Measured: a 5-cell corridor against a balcony builds 3 french edges, exports
  0 (`src/core/unitExport.slow.test.ts:210`).
- Marked `it.fails` at `unitExport.slow.test.ts:194`; the fix turns it red,
  so delete the `.fails` then. Its comment still cites `unitExport.ts:311`
  (now 344).

## 2. Better tests, and written guidelines for them

Weak now (counted 2026-12-11: fast suite 540 tests in 24 files, 22 in `src/`
and 2 in `scripts/`; slow suite 60 tests in 4 files):

- **Undo is untested.** CLAUDE.md requires every mutating action to be
  verified undoable, but no test mentions `commitHistory` or imports
  `src/core/history.ts`; it is checked by hand in the browser.
- **The editor is untested.** No test imports any file in `src/interaction/`
  (6), `src/scene/` (12), `src/ui/` (6) or `src/app/` (22). Vitest has no DOM
  (no jsdom), so wiring can only be checked as source text.
- **Source-text tests.** `src/chromeWiring.test.ts`, `src/landingShared.test.ts`
  and `src/core/words.test.ts` match strings in `.ts`/`.html`/`.css` (49
  `toContain` checks). They break on renames and moves with no behaviour
  change; run 0048's `main.ts` split had to edit `chromeWiring.test.ts`.
- **Red on main.** Commit 70a21c9 gave the landing intro `data-for`; the
  door-finder at `src/landingShared.test.ts:70` matches any `<p>` with
  `data-for`, so `:80` and `:90` fail. The page is right; the test is loose.
- Uneven size: `src/session/store.test.ts` has 96 `it` blocks,
  `src/core/libraryRoundTrip.slow.test.ts` has 1.

The guidelines (not written yet) should cover:

- When a change needs a test, and which suite (fast, or `*.slow.test.ts`,
  which loads three.js).
- Testing a mutating action's undo without a browser, so `npm test` checks
  the CLAUDE.md rule.
- When a source-text test is acceptable, and keeping it robust to moves
  (match behaviour, not paths or variable names).
- Recording a known defect (`it.fails` beside a test that measures it as a
  number), removed in the same change as the fix.
- Green suite before a merge, and what to do with a red test found on main.
