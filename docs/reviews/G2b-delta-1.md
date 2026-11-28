# Review G2b-delta-1 — 2026-11-27
Verdict: PASS WITH FIXES
Summary: F1–F6 and F8 are closed and F7 is closed except the deploy pipeline (waiting on the user to enable Pages); `npm run check` re-run on db38712 is green (76 files, 1348 tests), no schema, event or behavior-interface change is in the diff, and p3/art is assets, manifest entries and one test only. The round rework did what F3 asked, but its camo theme rounds are a new wall: the same throwaway bot that finished Medium r60 with 139/150 lives on the old rounds is dead at r32 on the new ones. That is data-only and nothing in Phase 3 builds on it, so Phase 2 can merge to main with N1 as the first card of the next wave.

## Findings (most severe first)

### N1 [major] Camo theme rounds jump from 14 camo units to 70–133, and only three towers can see camo
- Where: tools/round-gen.ts:166 (`THEME_BOOST = 6`, `THEME_DAMP = 0.4`), src/data/rounds/standard-11-80.ts rounds 26, 32, 42, 46, 62, 76; tests/sim/g2b-rounds-variety.test.ts:73
- Problem: camo share of round RBE goes r22 20% (14 units), r23 10%, r24 8%, r25 0%, then **r26 73% (70 units)**, r32 75% (99 units), r42 62% (133), r46 61% (92), r62 72%, r76 54%. Before the rework no round was above 19%. Camo detection exists on Sniper A2, Arc B1/B4 and Laser B3 only, so in those rounds the other six towers do nothing. Regen (r33 61%, r43 66%, r63 78%, r73 80%) and air (r54 68%, r64 68%) theme rounds use the same boost but have many answers and cost the bots nothing.
- Evidence (throwaway bots, not committed; Dustfall, seed 2026, same build order on old and new rounds):
  - Generalist bot, Medium: old rounds won r60 with 139/150; new rounds **lost 108 lives at r26, dead at r32**. Giving Sniper A2 and Arc B1 priority from r18 did not change that result.
  - Same bot, Easy: old 200/200 at r40; new 94/200 (106 lives lost at r32), or 163/200 with detection priority.
  - Arc-heavy bot (three Arcs with B1 by r25): new rounds dead at r32 on Medium and r26 on Hard; old rounds reached r42 and r41.
  - The bots are naive, so the absolute numbers are not a balance result. The old-versus-new difference on identical builds is.
- Why it matters: this is the round set the playtest and the Phase 4 balance runner start from. A player with one detector at r26 loses most of a Medium life pool in one round, four rounds after a 14-unit introduction. The fix card's "re-run beatability" only covered r1–14, which were not touched, so the rework's difficulty was never measured.
- Fix direction: lower `THEME_BOOST` for camo (about 2) or cap the camo share per round (suggest ≤ 35% of RBE before r40, ≤ 50% after) and ramp it: r26 should be a bigger r22, not a 5× jump. Regenerate. Replace the "45%+ of units" camo assertion with a share cap plus a "camo share never more than doubles from one camo round to the next before r40" check. Acceptance the Orchestrator can verify without me: a committed mixed-tower bot test on Dustfall Medium r1–40 that loses no more than 30 lives in any single round. No separate delta; I will re-check at G3.
- Owner: sonnet

### N2 [minor] Hand-authored milestone rounds are short and front-loaded, and two variety tests assert nothing
- Where: tools/round-gen.ts:248-400 (`HAND`), tests/sim/g2b-rounds-variety.test.ts:89-100 and the pacing test below it
- Problem: spawn windows shrank on exactly the rounds that should feel big: r22 26→15 s, r24 26→16 s, r25 29→16 s, r28 25→19 s, r40 30→18 s, r50 51→33 s, r56 55→34 s, r60 56→32 s, r72 58→34 s, r80 62→37 s. PLAN §1.10 wants r40–60 at about 60–90 s. r25 (regen debut) also opens with 30 Strikers at 0.12 s, which cost the Arc-heavy bot 75 lives on Medium. Generated rounds are fine (r41–59 run 37–61 s, r61–79 50–70 s) and total spawn time r1–80 moved from 49.5 to 52.6 min, so overall game length holds. The breather test only asserts `count > 0` and `end ≤ 95` (its "RBE" is a unit count), and the pacing test allows any window from 10 to 75 s.
- Why it matters: milestones are all still present (flying r15, camo r22, Void r24, regen r25, Plated r28, Carrier r40, Dreadnought r60, Titan r80), but boss and debut rounds now end sooner than the filler around them.
- Fix direction: stretch the delays in `HAND` so r40/r50/r56/r60/r72/r80 spawn over at least 45 s and r22–r28 over at least 22 s; keep the tight packs, spread the gaps between them. Make the breather test compare real RBE (`unitRbe`) against the boss round, and pin r40–60 windows to ≥ 35 s without exempting boss rounds.
- Owner: sonnet

