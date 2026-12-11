# Pending

Open items only. When one is done, delete it here; the bridge reports in
`_cowork/outbox/` keep the history.

## 1. French windows are missing from the unit export

A room's glass onto a balcony (a french window) is built in the 3D model but
never written to the `dwelling-unit` export.

- Cause: `src/core/unitExport.ts:344` lists the envelope with
  `exteriorEdges(cells, occupied, floor.isOutside)`, which skips every edge whose
  neighbour cell is occupied (`src/core/exteriorEdges.ts:131`). A balcony cell
  is occupied, so a french-window edge never enters the list, and the `glazed`
  class that `glazedKeys` (`unitExport.ts:305`) holds for it is never used.
- Measured: a 5-cell corridor against a balcony builds 3 french edges and
  exports 0 of them (`src/core/unitExport.slow.test.ts:210`).
- Marked as a known defect with `it.fails` at `unitExport.slow.test.ts:194`.
  When the export is fixed, that test turns red: delete the `.fails` then.
- The comment above that test still cites `unitExport.ts:311`; the line is
  now 344.

## 2. Better tests, and written guidelines for them

What is weak now (counted on 2026-12-11: fast suite 540 tests in 24 files,
22 in `src/` and 2 in `scripts/`; slow suite 60 tests in 4 files):

- **Undo has no test.** CLAUDE.md requires every mutating action to be
  verified undoable, but no test file mentions `commitHistory` or imports
  `src/core/history.ts`. Today that check is done by hand in the browser.
- **The editor is untested.** No test imports any of the 6 files in
  `src/interaction/`, the 12 in `src/scene/`, the 6 in `src/ui/`, or the 22 in
  `src/app/`. Vitest runs
  without a DOM (no jsdom), so wiring can only be checked as source text.
- **Some tests read source text.** `src/chromeWiring.test.ts`,
  `src/landingShared.test.ts` and `src/core/words.test.ts` read `.ts`/`.html`/
  `.css` files and match strings (49 `toContain` checks between them). They
  break when code is renamed or moved without any change in behaviour: run
  0048's split of `main.ts` had to edit `chromeWiring.test.ts` for this reason.
- **A test is red on main now.** Commit 70a21c9 gave the landing's intro
  paragraph `data-for`, and the door-finder in `src/landingShared.test.ts:70`
  matches any `<p>` with `data-for`, so 2 tests fail
  (`landingShared.test.ts:80` and `:90`). The page is right; the test is too
  loose.
- Test size is uneven: `src/session/store.test.ts` has 96 `it` blocks, and
  `src/core/libraryRoundTrip.slow.test.ts` has 1.

What the guidelines should cover (not written yet):

- When a change needs a test, and in which suite (fast vs `*.slow.test.ts`,
  which loads three.js).
- How to test a mutating action's undo without a browser, so the CLAUDE.md
  rule can be checked by `npm test`.
- When a source-text test is acceptable and how to keep it from breaking
  when code moves (match behaviour, not file paths or variable names).
- How a known defect is recorded (`it.fails` beside a test that measures it
  as a number), and that it is removed in the same change as the fix.
- That the suite is green before a merge, and what to do with a red test
  found on main.
