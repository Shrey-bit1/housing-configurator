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
- Measured (by a test removed in run 0049): a 5-cell corridor
  against a balcony builds 3 french edges, exports 0. Check the fix in the
  browser suite (`bottom-up-design/tests/`).

## 2. No tests until the browser suite lands

Run 0049 removed every Vitest test (28 files) and Vitest. The Playwright suite
and its guidelines (`bottom-up-design/tests/README.md`) come next run, in the
other repo. Until then `tsc` and `npm run build` are the only automatic checks;
undo is checked by hand.
- 28 comment lines in 22 files still cite removed tests
  (`grep -rn "\.test\.ts\|vitest\|store-roundtrip" src scripts`); reword
  when each file is next touched.
