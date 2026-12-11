---
id: "0047"
title: A clean repo, a short state file, and main.ts in pieces
created: 2026-12-11
---

<!--
Saved by Claude Code as pasted, with this note as the only addition. The id
0047 was already taken by "A room that knows what it wants" (2026-09-09), so
this ran as 0048 on branch run/0048 instead. See
_cowork/outbox/0048-a-clean-repo.report.md.
-->

## Context

This is the first of two cleanup runs on the flat app. This run only moves,
rewrites and deletes; the app must behave exactly as it does on main now.
The second run (later, its own prompt) will separate the flat's data from the
3D drawing, so this run must not start that.

This prompt was pasted into the session, not queued. Save a copy of it as
`_cowork/done/0047-a-clean-repo.md` so the record stays complete.

## Assumptions

Check rather than trust, contradict rather than work around.

1. Every remote branch except main is already merged into main.
2. The French-window export gap is already marked as a known defect with
   `it.fails` in `src/core/unitExport.slow.test.ts`.
3. The fast suite has 534 tests, all passing; the slow suite has 59 passing
   and 1 expected fail.
4. The repo has no written guidelines for tests. The only rule is the line in
   CLAUDE.md that every new mutating action must be verified undoable.

## Task

1. Branches. Delete every branch on GitHub whose tip is already in main.
   Keep any branch that is not, and name it in the report.
2. Pending list. Create `PENDING.md` at the repo root with only real open
   items. Leave the tests as they are in this run.
   - Number one: the French-window export gap.
   - Number two: better tests, and written guidelines for them. Say in a few
     lines what is weak in the current tests (from reading them, with
     numbers) and what the guidelines should cover. Do not write the
     guidelines in this run.
3. PROJECT_STATE.md. Rewrite it to show the current state only, at most 200
   lines. No run history: the reports in `_cowork` keep that, and git keeps
   the old file. Cover what the app is, how to run it, the file map, the data
   structure, the conventions, and the known gaps (pointing to PENDING.md).
   Read every fact from the code, not from the old file.
4. CLAUDE.md. Replace the rule about updating PROJECT_STATE.md: keep it
   current, at most 200 lines, replace text instead of adding to it, and
   never write run history into it.
5. main.ts. Split it into files by its existing sections. main.ts keeps only
   the start-up. Move code only: no behaviour change and no new names for
   things.

## Constraints

- Work on a new branch `run/0047` from main. Do not merge it and do not push
  it until I say so. Deleting the merged branches on GitHub is the one push
  this run makes.
- Keep the demo-only scripts and docs.
- Leave `captures/`, `local-backup-9dec/` and the local branches alone.

## What I need back

Checks, each with its number:
- `tsc` and `npm run build` are clean.
- `npm test` and `npm run test:slow` give the same counts as before.
- `wc -l PROJECT_STATE.md` is 200 or less.

The usual bridge report (0047) with its LOG row. In it, list the deleted
branches, the new files from main.ts with their line counts, and anything in
main.ts that did not fit a section.
