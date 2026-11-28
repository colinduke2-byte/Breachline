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

## Shipped-content findings (2026-11-28, G4 pass, content hash in [g4-after.md](g4-after.md))

The baseline section above is history. The current numbers (720 matches, 4 seeds, `none` and `default`):

- `none`: Dustfall and Verdant meet every target (the generalist wins Hard 4/4 at 68% and 100% lives).
  Rimeholm still misses Easy (4/10 bots), Medium (0 strategies) and Hard (generalist 0/4); that map is
  meant to be the advanced one.
- `default` Hard: drone-air now wins at most 1/4 (Dustfall 1/4, Verdant 0/4; it was 2/4 and 4/4 with
  Drone Bay at 78-84% of damage). The levers were Spectre Swarm (4 drones to 3, speed bonus +80 to +30),
  Gunship (interval x0.85 to x0.90), trimmed research buffs and start cash, and Vega's two abilities.
  Drone Bay keeps its anti-air role (Interceptor AI still x2 vs flying).
- No tower type exceeds 60% of damage in any Hard cell and there are no one-type wins in `default`.
  Rail Sniper leads (Dustfall 51%, Verdant 38% of winning damage).
- Still open: with a hero and research the generalist wins Dustfall and Verdant Hard at 100% lives in
  every seed, and 4 (Dustfall) / 6 (Verdant) bots win 4/4. Verdant Hard is already won at 100% with no
  loadout, and the research and hero numbers did not move it; the remaining levers are the round-gen
  late ease and base tower stats (Rail Sniper), which this pass was told not to touch.
- Rimeholm `default` Hard: generalist 2/4, as before. Cutting research start cash below +25 / +50 drops
  it to 1/4.
