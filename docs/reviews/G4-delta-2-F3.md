# Review G4-delta-2-F3 — 2026-11-28
Verdict: PASS WITH FIXES
Summary: F3 is FIXED against the targets G4 set, and the `lateScaling` contract change is additive, deterministic and correctly tested. Verdant Hollow being easier than Dustfall Mine on Hard is caused by map geometry, not round pressure or economy; it does not block the 1.0 playtest release. The fix is a two-point lane edit on Verdant (drop the last hook), which is Sonnet work.

Scope: `git diff 5772f7b..HEAD -- src/data src/sim tests/sim tools/balance` at 2cf3a39, the three G4-fix-balance cards, g4-after.md and g4-after-2.md. `npm run check` at HEAD: 1764 passed. Experiments ran in a temp worktree, now removed. The research `ordnance-5` note is not gated here (g4/fix2).

## Verdicts

| Question | Verdict |
|---|---|
| F3 | **FIXED** on its own targets (table below). The "default generalist loses lives" target was added by the G4-fix-balance-2 card, not by F3; it is met on Dustfall (leaks 1–2 lives at r18–20) and not on Verdant, which is the inversion below. |
| `lateScaling` contract change | **Accepted.** No finding above minor. |
| Verdant inversion | **Does not block release.** Ship as a known issue with a follow-up card (F1), or land F1 before the tag if there is a free Sonnet slot. |

F3 targets at HEAD, from docs/balance/g4-after-2.md (hash 6aef605b, 720 matches):

| G4 F3 target | Result |
|---|---|
| drone-air wins at most 1/4 on any Hard cell | met: 0/4 on all three maps, both loadouts |
| generalist wins Dustfall and Verdant Hard in both loadouts | met: 4/4 in all four cells |
| no Hard cell won at 100% lives by more than half the bots | met: Dustfall default 3 at 100% (4 winners), Verdant default 4 |
| no one-type wins on Hard | met |
| final run committed, README findings rewritten | met: g4-after-2.md, README "Shipped-content findings" |

## Diagnosis: why Verdant Hard is easier than Dustfall Hard

**Cause: map geometry.** Round pressure and economy are ruled out.

Baseline, generalist, Hard, loadout `none`, 4 seeds per map (my run at HEAD):

| | Dustfall | Verdant |
|---|---|---|
| Result | 4/4 win, 62–75 lives of 100 | 4/4 win, 100 lives, 0 leaked |
| Lives leaked | 25–38, all on the ground lane, all in r15–r33 | 0 |
| Net worth at r80 | 130,038–130,054 | 130,076 |
| Milestones (detection / plated / boss / air) | r15 / r21 / r36 / r41 | r15 / r21 / r36 / r41 |
| Round set, `roundPressure` | standard, none (×1) | standard, none (×1) |

- **Not round pressure:** both maps play the same rounds at ×1. Raising Verdant's `roundPressure.hard` barely moves it: ×1.25 leaks 7 lives in 1 of 4 seeds, ×1.5 leaks 4–7 in 2 of 4. Extra units pay for themselves at $1 a layer, as g4-after-2.md found.
- **Not economy:** cash, build order and milestone rounds are identical to within $40.
- **Geometry:** Verdant's lane is 6% shorter (3,540 px against 3,770) but it coils and crosses itself twice, at (450, 300) and (1000, 380). One tower covers more lane, and covers it in two or three separate passes:

| Tower range | Best ground lane in range, Dustfall | Verdant | Gain |
|---|---|---|---|
| 160 (Pulse) | 650 px | 740 px | +14% |
| 180 (Missile, Laser) | 780 px | 950 px | +22% |
| 220 (Drone Bay, upgraded Pulse) | 970 px | 1,390 px | +43% |

  Verdant has about 44 valid spots within 80% of the best at range 160, so every early tower gets one. The heat map agrees: past the first 20% of the lane, Dustfall carries about five times Verdant's RBE-seconds (seed 1: about 513k against 97k).
- **Where it bites:** Dustfall's leaks are fast-unit rushes in the early build (Racers and Swarmers in r16–r20, the camo Striker and Racer rush in r26–r27). Nothing leaks after r33 on either map. So the Orchestrator's guess is half right: pressure sits in the first 10–20% of the lane on both maps; the difference is that Verdant's coil gives short-range towers a second pass at whatever gets through. The r73+ ramp could never reach this, and neither could a hero trim.

Experiments on Verdant Hard, generalist, `none` (4 seeds unless noted):

| Change | Result |
|---|---|
| `roundPressure.hard` 1.25 | 100, 100, 93, 100 |
| `roundPressure.hard` 1.5 | 100, 100, 93, 96 |
| Three extra blocked zones on the best spots | 100, 100, 97, 85 |
| Hook made shallower (y 520 to 450) | 100 in all 4 |
| **Final hook removed** (lane 3,540 to 3,020 px) | 73, 72, 63, 100; over 8 seeds 7 leak, mean 80 lives, 8/8 win |
| Hook removed + `roundPressure.hard` 1.15 | 84, 85, 91, 91 (easier: more income) |
| Hook removed + two blocked zones | 89, 88, 95, 87 |

## Findings (most severe first)

