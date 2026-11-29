# Balance reports (P4-01)

`npm run balance` plays headless matches with scripted bots and writes a report. The full baseline
is [baseline.md](baseline.md). The code is in `tools/balance/` (see the header of `cli.ts` for every
option).

## Running

```
npm run balance -- --map <id|all> --difficulty <id|all> --bots <list|all> --seeds N \
  --rounds A-B --loadout none|default|none,default --out docs/balance/<name>.md [--json /tmp/x.json]
```

- `--loadout none` (the default) = no hero and no research: pure tower and round balance.
  `default` = each bot's own hero and 10-point research preset (`tools/balance/loadouts.ts`).
  `--hero <id|none>` and `--research <preset|ids>` override both.
- Same arguments give the same report apart from the timing lines. The sim does not use its seed in
  standard mode, so the seed changes the bot's tower layout (per-spot noise in the planner).
- The baseline (`--loadout none,default --seeds 4`, 576 matches) takes about 4 minutes on this 2-core
  box (400 s CPU). One map × difficulty × bot takes seconds:
  `npm run balance -- --map rimeholm-colony --difficulty hard --bots generalist --seeds 2`.
- Without `--out` the summary, targets and flags are printed to the console.

## Reading a report

- **Summary**: one row per map × difficulty, one column per bot. `WIN 98%` = every seed won with that
  share of starting lives left; above 100% happens with the Core Regen research. `r26–27` = died in
  those rounds.
- **Targets**: PLAN §3.5. Easy: more than half the bots win. Medium: at least 2 strategies win (the
  naive control does not count). Hard: the naive bot dies in r24–36, the generalist wins, and no
  single-tower bot wins and no winning run gets more than 80% of its damage from one tower type.
- **Flags**: a tower type with more than 60% of the damage across winning runs; towers no winning run
  placed (with which bots buy them at all); wall rounds (70% or more of the runs that played the round
  lost 25% or more of their lives in it, or died in it); runaway rounds (more than 10,000 live units,
  the match is stopped and counted as lost).
- **Details**: per bot, its milestones (the round each deadline goal was met), damage share, worth
  (cash + money in towers) every 20 rounds, leaks per lane, peak live units, lives lost per round, and a
  heatmap of enemy pressure along each lane (100 = the first tenth of the lane).

The bots are scripted build orders, not optimal play: they save strictly for their next goal, never
sell, and use every ready ability. A result like "nobody wins Hard" means these eight build orders
lose; a player can do better. Differences between runs of the same bots are the signal.

## Adding a bot

Copy `tools/balance/bots/generalist.ts` (the reference bot), give it an id, a build order of
`have(tower, count, tiers, { from, due, tag })` goals and a `repeat` block, and add it to
`tools/balance/bots/index.ts`. `due` makes a goal jump the queue 5 rounds before its deadline and
records the round it was met under `tag`. `tests/balance/cli.test.ts` checks that every bot names
real towers, heroes and presets.

## Baseline findings (2026-11-27, content hash f38f7f40)

With no hero and no research (`none`):

- **Easy** met on Dustfall (5/8 bots win) and Verdant (6/8), **missed on Rimeholm** (4/8).
- **Medium** met on Dustfall and Verdant (generalist, eco-rush, laser-boss), **missed on Rimeholm**:
  no strategy wins every seed (laser-boss 1/4, generalist dies r40–42).
- **Hard**: the naive bot dies r26–27 on all maps (target met). **No bot wins Hard on any map.** The
  generalist dies r54–63 (Dustfall), r63–64 (Verdant), r20–26 (Rimeholm). The "no single tower
  wins" target is met only because nothing wins.
- Wall rounds: **Verdant Hard r64** (11/11 runs: the air theme round, 46 flying Hybrids + 23
  flying Prisms) and **Rimeholm Hard r26** (17/21: the camo theme round). The r54 air theme round
  (124 flying Swarmers + 21 flying Hybrids) ends every Missile + Sniper run on Dustfall and
  Verdant Medium.
