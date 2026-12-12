---
id: "0050"
title: The rules, and one check for every run
created: 2026-12-12
---

## Context

Six runs, 0050 to 0055, separate the flat's data from its 3D drawing, the way
building app runs 0088 to 0096 did. I queue them together and run them with
`/next all`, so each starts from the commit of the one before. Afterwards I
re-run the browser tests and decide about speed (run 0098 in the building app
measured the flat app at 2.5 frames a second).

`.claude/skills/next/SKILL.md` was edited for `/next all` and is not committed.

## Task

1. Create the branch `data-split` from main. All six runs work there.
2. Add this section to CLAUDE.md, after "After completing any feature or bug
   fix", word for word:

   ## How state and start-up work

   - Each piece of state has one owner file. Only the owner changes it; other
     files read it or call the owner's functions. Add no new fields to
     `appState`. PROJECT_STATE.md lists each state object with its owner.
   - A result worked out from other data is returned to the code that asked
     for it. Store it only when working it out again would cost noticeable
     time or work; then its owner keeps it and refreshes it when its inputs
     change.
   - Loading a file only defines things. Anything a file must do at start-up
     (create the app, add listeners, open a project from the address) goes in
     an init function, and main.ts calls these in order. The start-up order
     lives in one place.
   - When a run moves code and also changes what it does, it commits the move
     first, checked to change nothing, and the change in its own commit after.
     The report says which commit changed behaviour.

3. Make one check the next runs call before and after their change: load every
   flat in `public/units/` and record `window.__app.summary()` for each. Save
   the output on the current code as the baseline. Keep it small; the browser
   suite in `../bottom-up-design/tests/` may be reused.
4. Commit `.claude/skills/next/SKILL.md` with this run.

## Constraints

- No change to what the app shows or does.
- Do not merge `data-split` and do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- The check's path, how long it takes, and the baseline's path.
