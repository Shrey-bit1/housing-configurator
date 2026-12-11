---
id: "0047"
title: A room that knows what it wants
source: ad-hoc, asked in the session on 9 September
status: complete
branch: run/0047
commit: 8a6d5e8
completed: 2026-09-09
---

## Summary

`scripts/fillGroupTable.mjs` gains a second set of the twenty ballots,
`BALLOTS_SKEWED`, twelve of them the table's own and eight moved.
`scripts/fill-group.mjs --skewed` fills a group with it and without the flag
nothing changes. Pooled by the method in
`_cowork/design/shared-space-method.md`, the table's own ballots give every kind
of space about a fifth of the shared budget, and the skewed set gives the
terrace a third and the laundry nearly a third. Three commits, all under
`scripts/`, and nothing else in the repository moved.

## What I did

Two code commits on `run/0047`, cut from `main` at `74411d6`, which is the merge
of run 0046.

| Commit | Title | Stats |
|---|---|---|
| `32b1fa1` | script: a room that knows what it wants | `fillGroupTable.mjs` +52, `fill-group.mjs` +9 −4 |
| `8a6d5e8` | tests for 0047 | `fillGroupTable.test.ts` +123 |

`BALLOTS_SKEWED` is at `scripts/fillGroupTable.mjs:110`, `ballotOf` at `:139`,
and the flag at `scripts/fill-group.mjs:42`.

## Findings

**Both splits, pooled.** A first choice is worth 3, a second 2, a third 1, each
resident's numbers are scaled to add up to one, and the twenty rows are
averaged. With one building that average is the group's split, which is the
whole calculation in `_cowork/design/shared-space-method.md` section 3.

| kind | the table's own ballots | the skewed set |
|---|---|---|
| terrace | 20.8% | 34.2% |
| hall | 20.8% | 15.0% |
| laundry | 20.0% | 29.2% |
| lounge | 19.2% | 7.5% |
| social | 19.2% | 14.2% |

The even set sits within 0.8 points of a fifth on every kind, well inside the
two points asked for. The skewed set puts the terrace first and the laundry
second, and the third-placed kind is 15.0%, which is far enough below 29.2% to
read as a decision rather than a wobble.

**The eight moved rows.** Each names a new first three. The two kinds it does
not name keep the order they already had, so what changes is the first three and
nothing else.

| resident | the table's own | skewed |
|---|---|---|
| Mina | social, hall, terrace, laundry, lounge | social, terrace, laundry, hall, lounge |
| Leo | lounge, laundry, social, hall, terrace | terrace, laundry, lounge, social, hall |
| Karim | lounge, social, hall, laundry, terrace | laundry, terrace, lounge, social, hall |
| Rosa | hall, lounge, social, terrace, laundry | terrace, hall, laundry, lounge, social |
| Yuki | lounge, hall, terrace, social, laundry | terrace, laundry, lounge, hall, social |
| Freya | laundry, lounge, hall, social, terrace | laundry, terrace, hall, lounge, social |
| Omar | lounge, terrace, laundry, hall, social | terrace, laundry, lounge, hall, social |
| Greta | social, lounge, hall, terrace, laundry | laundry, terrace, social, lounge, hall |

**Why the even set matters as much as the skewed one.** The table's ballots were
spread on purpose in run 0038, so a filled group would not look like one person
twenty times. Pooling them gives five bars of a fifth each, which is the honest
answer for a group with no shared view and a picture of nothing in particular on
the building app's split screen. The skewed set is what a demo needs when the
point is that the group wanted something.

## Evidence

**Verified live** against `netlify dev` on 8888, by filling two groups and
pooling the ballots back out of the store rather than out of the table:

```
even-0047   terrace 20.8%, hall 20.8%, laundry 20.0%, lounge 19.2%, social 19.2%
wants-0047  terrace 34.2%, laundry 29.2%, hall 15.0%, social 14.2%, lounge 7.5%
```

`node scripts/fill-group.mjs http://localhost:8888 wants-0047 --replace --skewed`
prints `filling "wants-0047" at http://localhost:8888 with 20 residents, who
want a terrace and a laundry`, and the same command without the flag prints the
line it always did. Both exited 0. The store-side numbers match the test's to
the decimal.

**Test counts.**

| suite | before (`74411d6`) | after |
|---|---|---|
| fast | 534 in 24 files | 543 in 24 files |
| slow | 59 passed, 1 expected fail, in 4 files | 59 passed, 1 expected fail, in 4 files |

`scripts/fillGroupTable.test.ts` goes from 59 to 68 cases. One of them prints
both splits, so the numbers appear in the run's own output.

**Both fixture baselines are unchanged at 12 and 7**, asserted inside the slow
suite, which passes.

**The three downloads are byte-identical.** `git diff --stat 74411d6 HEAD` over
`src/`, `docs/` and `testflats/` returns nothing at all. This run touched three
files, all under `scripts/`.

**The landing fingerprint test passes at 16.**

**`npx tsc --noEmit` exits 0. `npm run build` succeeds in 9.67 s.**

**Every file this run wrote is clean**, zero stray CRs and zero NUL bytes,
counted by bytes.

## Artifacts produced

- `_cowork/outbox/0047-a-room-that-knows-what-it-wants.report.md` — this file.
- `scripts/fillGroupTable.mjs` — `BALLOTS_SKEWED` and `ballotOf`.

## Decisions and rationale

**The skewed set holds all twenty rows rather than the eight overrides.** A set
of twenty reads as a table beside the other one, which is how every other fixed
list in this file is written, and a number that looks odd can be traced to a
line. The cost is that the twelve unmoved rows are written twice, so a test
asserts them equal to `RESIDENTS`, which catches the two drifting apart.

**The moved rows keep their last two in the order they already had.** The ask
named three kinds per row and said nothing about the tail. Keeping it makes the
change exactly the first three, which is also the only part the pooling reads.

**`ballotOf(person, skewed)` rather than the script reaching into the map.** One
function decides which set is in use, so the flag has one meaning and a test can
drive it without the script.

## Deviations from the prompt

**The report is numbered 0047 in the run namespace, as asked, rather than in the
`A` namespace.** `.claude/bridge/PROTOCOL.md` reserves `A0001` and so on for work
that did not come from a prompt file, so an ad-hoc report cannot collide with a
queued prompt id. This is the second such report in a row, after 0046, so the
next planning prompt should start at 0048.

**Nothing else.** The eight rows are the eight named, the flag does what was
asked, and both claims about the shares hold.

## Blocked / did not do

None.

## Open questions for you

1. **Which set should the demo store be baked with.** The building app's run
   0071 bakes a store from `scripts/fill-group.mjs`, and this run gives it two
   answers. The even set is the honest default and shows a split screen with
   nothing to say; the skewed set shows a group that wanted a terrace and a
   laundry. If the presentation walks the shared-space screen at all, it wants
   the skewed one, and then the thing on screen is a room whose opinion was
   written into a table rather than arrived at. That is the same question run
   0045's vote raised, in a second place.

## Suggested next prompt

The one from run 0045 still stands and neither 0046 nor this run touches it: let
the pair's own numbers decide the vote, so a round can go either way. Each
candidate carries a `summary` that `scripts/vote-group.mjs` reads nothing from.
Until it does, the group takes more shared space because the `cares` column says
so, in the same way that it now wants a terrace because `BALLOTS_SKEWED` says so.