- Dominance: only Rimeholm Medium (Laser 89%, from the single winning run). Pooled over all wins,
  Sniper leads with 30% (Laser 24%, Pulse 18%, Missile 15%).

With each bot's hero and research (`default`):

- Every Easy and Medium target is met. Hard: the generalist wins only Verdant (3/4); eco-rush
  (Verdant 4/4, Dustfall 2/4) and missile-sniper (Verdant 3/4) also win there. Nothing wins Rimeholm
  Hard except one eco-rush seed. **Drone-air wins
  Hard on Dustfall (3/4) and Verdant (4/4) with Drone Bay at 81–86% of its damage** (Rook +
  ordnance research), so the "no single tower type wins alone" target fails on both maps.
- Rimeholm Hard r64 is a wall (6/6).
- Core Regen (logistics-2 and -5, +2 lives per round in total) has no cap: wins end at 180–260% of
  the starting lives (for example 260/100 on Hard).

Across both loadouts:

- **Runaway regen growth: 13 of 576 runs passed 10,000 live units** (one round reached 102,000 before
  the cap existed, using minutes of CPU and gigabytes of memory). 11 of the 13 are arc-cryo, and the
  other is the generalist at r78. Regen children inherit their round's origin type, so a regen unit
  held in range (frozen or slowed) while it is popped more slowly than it regrows (1 layer/s)
  multiplies. On a phone this would freeze the game. This needs a sim or data fix (filed in
  docs/requests.md).
- **Scatter Node is never used by a winning run**, but only the naive control buys it. That says more
  about the bot set than about Scatter: a Scatter strategy bot is needed before judging it.
- Rimeholm is by far the hardest map: with `none`, every bot is dead by r26 on Hard. Several bots
  leak 1.5–2× more on `ground-1` than on `ground-0` although the map is mirror-symmetric, so check the
  planner's spot choice there before tuning the map.
- Drone-heavy matches are the slowest to simulate (about 5.9 s CPU for a Hard match with under 500
  live units, against 2.9 s for the generalist), which may help the perf pass.

## Wave 6: paths v2 (2026-11-29, P6-60, content hash `8e68c209` in [p6-final.md](p6-final.md))

Full matrix after merging wave/5 (G5-D1 Mender fix, G5 drone trim): 7 maps × 4 difficulties (Easy,
Medium, Hard, Breach) × both loadouts × 14 bots × **2 seeds** = 1,568 matches (32 min on 2 workers,
run in per-map chunks and joined with `--merge`). Breach on the beginner maps and Orbit Nine at 4
seeds is in [p6-final-breach.md](p6-final-breach.md). No runaway rounds.

- **Bots on 3 paths × 5 tiers.** Tiers are `[A, B, C]`. Every bot except the naive control has a
  path C build and a T5 ultimate (5-2-0 / 2-5-0 / 0-2-5 / 2-0-5). Ultimates are `minRound` goals:
  they are skipped before that round, and after it the bot banks half of each build phase's income
  for the T5 (`ULTIMATE_SAVE_SHARE`) and spends the rest on the queue after it; nothing is banked
  after a round that leaked. Strict saving (the first try) starved the generalist into an r72
  death on every map, so the bank matters. A `have` goal now skips copies built on another path
  (a 0-2-3 Missile among 2-2-0 ones) instead of trying to upgrade them into a crosspath rejection,
  and a target that breaks the rule (3-3-0) is dropped. New bots: `uplink` (Sniper Marksman Corps
  2-0-x + Pulse Support Uplink 2-0-x placed beside the army + Missiles) and `napalm` (Missile,
  Inferno and Scatter on path C). Reports have a new **Path C and T5 use** table (per-copy
  `MatchResult.builds`).
- **T5s are ultimates, not solos.** `tests/sim/p6-60-solo-t5.test.ts`: every T5 build (six per
  tower, 72 in all) placed alone on the best Dustfall spot with infinite cash and abilities loses
  by Hard r74 when played from r70. Before the trims, a lone Tesla Dome (Arc 0-2-5), Cathedral of
  Light (Laser 2-5-0 / 0-5-2) and Blackout Field (Radar x-x-5) held r71–73 with no leak, and even a
  lone Storm Shell (Arc C4) held them. Sniper 5-2-0 clears r70–71 alone (the existing Deadeye did
  r70 too) and dies at r72.
