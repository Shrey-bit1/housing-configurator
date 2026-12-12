---
id: "0050"
title: The rules, and one check for every run
source: 0050-the-rules-and-one-check.md
status: complete
branch: data-split
commit: 5f43976
completed: 2026-12-12
---

## Summary

The branch `data-split` was created from main (`ce29cb7`). CLAUDE.md now has the section "How state and start-up work", word for word. `node scripts/check-flats.mjs` loads all 31 flats in `public/units/` and compares each `window.__app.summary()` with a baseline recorded on the current code (`scripts/check-flats.baseline.json`). A compare run takes 34.3 s and passes against that baseline. App code is unchanged. `.claude/skills/next/SKILL.md` was not committed (see Deviations).

## What I did

- `git switch -c data-split` from main at `ce29cb7`. Not merged, not pushed.
- `CLAUDE.md:20-36`: added the "How state and start-up work" section after "After completing any feature or bug fix", word for word.
- Created `scripts/check-flats.mjs` (120 lines). It reads `public/units/index.json` (31 units), then for each unit opens `/?fresh&project=/__check/<file>`. The browser serves that address with the unit's `sourceProject`, so the flat loads through `readAndImport` (`src/app/results.ts:369`), the same import that `?project=` and the Open button use. The script waits on `__app.ready`, stores `summary()` minus its `ready` field, and then compares with the baseline or writes it (`--update`). It prints `DIFF <file>` with both values for each flat that changed, and exits 1 on any difference. It also prints console errors and page errors, but they are not part of the baseline.
- Created `scripts/check-flats.baseline.json` (1,066 lines, 31 entries keyed by file name) on the code at `ce29cb7` plus the changes above, which are docs and the script only.
- `PROJECT_STATE.md:36-43`: the "No tests in this repo" paragraph now describes the suite and this check. `PROJECT_STATE.md` Known gaps and `PENDING.md` item 2 were reworded, because the browser suite now exists. The leftover comments that cite removed tests are still listed there.
- Commit `5f43976`: the code and docs. Nothing in it changes behaviour.

## Findings

- Baseline totals over 31 flats: 0 hard failures. Soft failures run from 1 to 7 per flat (7 is `unit-31.json`) and notes from 1 to 3. 9 flats have 2 storeys. Every flat loads with `phase: "ready"` and `send: "never"`.
- Under software WebGL (SwiftShader, the browser suite's setting) the app draws 2 frames a second. Measured in a probe on `flat-1-two-storey.json`: each load took 4–11 s, and the whole check took 263.6 s. On the machine's GPU the app draws 60.5 frames a second, a load takes about 1.4 s, and the whole check takes 34.3 s. The summary holds counts, not pixels, so the check uses the GPU by default (`CHECK_SOFTWARE_GL=1` switches back to SwiftShader). The baseline was written under SwiftShader and matched exactly on the GPU (0 of 31 differ), so the result does not depend on the renderer.
- These measurements may bear on the speed decision. The 2.5 frames a second that run 0098 measured is close to the 2 frames a second measured here under SwiftShader. On a real GPU the same build runs at 60.5 frames a second at 480×300 in headless Chrome. Not measured at full window size.
- No console errors or page errors appeared in the 3 full runs.

## Evidence

- `node scripts/check-flats.mjs --update` (SwiftShader, 1280×800): `baseline written: 31 flats, 263.6 s`.
- `node scripts/check-flats.mjs` (SwiftShader, 480×300): `PASS 31 flats, 0 differ, 253.1 s`. The smaller viewport made no real difference.
- `node scripts/check-flats.mjs` (GPU, 480×300, the committed setting): `PASS 31 flats, 0 differ, 34.3 s`.
- Frame-rate probe (scratchpad script, not committed): SwiftShader `{dom: 1547, app: 4402, fps: 2}`; GPU `{dom: 305, app: 1324, fps: 60.5}`, in ms.
- All runs went against a dev server started with the app's own preview launcher (`.claude/launch.json` "dev", i.e. `npm run dev`, Vite on 5173), which was stopped afterwards.
- `npx tsc --noEmit`: clean (exit 0). `npm run build`: built in 6.57 s, with only the existing warning about chunks over 500 kB.

## Artifacts produced

- `scripts/check-flats.mjs`: the check.
- `scripts/check-flats.baseline.json`: the baseline, one summary per flat.

## Decisions and rationale

- The check is a standalone script in this repo, not a spec in `../bottom-up-design/tests/`. The next five runs are in this repo and need one command with a one-line verdict. It reuses that repo's Playwright install (`PLAYWRIGHT_FROM` points elsewhere) rather than adding a dependency here.
- Library files are `dwelling-unit` exports, which `?project=` cannot open directly. The script serves their `sourceProject` through a Playwright route rather than adding an app path for it, so no app code changed.
- With no server on `CHECK_URL` (default `http://localhost:5173`), the script starts Vite in-process (`vite.createServer`) and closes it at the end. This path was **not exercised** in this run (see Blocked).
- One browser page is used for all flats, with `?fresh` on each load, so no draft carries over. A confirm dialog is dismissed, so if a load unexpectedly tried to replace a flat, the check would fail rather than replace it.

## Deviations from the prompt

- Task 4 (commit `.claude/skills/next/SKILL.md`) was not done. The `/next all` orchestrator told this run explicitly not to touch, stage or commit that file. It stays modified and uncommitted in the working tree.
- The check uses the GPU, not the browser suite's SwiftShader, for the 7.7× speed difference measured above. SwiftShader is still available through an environment variable.

## Blocked / did not do

- I did not test the script's "start Vite itself" path, because this run was told not to start dev servers from the shell. A run that has no server up will be the first to use it. If it fails, start `npm run dev:vite` first; the script then reuses that server.

## Open questions for you

- The speed decision after 0055: SwiftShader runs at 2 frames a second and this Mac's GPU at 60.5 for the same build. Is the target the residents' real hardware, or the software-GL number from run 0098? The two give very different answers about whether the flat app needs speed work.

## Suggested next prompt

Run 0051 as queued. Before the change and after each of its commits, run `node scripts/check-flats.mjs` (with `npm run dev` or `npm run dev:vite` up). The report gives the PASS line for each commit.
