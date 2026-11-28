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
