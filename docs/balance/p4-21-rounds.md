# P4-21: round tuning (air/camo/regen walls, Hard ease, Rimeholm)

Runs: `npm run balance -- --loadout none --seeds 4` (144 matches) and `--loadout default --seeds 4`
(144 matches), 4 seeds, rounds 1-80. Baseline = [baseline.md](baseline.md) (hash f38f7f40).

## What changed (all in `tools/round-gen.ts`, output `src/data/rounds/standard-11-80.ts`)

- Air theme boost 6 -> 2.2; flying share of a generated round capped (35% before r40, 40% after), like camo.
- Regen theme boost 6 -> 2; regen share capped (40% before r40, 36% after). Plated (kinetic-immune)
  late share cut (r56+ 0.2 -> 0.13).
- Camo: theme boost 2 -> 1.7, share cap 30/45% -> 27/33%, generated camo-theme rounds get 0.88x budget.
  Hand rounds r34 and r38 trimmed (camo Swarmer/Striker counts).
- Late ease: budget x(1 - 0.011 per round after r50), floor 0.70 (r50: 1.0, r60: 0.89, r77+: 0.70).
  It applies to every difficulty, but only Hard plays r61+. Hand rounds r56 (air) and r66 trimmed.
  From r60 the Tanky rush files use 0.3-0.58 s spacing so the "dense rush every 5 rounds" test holds.
- r11-14 are byte-identical; milestones, boss rounds and variety tests are green.
- New tests: `tests/sim/g2b-rounds-p4-21.test.ts` (6).

## Before / after (loadout `none`)

| target | before | after |
|---|---|---|
| Verdant Hard r64 wall (air) | 11/11 runs hit | not a wall; generalist wins 4/4 (was dies r63-64), eco-rush wins 4/4 |
| r54 air round (Medium Missile+Sniper) | 124 flying Swarmers, 59-87 lives lost | 67 flying Swarmers + 11 Hybrids, 3 lives lost (no longer a wall) |
| r63 regen Plated | 34 regen Hybrids + 28 regen Plated | at most 13 regen Hybrids + 10 regen Plated |
| Dustfall Hard generalist | dies r54-63 (0/4) | dies r62-77 (0/4 in the broad run; 1/6 and 2/4 in slice runs) **MISSED** |
| Verdant Hard generalist | dies r63-64 (0/4) | 4/4 win **MET** |
| Rimeholm Easy (> half the bots) | 4/8 | 4/8 (laser-boss 3/4, arc-cryo r34-40, drone-air r33-39) **MISSED** |
| Rimeholm Hard r26 wall | 17/21 | 16/21 (see notes) |
| Runaway rounds | 2 (Verdant Medium arc-cryo) | 2, same ones (sim fix pending) |

Loadout `default`: Hard generalist now wins Verdant 4/4 (260% lives), Dustfall 1/4, Rimeholm 1/4;
no wall rounds at all (baseline: Rimeholm Hard r64 6/6). Drone-air Hard still wins Verdant (not
touched here; research/drone tuning is another card).

## Notes and what is left

- **Map change was tested and dropped.** Shrinking the two Rimeholm ridges (even to small corner
  rocks) did not change a single result: the bot planner never builds there, because the best
  spots are the bands between the lanes. Lane `halfWidth` (22) and lane length (2750 of max 2800)
  are pinned by `tests/sim/p2-11-maps.test.ts`, so no further widening is possible without a test
  change. The map JSON and background are unchanged.
- **Rimeholm Easy** needs either one more bot to win (arc-cryo/drone-air are camo-weak and die in
  r34-38) or a Rimeholm-only lever. Rounds are shared between maps, so a stronger fix is a per-map
  pressure multiplier (schema change, request filed below).
- **Rimeholm Hard r26** is still flagged: 8 of the 21 runs are naive and pulse-spam, which have no
  camo detection and are meant to die there on every map. The other bots enter r26 weak.
- **Dustfall Hard** deaths are now r62-77 and several runs peak above 2,000-3,000 live units at r63/r77
  (the regen runaway the Opus engineer is fixing); re-run after that merges before easing more.
