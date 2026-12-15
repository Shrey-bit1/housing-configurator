---
id: "0056"
title: A plain npm install
source: 0056-a-plain-npm-install.md
status: complete
branch: main
commit: (see the commit that adds this report)
completed: 2026-12-15
---

## Summary

npm 12 runs a dependency's install script only if `allowScripts` in
`package.json` lists it. esbuild's is now listed (both installed versions) and
nothing else is. A reinstall from an empty `node_modules` exits 0, tsc and the
build are clean, and the six `--push` steps in bottom-up-design pass. Pushed to
`origin/main` at the user's request, overriding the prompt's "Do not push".

## What I did

- Fast-forwarded local `main` from `dcd00b7` to `10d908e` first: this checkout
  was 16 commits behind `origin/main` (runs 0049–0055 landed from the clone at
  `D:\_Studies\modellstadt\housing-configurator`). No local commits were ahead.
- `package.json:22-25` — added `allowScripts` with `esbuild@0.21.5` and
  `esbuild@0.28.1`, written by `npm install-scripts approve esbuild`, not by hand.
- `README.md:19-23` — one paragraph: what `allowScripts` does, that only
  esbuild is allowed, and to re-approve after an esbuild upgrade.
- `PROJECT_STATE.md:29-31` — the same in two lines under "How to run it".

## Findings

- `npm install-scripts ls` before the change listed 6 blocked scripts:
  esbuild 0.21.5 (Vite's), esbuild 0.28.1 (twice, netlify-cli's tree),
  netlify-cli 27.5.0, sharp 0.34.5, unix-dgram 2.0.7.
- After it, `npm install` still warns about the 3 non-esbuild packages. That
  warning is the intended state ("no other"), not a failure: exit code is 0.
- `package-lock.json` did not change.

## Evidence

Machine: Windows 11, Node v24.16.0, npm 12.0.2.

`rm -rf node_modules && npm install` — last lines (exit 0):

```
Run `npm audit` for details.
npm warn install-scripts 3 packages had install scripts blocked because they are not covered by allowScripts:
npm warn install-scripts   netlify-cli@27.5.0 (postinstall: node ./scripts/postinstall.js)
npm warn install-scripts   sharp@0.34.5 (install: node install/check.js || npm run build)
npm warn install-scripts   unix-dgram@2.0.7 (install: node-gyp rebuild)
npm warn install-scripts
npm warn install-scripts Run `npm install-scripts ls` to review, or `npm install-scripts approve <pkg>` to allow.
```

`npx tsc --noEmit` — exit 0, no output. `npm run build` — exit 0,
"built in 13.96s" (only the existing >500 kB chunk warning).

`FLAT_APP_DIR="D:/_Studies/_DFAB/DFAB/_T3/Module Configurator" node tests/run.mjs --push`
in `D:\_Studies\modellstadt\bottom-up-design` (branch `presentation-build`):

```
PASS lint 8.7s
PASS build 12.6s
PASS flat-import: a dwelling-unit file packs into a building 7.1s (fps: building 60)
PASS journey: a flat goes from the flat app to a saved building and back 38.5s (fps: flat 60, building 60, building 60)
PASS smoke: building app loads clean 4.0s (fps: building 60)
PASS smoke: flat app loads clean 4.1s (fps: flat 61)
ok 107.5s
```

`FLAT_APP_DIR` pointed the suite at this checkout, so the flat app it served
used the freshly reinstalled `node_modules`.

## Artifacts produced

None.

## Decisions and rationale

- Kept npm's default pinning (`allow-scripts-pin=true`): entries name exact
  versions, so a new esbuild is blocked until re-approved. A blocked esbuild
  only warns, and the lockfile keeps versions stable between upgrades.
- Did not `deny` the other three. Denying would silence the warning but is a
  decision the prompt did not ask for; leaving them unreviewed keeps them
  visible.

## Deviations from the prompt

- Pushed, because the user added "then push" after the prompt.
- Fast-forwarded `main` before starting (see What I did).

## Blocked / did not do

None. bottom-up-design's own `allowScripts` (A0011 also found esbuild 0.21.5
and `allow-git` there) was not touched: the prompt said "Work on main", and
that repo is on `presentation-build`.

## Open questions for you

None.

## Suggested next prompt

"In bottom-up-design, make a plain `npm install` work under npm 12: commit an
`.npmrc` with `allow-git=root` for tekto, approve esbuild with
`npm install-scripts approve esbuild`, update `README.md:11-17`, reinstall
from an empty `node_modules`, and return the install tail and the `--push`
PASS lines."