- **Number changes** (T5 and path C only, plus the Tesla stun that C3 adds): Arc C3 stun skips
  bosses and lasts 0.3 s (was 0.35 s, bosses too), C4 interval ×0.8 (was ×0.6), C5 +1 damage /
  +35 range / ×0.9 interval (was +2 / +50 / ×0.75). Laser B5 7 beams, cross-boost 0.12 (was 9 /
  0.15). Radar C5 jam +2 damage, ×0.75 interval (was +4 / ×0.6). Sniper C3 4 jumps, falloff 0.8,
  no damage add (was 5 / 0.88 / +1), C4 6 jumps / 250 radius (was 8 / 260), C5 10 jumps (was 12):
  the first `uplink` bot won Hard `none` on every map with ~90% Sniper damage. Drone A5 Hive
  Sovereign 5 drones, interval ×0.85, Hive Frenzy ×2 (was 6 / ×0.75 / ×2.5). Arc B5 Overmind
  (+20% global rate) and the Black Hole regrab (= interval) were left as they are: Overmind is in 12
  of 68 Hard `default` wins (Zero Point in 13) without any dominance flag.
- **Targets.** Easy and Medium hold everywhere except Rimeholm Medium `none` (0 strategies, as
  before). Hard `none` generalist wins Dustfall 66%, Tidewater 69%, Verdant 73%, Orbit Nine (2/2,
  4%), 1/2 on Cinder Rift and Crystal, 0/2 on Rimeholm, which is the P5-60 map-tier picture. No
  tower type is above 60% of damage in any scope (Hard: Sniper 44% `none`, 46% `default`). The
  only Hard one-type win is one drone-air run at 82% on Verdant (drone-air now wins 1 of 14 Hard
  `default` runs; its Recon Drone moved to the generalist because the painter lifted the
  drones-only build over 80%). Every tower's path C is in winning builds (all 12 in Hard wins except
  Laser Scatter Optics, which wins Easy/Medium in laser-boss), and T5s on 9 of 12 towers appear in
  Hard wins. Pulse T5s are planned (pulse-spam, uplink, naive) but come too late or in losing
  bots; no bot plans a Cryo or Gravity T5 yet.
- **Missed: "Hard `default` generalist still loses some lives on most maps".** It wins at 100%
  on 5 maps, as in P5-60 before any T5 existed; the T5 is bought at r71–74 and changes nothing
  either way. The lever is still the hero (P5-60 / G4: with `--hero none` the default generalist
  leaks like `none`), not tower numbers.
- **Breach** (4 seeds): generalist 1/4 on Dustfall and on Tidewater (target met, not trivial;
  deaths are the first leak at r16–25, before any T5). **Orbit Nine Breach: generalist 4/4**, an
  advanced map that is easier on Breach than the beginner maps for this bot; the decisive window
  is r13–26, so this is a map / early-round finding, not a T5 one.

## Wave 5 integration (2026-11-29, P5-60, content hash `896725fe` in [p5-final.md](p5-final.md))

This is the full matrix: 7 maps × 3 difficulties × both loadouts × 12 bots × 4 seeds = 2,016 matches.
Breach is in [p5-final-breach.md](p5-final-breach.md). The G4 M1 note on stale hashes no longer
applies: both files carry the shipped hash. A new **Match length** table gives median round time at
1× (build phases excluded): Easy 21–32 min, Medium 39–56 min, Hard 61–82 min.