### F1 [major] Verdant Hollow is easier than the beginner map on Hard: remove the lane's final hook
- Where: src/data/maps/verdant-hollow.json (`lanes[0].points`), tools/gen-verdant-bg.ts, assets/svg/maps/bg-verdant-hollow.svg
- Problem: see the diagnosis. The intermediate map never costs the generalist a life on Hard, with or without hero and research, while the beginner map costs 25–38 lives without a loadout.
- Why it matters: the map tiers promise rising difficulty and Verdant Hard is the easiest Hard medal in the game. It is not a blocker: nothing builds on it, Hard on Verdant is still lost by 6 of 10 bots, and it is a data change.
- Fix direction: change the ground lane's tail from `[1000,140],[1000,520],[880,520],[880,380],[1280,380]` to `[1000,140],[1000,380],[1280,380]`. Regenerate the background with tools/gen-verdant-bg.ts and run `npm run atlas`. Measured with that edit (Verdant only, 4 seeds):
  - Hard `none`: generalist 4/4 at 63–100 lives; eco-rush 4/4 at 27–75; scatter 1/4; the rest lose as before.
  - Hard `default`: the same four bots win 4/4 as now (generalist, missile-sniper, eco-rush, bulwark), scatter 3/4. All of them now leak (generalist 2 lives in 1 seed, missile-sniper 13–25, eco-rush up to 34, bulwark up to 54). No one-type win; top damage share 58%.
  - Easy `none` (2 seeds): 7/10 bots win (arc-cryo drops out). Medium `none`: 5 strategies win. Both targets stay met.
  
  Do not use `roundPressure` for this. Acceptance: the full matrix (both loadouts, 4 seeds) keeps every target in g4-after-2.md, the Verdant Hard `none` generalist wins at least 3/4 and leaks in at least 2 of 4 seeds, and tests/sim/p2-11-maps.test.ts, p2-24-lanes.test.ts and the e2e specs that use Verdant pass. This closes the gap to Dustfall (mean 80 lives against 68) without reversing it; a full reversal needs a larger redesign of the coil and can wait for playtest feedback. The edit changes the content hash, so saved matches are discarded with the usual notice; that is the one reason to prefer landing it before friends start playing.
- Owner: sonnet

### F2 [minor] The Hard Challenges were not re-measured after the trims and the r73+ ramp
- Where: docs/balance/p4-24-challenges.md, src/data/challenges.ts (Nonstop, Zero Tolerance, Austerity run on Hard)
- Problem: the challenge report predates both merged balance passes. My spot run at HEAD (Dustfall, `default`, 4 seeds): Nonstop generalist and bulwark 4/4; Austerity generalist and eco-rush 4/4, bulwark 0/4; Zero Tolerance bulwark 3/4 (one loss at r60) and generalist 2/4 (losses at r18). All three are still winnable. The Zero Tolerance losses come before r73, so they are from the research and hero trims, not the ramp.
- Why it matters: Zero Tolerance was designed around the bulwark bot winning; it is now 3/4, and the committed report says otherwise.
- Fix direction: re-run `--challenge all` on Dustfall after F1 lands and replace the tables. No tuning unless a challenge drops to zero winners.
- Owner: sonnet

### F3 [minor] `lateScaling` comments say "+4% per round" but small layers move in steps
- Where: src/data/difficulties.ts:34, src/data/schemas.ts:1175, src/sim/world.ts:1918
- Problem: layer HP is `round(base × hpMul)`, so a 4-HP Bastion layer is unchanged through r75 and becomes 5 at r76, and a 10-HP Bulwark is unchanged at r73. Only bosses and large layers follow the stated curve. The schema also accepts a `fromRound` at or past `finalRound`, which silently does nothing outside freeplay.
- Why it matters: the next tuner will read "×1.32 at r80" as applying to every multi-HP layer. No behaviour is wrong.
- Fix direction: one sentence in the schema comment about rounding. Optionally a validate.ts warning when `fromRound >= finalRound`.
- Owner: sonnet

## Checked, no finding
- **Determinism:** `roundScaling` is a pure function of `state.round`, `finalRound`, the freeplay flag and content. It uses no RNG and adds no snapshot field; the restore test spawns after `restore()` and gets the scaled HP. Boss thresholds are recomputed when `hpMul` changes.
- **Additivity:** the field and the sixth `roundScaling` parameter are optional; absent means the old result, which a test asserts. No event or behavior-interface change. It was made by Opus, as the freeze rule requires.
- **Allocations:** `updateScaling` runs at round changes and writes into the existing `scaling` object. The per-tick path reads one more number.
- **Golden:** I removed the Hard `lateScaling` line in the scratch copy and the golden test reported `b27995dc`, so 84865b76 is a content-hash-only change as stated.
- **Tests:** the pure function (neutral at `fromRound`, linear after, held past `finalRound`, freeplay stacking, `popCashMul` default), schema rejection, "only Hard has it", and world-level HP, speed and restore are covered. The shipped Hard values at r80 are not asserted directly, which is acceptable for tuning data.
- **Golden rules:** numbers are in src/data; no Phaser, DOM, `Math.random` or `Date.now` in the sim diff.
- **Partial balance data** (drone tiers, research trims, Vega 12/60 to 8/40): plain value changes, one pinned test updated, Easy and Medium summary cells unchanged between g4-after and g4-after-2.

## Not verified
- F1's edit on the full 720-match matrix, on Rimeholm (unaffected by construction), or in the browser. The regenerated background was not built.
- How human players place towers. The coverage gain is a property of the lane, but the size of the gap comes from the bots' planner.