### N3 [minor] Boss music is rendered on the main thread the moment the first boss spawns
- Where: src/audio/AudioManager.ts:200-205 (`applyMusic` renders on first use), src/audio/events.ts:89-96
- Problem: each track is rendered synchronously the first time its mode is requested. Measured in Node on a 2.3 GHz Xeon: menu 13 ms (22.9 s loop, 1.9 MB), game 13 ms (1.3 MB), boss 17 ms (1.1 MB); the 36 SFX presets bake in 49 ms. The first tap therefore costs about 60 ms plus the menu track, which is fine. The boss track is rendered inside the `unitSpawned` handler at r40, mid-round, which is one to three dropped frames on a phone at the moment the boss horn plays. Separately, the `towerFx` handler builds a `${type}:${fx}` string and a `{ detune }` object for every ramp event (one per beam per tick) before the throttle rejects it.
- Why it matters: boot cost is not a problem (4.4 MB of PCM, about 100 ms of one-off work in total), but the hitch lands on the most visible moment of a match. No device listening test has been done; the limiter shared by music and SFX (ratio 20, −6 dB) may pump under heavy fire.
- Fix direction: when Game requests `'game'`, also pre-render `'boss'` (after the scene's first frame or in `requestIdleCallback`). In the `towerFx` handler resolve the preset through a nested map built once and skip the options object unless the throttle would accept.
- Owner: sonnet

### N4 [minor] The Rimeholm e2e and screenshot have no boss; small leftovers
- Where: tests/e2e/phase2.spec.ts:47 and its header, docs/screens/g2b-rimeholm-match.png, docs/requests.md:60, src/data/standard.ts:4
- Problem: the spec and the changelog say "a boss on Rimeholm", but the unit is a Bulwark, which is not `boss: true`. The boss bar, boss music switch and screen shake are still not exercised in a browser. The spec writes screenshots into docs/screens on every desktop run. The sandbox-generator request has both `Status: done` and `Status: open`. The standard.ts header says rounds 1–14 are hand-authored (1–10 are; 11–14 are frozen generator output).
- Why it matters: F7's point was browser evidence for what the unit tests cannot see.
- Fix direction: spawn a `carrier` on Rimeholm, assert `boss` is set in the HUD view model and the music mode is `'boss'`; write screenshots to the Playwright output dir unless an env flag is set; fix the two notes.
- Owner: sonnet

## Status of G2b findings
- F1 closed. Missile `homing: true`, interval 1.4. tests/sim/g2b-single-tower.test.ts re-run: Easy 172–200/200, Medium Pulse 150, Scatter 101, Sniper 150, Missile 90, Cryo 150, Arc 110 of 150; 40% margin asserted. Drone, Laser, Ore and Hard exempt per the Orchestrator. Rimeholm still uncovered (needs a two-lane bot).
- F2 closed. 21 presets, mapping tables are data, all 10 ability ids covered and tested against tower data, three procedural loops with crossfade and boss switch. Deferred with requests filed: status blips and a real missile impact sound (P3-02).
- F3 closed as written: 18% of packs under 0.35 s, 33% over 1.2 s, no spacing value above 10%, rounds 11–14 byte-identical, RBE per round within a few percent of the old curve (breathers at about 80%). See N1 and N2 for what the rework introduced.
- F4 closed. Ore `unlockLevel: 6`, Cryo 300/900; the table test pins PLAN §1.4 costs and §1.7 unlocks for all nine towers.
- F5 closed. Ramp slots keyed by (towerId, unitId), Sniper tracer, four ability entries added, `shockwave` removed, pool 128. Tower ids are never reused, so the per-tower tracer cache is safe.
- F6 closed. See the two notes below.
- F7 closed for e2e and screenshots (N4 aside). Deploy pipeline open: needs the user to enable Pages.
- F8 closed (two leftovers in N4).

## Checked, no finding
- Bunker Buster (2000 blast, 45 s, ready on purchase): one strike removes a Carrier shell (200 HP) or a Dreadnought shell (700 HP) outright; a Titan shell (4000 HP) takes two strikes, 45 s apart. For comparison, shell kill times with one tower (measured): Sniper 4/2 Carrier 2.9 s, Dreadnought 12.3 s, Titan 74 s; Laser 4/2 13 s, 47 s, 267 s; Missile 4/0 without the ability 94 s, 332 s, never. The shell is 22% of a Dreadnought's RBE and 24% of a Titan's, and popping it releases children that move 4× faster, so the strike does not win the round. Average 44 dps for $8,400 is in line with Sniper 4/2 (about 53 dps to bosses for $9,100). Not overtuned. For Phase 4: it stacks linearly (two A4 Missiles delete a Titan shell at spawn) and it is ready the instant the boss appears; an `initialCooldown` is the lever if that proves too easy. My Titan timing for the ability is arithmetic, not measured: ability cooldowns do not advance in the build phase, where my harness ran.
- Burst Fire (2 shots, 0.15 s, $550): B1+B2 is 2.67× the base fire rate for $800, less than two extra Snipers for $700 on a bare tower. On Deadeye it is still the best purchase in the tree (Dreadnought shell 34.2 s → 12.3 s), which is normal for a rate cross-path. Fine as a baseline.
- Contracts: no change to `schemas.ts`, sim events or `behaviors/types.ts`. The `optional` patch path used by Fragmentation already existed. Commit c57e3c4 ("add statusApplied/projectileImpact events") only edits a task card.
- Determinism and rules: no `Math.random`/`Date.now` in the round data, generator or music renderer (seeded noise); no sim file in the diff; balance numbers stay in `src/data/` and `tools/round-gen.ts` tables.
- p3/art: 39 SVGs, manifest entries, one test, a preview sheet. No third-party names. Harmless.

## Not verified
- e2e: I did not re-run it; the 13 passed / 1 skipped result is the Orchestrator's.
- No device playtest, no WebKit run, no listening test.
- `npm run balance` is still a stub, so every difficulty statement above comes from throwaway bots.
