---
id: "0056"
title: A plain npm install
created: 2026-12-15
---

## Context

npm 12 skips install scripts that are not allowed (A0011 in
bottom-up-design). The tests passed without them.

## Task

Allow esbuild's install script, and no other, so a plain `npm install` works
under npm 12. Update README.md.

## Constraints

- Work on main. Do not push.

## What I need back

- `npx tsc --noEmit` and `npm run build` clean.
- A reinstall from an empty `node_modules`: the last lines of its output.
- `node tests/run.mjs --push` in bottom-up-design: the PASS lines.