- **New units in the rounds** (`tools/round-gen.ts`, shared by every difficulty): Aegis from r30,
  Phantom r34 (hand-placed debut), Mender r39, Burrower r42 (after Easy's final round), and Hive
  Queen bosses at r50, r70 (beside two Dreadnoughts) and r76 (a fortified pair, Hard only). Light,
  heavy units such as the Mender use error diffusion in place of `max(1, ...)` rounding, and the
  RBE a debut's `introMin` adds is taken off the other groups. Freeplay gets the four mechanic
  units through a new `roundgen.specialUnits` group (12% of each round).
- **Bots**: `furnace` (Inferno + Gravity + Radar + Sniper, Juno) and `spotter` (the generalist's
  build with Radar + Gravity in place of Arc/Cryo, Juno). Radar and Juno use the planner's new
  **support placement**: spots are scored by the share of attack-tower value in range plus half
  the lane score. Every new tower and Juno appear in winning Hard runs on every map: Gravity and
  Radar in 38/144 `default` wins, Inferno in 10 (on 5 maps). Each stays below 1%, 1% and 47% of a
  run's damage, so there is no dominance flag.
- **Late curve (Colin's note)**: Hard `lateScaling` now runs r64 +1.5% HP / +0.9% speed per round
  (was r72 +4% / +2%). The boss checks are graded: r76 has 2 fortified Queens, and r78 has 4
  Dreadnoughts bunched together, the Titan's cascade without its shell. A diagnostic run showed
  that r80 deaths come from that cascade leaking, not from the shell. Hard runs that reach r80
  lose, per run, 4.6 lives in r64–79 and 0.5 at r80 (`none`), and 2.5 and 5.7 (`default`). Titan
  deaths across all Hard runs: 1 (`none`) and 9 (`default`) of 336 each. The pressure
  moved into the r70s, and r72 (hand-authored, trimmed 15% for the earlier ramp) is now the most
  common late death round: 22–24 per loadout, mostly laser-boss (no camo answer) and bulwark. The
  `none` generalist on Hard: Dustfall 4/4 at 54% lives (was 68%), Verdant 4/4 at 71% (was 77%), so
  Hard is a little harder for it. Bots never bank cash, so the late cash glut is not visible
  here: worth at r76 is about $100k for every winner on every map.
- **Map tiers** (Hard `none` generalist, wins and mean lives): Dustfall 4/4 54%, Tidewater Docks
  (beginner) 4/4 76%, Verdant 4/4 71%, Orbit Nine (advanced) 2/4 29%, Cinder Rift (intermediate)
  2/4 16%, Crystal Caverns (advanced) 1/4 15%, Rimeholm 0/4. Tidewater, Orbit Nine and Crystal
  sit at their tier. **Cinder Rift plays like an advanced map.** Cutting its Hard
  `roundPressure` to 0.78 made it worse (fewer units means less cash: the generalist died at r40),
  so 0.85 stays. Either re-tier it to advanced or change its lanes (the P5-20 owner). Its leaks
  come in r20–27.
- **Targets missed**: Rimeholm (by design, as before). Crystal Caverns Hard `none` (generalist 1/4,
  the advanced-map pattern). Hard `default` "no win with one type > 80%" on 5 maps: drone-air wins
  with Drone Bay at 81% in 7 runs. This came with P5-15's Drone Bay rework (its card noted 70–80%),
  not with the rounds. Next lever: drone-air's `ordnance` preset, or a small trim of a Drone path.
- **Drone trim and the one-type target (G5 D3, 2026-11-29):** commit 739aadb trims Gunship (Swarm
  T3) interval ×0.85 → ×0.89 (about 4.7% less fire rate on path A from T3). On a 2-seed Hard
  `default` slice of Dustfall, Tidewater and Verdant ([g5-drone-trim.md](g5-drone-trim.md))
  drone-air wins went 4/6 → 2/6 (a win is still ~80% Drone damage); generalist and spotter are
  unchanged at 6/6. The golden did not need a re-pin. **Orchestrator decision:** the "no win with
  one type > 80%" target applies to mixed builds; single-tower bots such as drone-air may win
  rarely (PLAN §3.5, Phase 4). drone-air ships as a known issue; a 4-seed confirmation is D3's
  re-run (this report's numbers predate the trim and the Cinder Rift re-tier, hash `896725fe`).
- **Breach** (1 life, `noLifeGain`, default loadout, 4 seeds): Dustfall generalist 1/4 and
  bulwark 1/4, Tidewater generalist 1/4 and bulwark 1/4. The target (best bot ≥ 1/4 on a beginner
  map) is met without tuning. Most deaths come at r13–r32 on the first leak.
- **Tooling**: the balance bundle is per worktree (`.cache/`). `--merge` combines chunk JSONs.
  `MatchResult.simSeconds` and the Match length table are new.

## Verdant lane edit (2026-11-28, G4-fix-verdant, content hash `11490303` in [g4-after-3.md](g4-after-3.md))

Verdant Hollow's ground lane lost its final hook (tail `[1000,140],[1000,520],[880,520],[880,380],[1280,380]`
became `[1000,140],[1000,380],[1280,380]`; lane 3,540 to about 3,020 px, one self-crossing instead of two).
Same 720-match matrix as g4-after-2: Easy, Medium and Dustfall cells are unchanged, and the three
Rimeholm misses are the same as before.
- Verdant Hard `none`: generalist wins 4/4 at 73, 72, 63 and 100 lives (mean 77%, was 100%); eco-rush
  wins 4/4 (27-75 lives); scatter 1/4. Dustfall Hard `none` generalist stays at 68%.
- Verdant Hard `default`: generalist, missile-sniper and eco-rush win 4/4 at 100% lives, bulwark 4/4
  (one seed at 47%), scatter 3/4. The default loadout still does not leak for the generalist; the
  hero is the lever, as above.
- The map tier gap on Hard (`none` generalist) is now 77% Verdant against 68% Dustfall; a full
  reversal needs a larger redesign of the coil. Hard Challenges were re-measured: see
  [p4-24-challenges.md](p4-24-challenges.md).

## Shipped-content findings (2026-11-28, G4 passes, content hash `6aef605b` in [g4-after-2.md](g4-after-2.md))

The baseline section above is history. The current numbers (720 matches, 4 seeds, `none` and `default`;
the first G4 pass is in [g4-after.md](g4-after.md)):

- `none`: Dustfall and Verdant meet every target (the generalist wins Hard 4/4 at 68% and 100% lives).
  Rimeholm still misses Easy (4/10 bots), Medium (0 strategies) and Hard (generalist 0/4); that map is
  meant to be the advanced one.
- `default` Hard: drone-air wins at most 1/4 on any map (Dustfall 0/4, Verdant 0/4). The G4 levers were
  Spectre Swarm, Gunship, trimmed research buffs and start cash, and Vega's two abilities.
- Hard has a late pressure ramp (`DifficultyDef.lateScaling`, r73-80: multi-HP layers up to x1.32 HP,
  units up to x1.16 speed, no extra pop cash). With it 4 bots win Dustfall and Verdant Hard 4/4
  (Verdant was 6: arc-cryo and scatter now fall at r80). Easy and Medium are unchanged.
- No tower type exceeds 60% of damage in any Hard cell, there are no one-type wins, and every tower is
  used by some winning Hard run. Rail Sniper leads (Dustfall default 53%, Verdant 45%).
- Still open: with a hero and research the generalist wins Dustfall and Verdant Hard at 100% lives in
  every seed. It does not leak swarms under any late pressure tried; its only failure is a boss leak
  (all-or-nothing), and the same pressure kills the `none` generalist first (Dustfall `none` is at its
  limit on r72). The `none`/`default` gap is the hero: with `--hero none` the default generalist leaks
  like `none` does. The next lever is Commander Rook (Airstrike / Rally / his attack), not round data;
  see g4-after-2.md.
- Adding units to a round pays for itself ($1 a layer): a higher late ease floor or a Verdant Hard
  `roundPressure` made drone-air win Verdant. Prefer HP/speed (`lateScaling`) for pressure.
- Rimeholm `default` Hard: generalist 2/4, as before. Cutting research start cash below +25 / +50, or
  scaling boss HP from r60, drops it to 1/4 or 0/4.
