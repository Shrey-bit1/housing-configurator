---
id: "A0002"
title: The unit export carries the plain room name
source: ad-hoc
status: complete
branch: claude/project-thread-u7y6wc
commit: 46831f7
completed: 2026-12-07
---

## Summary

The unit file sent to the building app named rooms the catalogue way ("Bedroom — Small") while every screen in the flat app says "Small bedroom". Each entry of the export's `roomTypes` legend now carries both: `name` (the stored key, unchanged) and a new `displayName` (the words on screen). The room-name table is now documented for the building app in `docs/bridge-format.md`. The branch is committed locally and not pushed.

## What I did

- `src/core/unitExport.ts:12` imports `roomName` from `src/core/words.ts`.
- `src/core/unitExport.ts:50-63` adds the `displayName` field and its doc comment to `UnitRoomType`, and says in a comment that `name` is the key.
- `src/core/unitExport.ts:246` builds each legend entry as `{ id, name: def.name, displayName: roomName(def.name), color }`.
- `src/core/words.test.ts:388-398` turns the run-0043 guard "never reaches a file" into "never replaces the stored name in a file". It still requires `name: def.name` and forbids ` name: roomName`, and it now requires `displayName: roomName(def.name)`. The adjacency-graph half of the guard is unchanged.
- `src/core/libraryRoundTrip.slow.test.ts:72-80` compares the rebuilt legend with the stored seed legend without `displayName`, then checks every rebuilt `displayName` equals `roomName(name)`, and pins `bedroom_small` to "Bedroom — Small" / "Small bedroom".
- `docs/bridge-format.md:42` and `:237` add `displayName` to the shape. A new subsection, "Room names: `name` is the key, `displayName` is what a person reads" (`docs/bridge-format.md:256`), holds a 20-row table (id, stored name, display name) and the 2 group-label rows (Circulation → Hall, Outdoor → Outdoor space).
- `src/core/words.ts` (comment above `ROOM_NAMES`), `_cowork/design/room-names.md:19-27` and `PROJECT_STATE.md:5152` record the change.

## Findings

- The request ("align the export with the display wording") contradicted a settled rule in `_cowork/design/room-names.md:19`, "Never write a display name into a file". The reason for that rule was that `name` is a key every flat in a group already carries. Adding `displayName` beside it keeps that reason intact, so I amended the rule rather than broke it. The rule now reads "Never write a display name in place of a stored one".
- The format stays at `"version": 1`. The field is additive. A reader that ignores it sees exactly the same file as before.
- None of the 63 committed unit files in `public/units/` were rewritten. They lack `displayName`, and a reader falls back to `name` or its own copy of the table.

## Evidence

- `npx tsc --noEmit`: clean.
- `npm run build`: built in 5.83 s, with only the existing chunk-size warning.
- `npx vitest run`: 24 files, 534 tests passed.
- `npm run test:slow`: 4 files, 59 passed and 1 expected fail. That fail is the known French-window export gap and predates this work.
- I generated the table in `docs/bridge-format.md` by running `roomName()` over `MODULE_DEFS` in a throwaway vitest file, which I then deleted. I did not type it by hand.
- `npm ci` refused because `package-lock.json` is out of sync with `package.json` (for example, `@netlify/blobs@10.7.13` is missing from the lock). I used `npm install` and then reverted the lock file, so the lock file is not part of this commit.

## Artifacts produced

- `docs/bridge-format.md`, the "Room names" subsection.

## Decisions and rationale

- I added a new field instead of renaming `name`. Renaming would break every flat already in a group, and the building app would have to match old and new names.
- I named the field `displayName` instead of `label`, because `label` is already the word for graph-node labels in `src/core/adjacencyGraph.ts`.
- The seed files were left untouched because they are the library record. The round-trip test now ignores the new field for them.

## Blocked / did not do

- Not pushed and no PR opened. I'm waiting for Shrey's go-ahead.
- The building app (`bottom-up-design`) is not reachable from here, so its importer has not been changed to read `displayName`.

## Open questions for you

1. Should the building app read `displayName`, keep its own copy of the table, or do both? I recommend both: read `displayName` first, then fall back to the table, then to `name`.

## Suggested next prompt

In bottom-up-design, make `bridgeImport.ts` read `roomTypes[].displayName` and show it on the group screen and the vote cards. Fall back to a local copy of the table in `docs/bridge-format.md` ("Room names"), and then to `name`. Key every lookup on `id` or `name`, never on `displayName`.
