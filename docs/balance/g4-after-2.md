# G4 balance fix 2 (F3 remainder, opus-engineer): before / after

Before = [g4-after.md](g4-after.md) (content hash `89e923be`); after = the report below (`6aef605b`),
same matrix: 720 matches, both loadouts, 3 maps x 3 difficulties x 10 bots x 4 seeds.

## Lever

| lever | old | new |
|---|---|---|
| `DifficultyDef.lateScaling` (new optional field, schemas.ts; applied by src/sim/rounds.ts `roundScaling`) | absent | Hard only: `{ fromRound: 72, hpPerRound: 0.04, speedPerRound: 0.02 }` (r73-80: multi-HP layer HP x1.04-1.32, unit speed x1.02-1.16, pop cash unchanged) |

Round content, towers, heroes and research are unchanged. Easy and Medium are byte-identical to
g4-after (every Easy/Medium summary cell matches). The late ease floor in tools/round-gen.ts stays at
0.70 (see "Tried" below).

## Hard, Dustfall + Verdant (before -> after)

| cell | before | after |
|---|---|---|
| default Dustfall: bots winning 4/4 | 4 (generalist, missile-sniper, eco-rush, bulwark) | 4 (same) |
| default Dustfall: scatter / drone-air | 2/4 / 1/4 | 0/4 (r40-80) / 0/4 (r16-80) |
| default Verdant: bots winning 4/4 | **6** (+ arc-cryo, scatter) | **4** (generalist, missile-sniper, eco-rush, bulwark) |
| default Verdant: arc-cryo / scatter | 4/4 100% / 4/4 100% | 0/4 (r80) / 3/4 (r80) |
| default generalist Dustfall / Verdant | WIN 100% / WIN 100% | WIN 100% / WIN 100% (unchanged) |
| none generalist Dustfall / Verdant | WIN 68% / WIN 100% | WIN 68% / WIN 100% (unchanged) |
| none Verdant scatter | WIN 96% | 1/4 win (r80) |
| default Rimeholm generalist | 2/4 | 2/4 |
| top damage share, Hard winning runs | Sniper 51% (Dustfall default) | Sniper 53% (Dustfall default), 54% (Rimeholm default, 5 runs) |

## Against the card targets

| target | result |
|---|---|
| default: at most ~5 of 10 bots win 4/4 (Dustfall, Verdant) | **met** (4 and 4; Verdant was 6) |
| default: the generalist wins but drops lives in >= 1 seed per map | **NOT met.** It wins 4/4 on both; on Dustfall it loses 1-2 lives at r18-r20 and the `logistics` research regen (+2/round, capped at start lives) heals them, so every seed ends at 100%. On Verdant it never leaks. |
| none: the generalist wins both maps; every README `none` target holds | **met** (Dustfall 4/4 68%, Verdant 4/4 100%; the only misses are the three Rimeholm ones already in g4-after) |
| no new one-type wins; no tower above 60% | **met** (none flagged; "towers never used by a winning run": none) |
| Rimeholm Hard default generalist >= 2/4 | **met** (2/4) |

## Why the generalist target is out of reach with round/difficulty levers

- The default generalist does not leak swarms at any late pressure tested (speed up to x1.6 at r80,
  HP up to x3.4, +25% unit count on Verdant, pop cash x0.5 from r51). Its only failure mode is a boss
  leak (r80 Titan, r60/r70 Dreadnoughts), which is all-or-nothing: 4/4 at 100% flips straight to a
  loss at r80, with no setting in between that leaves it alive with lives lost.
- The same pressure kills the `none` generalist first. Dustfall `none` is already at its limit on
  r72 (fortified Bulwark wall + camo Prism rush): any late scaling that reaches r72 (from r50 or r60,
  even HP x1.24 / speed x1.12) costs it 1-2 of 4 seeds, and Rimeholm `default` loses its two winning
  seeds to the r60 Dreadnought once boss HP scales. Hence `fromRound: 72`.
- The gap between `none` and `default` is the hero. Under the same late pressure
  (`fromRound 50, hp 0.06, speed 0.02, popCash 0.5`), default with `--hero none` leaks on r64/r72 like
  `none` does, while `--research none` (hero kept) stays leak-free. Trimming Rook's command aura
  (1.1/1.2 -> 1.05/1.1) changed nothing, so the swarm insurance is in Rook's Airstrike / Rally or his
  own attack. Heroes are outside this card.
- Raising a round's unit count pays for itself: every layer is $1, so the ease floor 0.70 -> 0.89 and
  Verdant `roundPressure.hard` 1.15 both made drone-air WIN Verdant (2/2, 100%) and added a one-type
  win. Count levers need a matching income cut; HP/speed (this lever) do not.

## Tried and reverted (quick runs: Dustfall + Verdant Hard, 2-4 seeds)

| setting | effect |
|---|---|
| ease floor 0.70 -> 0.89 (r61-79 RBE +0-27%) | drone-air wins Verdant 2/2 at 100%; one-type wins 2 |
| Verdant roundPressure.hard 1.15 / 1.25 | drone-air and arc-cryo win Verdant; generalist unchanged |
| lateScaling from r50, hp 0.04-0.08, speed 0.01-0.015 | Verdant 4/4 count 6 -> 3-5, default generalist unchanged, Rimeholm default 0/4, Dustfall none 1-3/4 |
| + popCashMul 0.5-0.7 from r51 | default generalist 4/4 100% -> 2-3/4 (dies r80, no partial loss); none generalist dies r62-72 |
| lateScaling from r60, hp 0.02, speed 0.01 | Dustfall none generalist 2/4 (r72) |
| lateScaling from r72, hp 0.06, speed 0.03 | same as the shipped values on every cell tested |

The `popCashMul` option stays in the schema (optional, default 1, tested) as the genre's late income
drop, but no difficulty uses it.

---

# Balance report: g4-after-2

Generated by `npm run balance -- --map all --difficulty all --bots all --seeds 4 --loadout none,default --out docs/balance/g4-after-2.md` (content hash `6aef605b`). 720 matches (2 loadout(s) × 3 maps × 3 difficulties × 10 bots × 4 seeds), rounds 1–80, 475.2 s on 2 worker(s).

- Bots play with **everything unlocked** (no player-level or tower-XP gating) and a strict build
  order: they save for the next goal. They do not sell, and fire every ready ability during rounds.
- Loadout `none` = no hero, no research. `default` = each bot's own hero and 10-point research
  preset (listed under Bots).
- The sim is seed-insensitive in standard mode; the seed drives the planner's per-spot noise, so seeds
  are different tower layouts of the same build order.
- "Damage" = HP of every layer popped, credited to the tower that popped it (bosses count their full
  HP for the killing blow). Summed, it equals the RBE destroyed.
- A bot **wins** a cell when it wins ≥ 50% of its seeds.

## Summary

Cell: **WIN** + mean lives left (all seeds won), `k/n win` (some seeds), or the death round(s).

Loadout `none`:

| map · difficulty | generalist | pulse-spam | missile-sniper | eco-rush | arc-cryo | laser-boss | drone-air | naive | scatter | bulwark |
|---|---|---|---|---|---|---|---|---|---|---|
| dustfall-mine · easy | **WIN** 97% | r27 | **WIN** 95% | **WIN** 87% | r40 | **WIN** 97% | **WIN** 23% | r27 | **WIN** 67% | **WIN** 100% |
| dustfall-mine · medium | **WIN** 93% | r26–27 | r54 | **WIN** 49% | r38–40 | 3/4 win, r60 | r32–40 | r26–27 | 3/4 win, r40 | **WIN** 62% |
| dustfall-mine · hard | **WIN** 68% | r26 | r54 | r23–24 | r25–38 | r52–72 | r16–32 | r26 | r32–40 | r33–42 |
| verdant-hollow · easy | **WIN** 100% | r27–29 | **WIN** 98% | **WIN** 100% | **WIN** 96% | **WIN** 100% | **WIN** 89% | r28–29 | **WIN** 100% | **WIN** 100% |
| verdant-hollow · medium | **WIN** 100% | r27 | r54 | **WIN** 100% | **WIN** 86% | **WIN** 100% | r43–46 | r28 | **WIN** 99% | **WIN** 88% |
| verdant-hollow · hard | **WIN** 100% | r26 | r54 | **WIN** 64% | r40 | r72 | r42–46 | r27–28 | 1/4 win, r80 | r42–72 |
| rimeholm-colony · easy | **WIN** 76% | r29–30 | **WIN** 82% | **WIN** 82% | r34–38 | 3/4 win, r32 | r38–39 | r28 | r40 | r40 |
| rimeholm-colony · medium | 1/4 win, r40 | r27 | r27 | r25–27 | r32–38 | r29–60 | r31–32 | r27 | r35–40 | r35–38 |
| rimeholm-colony · hard | r20–26 | r26 | r17–18 | r20–23 | r25–27 | r27–60 | r24–26 | r26 | r31–32 | r28–30 |

Loadout `default`:

| map · difficulty | generalist | pulse-spam | missile-sniper | eco-rush | arc-cryo | laser-boss | drone-air | naive | scatter | bulwark |
|---|---|---|---|---|---|---|---|---|---|---|
| dustfall-mine · easy | **WIN** 100% | r27 | **WIN** 100% | **WIN** 100% | 3/4 win, r40 | **WIN** 100% | **WIN** 94% | r27 | **WIN** 100% | **WIN** 100% |
| dustfall-mine · medium | **WIN** 100% | r26–27 | **WIN** 100% | **WIN** 100% | r40 | **WIN** 100% | **WIN** 61% | r26–27 | **WIN** 96% | **WIN** 100% |
| dustfall-mine · hard | **WIN** 100% | r26 | **WIN** 91% | **WIN** 100% | r40 | r67–72 | r16–80 | r26 | r40–80 | **WIN** 100% |
| verdant-hollow · easy | **WIN** 100% | r29 | **WIN** 100% | **WIN** 100% | **WIN** 100% | **WIN** 100% | **WIN** 100% | r28–29 | **WIN** 100% | **WIN** 100% |
| verdant-hollow · medium | **WIN** 100% | r27 | **WIN** 100% | **WIN** 100% | **WIN** 100% | **WIN** 100% | **WIN** 100% | r28 | **WIN** 100% | **WIN** 100% |
| verdant-hollow · hard | **WIN** 100% | r26 | **WIN** 100% | **WIN** 100% | r80 | r72 | r80 | r27–28 | 3/4 win, r80 | **WIN** 100% |
| rimeholm-colony · easy | **WIN** 90% | r30–32 | **WIN** 94% | **WIN** 100% | r38–40 | **WIN** 100% | 2/4 win, r40 | r28 | **WIN** 41% | **WIN** 43% |
| rimeholm-colony · medium | 2/4 win, r40 | r27–28 | **WIN** 99% | **WIN** 89% | r34–40 | **WIN** 79% | r39–40 | r27 | r40 | 1/4 win, r40 |
| rimeholm-colony · hard | 2/4 win, r40 | r26 | 2/4 win, r27 | 1/4 win, r23 | r34–38 | r62–67 | r32–40 | r26 | r40 | r40 |

## Targets (PLAN §3.5)

| loadout | difficulty | map | target | result | detail |
|---|---|---|---|---|---|
| none | easy | dustfall-mine | Easy: beatable by most bots (> half) | met | 7/10 bots win (generalist, missile-sniper, eco-rush, laser-boss, drone-air, scatter, bulwark) |
| none | medium | dustfall-mine | Medium: beatable by ≥ 2 strategies | met | 5 strategies win (generalist, eco-rush, laser-boss, scatter, bulwark) |
| none | hard | dustfall-mine | Hard: naive bot dies by ~r30 (r24–r36) | met | median death r26 |
| none | hard | dustfall-mine | Hard: a good mixed strategy (generalist) wins | met | 4/4 seeds |
| none | hard | dustfall-mine | Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > 80%) | met | 4 winning runs, none one-type |
| none | easy | verdant-hollow | Easy: beatable by most bots (> half) | met | 8/10 bots win (generalist, missile-sniper, eco-rush, arc-cryo, laser-boss, drone-air, scatter, bulwark) |
| none | medium | verdant-hollow | Medium: beatable by ≥ 2 strategies | met | 6 strategies win (generalist, eco-rush, arc-cryo, laser-boss, scatter, bulwark) |
| none | hard | verdant-hollow | Hard: naive bot dies by ~r30 (r24–r36) | met | median death r27 |
| none | hard | verdant-hollow | Hard: a good mixed strategy (generalist) wins | met | 4/4 seeds |
| none | hard | verdant-hollow | Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > 80%) | met | 9 winning runs, none one-type |
| none | easy | rimeholm-colony | Easy: beatable by most bots (> half) | **MISSED** | 4/10 bots win (generalist, missile-sniper, eco-rush, laser-boss) |
| none | medium | rimeholm-colony | Medium: beatable by ≥ 2 strategies | **MISSED** | 0 strategies win (none) |
| none | hard | rimeholm-colony | Hard: naive bot dies by ~r30 (r24–r36) | met | median death r26 |
| none | hard | rimeholm-colony | Hard: a good mixed strategy (generalist) wins | **MISSED** | median death r26, 0/4 wins |
| none | hard | rimeholm-colony | Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > 80%) | met | 0 winning runs, none one-type |
| default | easy | dustfall-mine | Easy: beatable by most bots (> half) | met | 8/10 bots win (generalist, missile-sniper, eco-rush, arc-cryo, laser-boss, drone-air, scatter, bulwark) |
| default | medium | dustfall-mine | Medium: beatable by ≥ 2 strategies | met | 7 strategies win (generalist, missile-sniper, eco-rush, laser-boss, drone-air, scatter, bulwark) |
| default | hard | dustfall-mine | Hard: naive bot dies by ~r30 (r24–r36) | met | median death r26 |
| default | hard | dustfall-mine | Hard: a good mixed strategy (generalist) wins | met | 4/4 seeds |
| default | hard | dustfall-mine | Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > 80%) | met | 16 winning runs, none one-type |
| default | easy | verdant-hollow | Easy: beatable by most bots (> half) | met | 8/10 bots win (generalist, missile-sniper, eco-rush, arc-cryo, laser-boss, drone-air, scatter, bulwark) |
| default | medium | verdant-hollow | Medium: beatable by ≥ 2 strategies | met | 8 strategies win (generalist, missile-sniper, eco-rush, arc-cryo, laser-boss, drone-air, scatter, bulwark) |
| default | hard | verdant-hollow | Hard: naive bot dies by ~r30 (r24–r36) | met | median death r27 |
| default | hard | verdant-hollow | Hard: a good mixed strategy (generalist) wins | met | 4/4 seeds |
| default | hard | verdant-hollow | Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > 80%) | met | 19 winning runs, none one-type |
| default | easy | rimeholm-colony | Easy: beatable by most bots (> half) | met | 7/10 bots win (generalist, missile-sniper, eco-rush, laser-boss, drone-air, scatter, bulwark) |
| default | medium | rimeholm-colony | Medium: beatable by ≥ 2 strategies | met | 4 strategies win (generalist, missile-sniper, eco-rush, laser-boss) |
| default | hard | rimeholm-colony | Hard: naive bot dies by ~r30 (r24–r36) | met | median death r26 |
| default | hard | rimeholm-colony | Hard: a good mixed strategy (generalist) wins | met | 2/4 seeds |
| default | hard | rimeholm-colony | Hard: no single tower type wins alone (no single-tower bot wins; no win with one type > 80%) | met | 5 winning runs, none one-type |

## Flags

### Dominance: one tower type > 60% of damage across winning runs

None.

Damage share of winning runs (each run weighted equally):

| loadout | scope | winning runs | top damage |
|---|---|---|---|
| none | all | 131 | Sniper 31%, Pulse 19%, Laser 19%, Missile 13%, Drone 6% |
| none | easy | 75 | Sniper 30%, Pulse 24%, Laser 16%, Missile 12%, Drone 8% |
| none | medium | 43 | Sniper 30%, Laser 25%, Pulse 15%, Missile 10%, Arc 8% |
| none | hard | 13 | Sniper 40%, Missile 28%, Laser 15%, Pulse 6%, Arc 5% |
| none | dustfall-mine easy | 28 | Sniper 29%, Pulse 27%, Laser 18%, Drone 10%, Missile 7% |
| none | dustfall-mine medium | 18 | Sniper 35%, Laser 29%, Pulse 17%, Missile 6%, Drone 5% |
| none | dustfall-mine hard | 4 | Sniper 40%, Missile 20%, Laser 20%, Arc 9%, Pulse 8% |
| none | verdant-hollow easy | 32 | Pulse 25%, Sniper 24%, Laser 13%, Missile 11%, Drone 9% |
| none | verdant-hollow medium | 24 | Sniper 26%, Laser 22%, Pulse 13%, Missile 12%, Arc 11% |
| none | verdant-hollow hard | 9 | Sniper 40%, Missile 32%, Laser 13%, Pulse 5%, Scatter 4% |
| none | rimeholm-colony easy | 15 | Sniper 42%, Missile 23%, Laser 17%, Pulse 16%, Cryo 2% |
| none | rimeholm-colony medium | 1 | Sniper 47%, Missile 33%, Pulse 11%, Cryo 3%, Arc 3% |
| default | all | 204 | Sniper 33%, Pulse 17%, Laser 14%, Missile 12%, Drone 8% |
| default | easy | 89 | Sniper 26%, Pulse 26%, Laser 11%, Missile 9%, Drone 8% |
| default | medium | 75 | Sniper 32%, Laser 17%, Pulse 12%, Missile 12%, Drone 11% |
| default | hard | 40 | Sniper 50%, Missile 21%, Laser 11%, Pulse 6%, Drone 4% |
| default | dustfall-mine easy | 31 | Pulse 28%, Sniper 25%, Laser 13%, Arc 9%, Drone 9% |
| default | dustfall-mine medium | 28 | Sniper 34%, Laser 19%, Pulse 14%, Drone 14%, Missile 7% |
| default | dustfall-mine hard | 16 | Sniper 53%, Missile 17%, Laser 11%, Pulse 7%, Drone 5% |
| default | verdant-hollow easy | 32 | Pulse 26%, Sniper 23%, Drone 10%, Laser 9%, Missile 9% |
| default | verdant-hollow medium | 32 | Sniper 28%, Laser 14%, Drone 13%, Pulse 12%, Missile 12% |
| default | verdant-hollow hard | 19 | Sniper 45%, Missile 22%, Laser 12%, Pulse 6%, Scatter 5% |
| default | rimeholm-colony easy | 26 | Sniper 31%, Pulse 22%, Laser 12%, Missile 12%, Scatter 9% |
| default | rimeholm-colony medium | 15 | Sniper 39%, Laser 22%, Missile 21%, Pulse 8%, Vega 7% |
| default | rimeholm-colony hard | 5 | Sniper 54%, Missile 33%, Laser 5%, Pulse 3%, Vega 2% |

### Towers never used by a winning run

| loadout | scope | winning runs | never used |
|---|---|---|---|
| none | all | 131 | none |
| none | easy | 75 | none |
| none | medium | 43 | none |
| none | hard | 13 | none |
| default | all | 204 | none |
| default | easy | 89 | none |
| default | medium | 75 | none |
| default | hard | 40 | none |

### Wall rounds: ≥ 70% of the runs that played the round lost ≥ 25% of their lives in it (dying counts)

| loadout | map | difficulty | round | runs hit |
|---|---|---|---|---|
| none | rimeholm-colony | medium | r40 | 7/10 |
| none | rimeholm-colony | hard | r26 | 23/28 |

### Runaway rounds: live units above the runner cap (match stopped, counted as lost)

None.

## Details

### dustfall-mine · easy · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r40 | 97% | r16 (6.0) | detection r12, detection-2 r15, plated r17, boss r31, air r39 | Sniper 37%, Pulse 37%, Arc 9% | 5.0k / 17.4k / — / — | ground-0 6 | 61 (r37) |
| pulse-spam | 0/4 | r27 | 0% | r26 (79.0) | plated r17, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 201 | 44 (r21) |
| missile-sniper | 4/4 | r40 | 95% | r17 (8.5) | detection r16, plated r21, boss r31 | Sniper 71%, Missile 29% | 5.0k / 17.4k / — / — | air 9, ground-0 1 | 56 (r37) |
| eco-rush | 4/4 | r40 | 87% | r16 (11.3) | detection r17, plated r18, boss r27 | Sniper 43%, Pulse 34%, Missile 13% | 7.2k / 29.0k / — / — | ground-0 26 | 62 (r37) |
| arc-cryo | 0/4 | r40 | 0% | r40 (118.5) | detection r6, plated r22, boss r28 | Arc 63%, Pulse 25%, Cryo 12% | 5.0k / 16.8k / — / — | ground-0 552, air 3 | 92 (r38) |
| laser-boss | 4/4 | r40 | 97% | r37 (4.3) | detection r19, boss r31 | Laser 87%, Pulse 13% | 5.0k / 17.4k / — / — | ground-0 5 | 56 (r40) |
| drone-air | 4/4 | r40 | 23% | r32 (42.3) | detection r18, detection-2 r22, boss r34 | Drone 60%, Pulse 26%, Sniper 9% | 5.0k / 17.3k / — / — | ground-0 154 | 61 (r37) |
| naive | 0/4 | r27 | 0% | r26 (78.8) | — | Pulse 89%, Scatter 11% | 5.0k / — / — / — | ground-0 201 | 44 (r21) |
| scatter | 4/4 | r40 | 67% | r32 (47.3) | detection r17, detection-2 r19, plated r28, air r25, boss r36, air-2 r40, air-3 — | Pulse 38%, Scatter 29%, Sniper 22% | 5.0k / 17.4k / — / — | ground-0 67 | 61 (r37) |
| bulwark | 4/4 | r40 | 100% | r23 (0.5) | pulse-wall r14, detection r17, detection-2 r19, laser r30, boss —, air — | Pulse 43%, Sniper 25%, Laser 19% | 5.0k / 17.4k / — / — | ground-0 1 | 61 (r37) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r16 6.0
- pulse-spam: r22 16, r23 27, r24 24, r26 79, r27 54
- missile-sniper: r17 8.5, r24 0.8
- eco-rush: r13 2.8, r14 4.5, r15 7.0, r16 11, r18 0.5
- arc-cryo: r13 1.5, r14 2.8, r16 2.5, r17 2.8, r22 5.3, r25 12, r38 55, r40 119
- laser-boss: r37 4.3, r38 1.0
- drone-air: r11 1.8, r12 1.8, r13 10, r14 12, r15 4.0, r16 0.8, r18 2.3, r26 3.3, r32 42, r35 16, r37 1.0, r39 19, r40 39
- naive: r14 1.0, r16 3.3, r18 0.8, r22 14, r23 27, r24 20, r26 79, r27 55
- scatter: r26 9.8, r27 9.5, r32 47, r33 0.5
- bulwark: r23 0.5

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 94 | 61 | 30 | 14 | 9 | 5 | 3 | 3 | 2 |
| air | 100 | 72 | 41 | 27 | 21 | 20 | 9 | 2 | 0 | 0 |

### dustfall-mine · medium · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r60 | 93% | r16 (3.5) | detection r14, detection-2 r17, plated r19, boss r34, air r41 | Sniper 43%, Pulse 21%, Laser 13% | 5.0k / 17.4k / 47.2k / — | ground-0 10, air 1 | 90 (r58) |
| pulse-spam | 0/4 | r27 | 0% | r26 (79.0) | plated r19, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 151 | 44 (r21) |
| missile-sniper | 0/4 | r54 | 0% | r54 (78.5) | detection r17, plated r23, boss r34 | Sniper 63%, Missile 37% | 5.0k / 17.3k / — / — | air 99, ground-0 60 | 81 (r47) |
| eco-rush | 4/4 | r60 | 49% | r16 (22.5) | detection r17, plated r21, boss r30 | Sniper 50%, Missile 18%, Pulse 16% | 6.4k / 27.4k / 67.6k / — | ground-0 77 | 112 (r60) |
| arc-cryo | 0/4 | r40 | 0% | r38 (52.3) | detection r7, plated r24, boss r30 | Arc 60%, Pulse 26%, Cryo 15% | 5.0k / 16.8k / — / — | ground-0 470, air 3 | 103 (r38) |
| laser-boss | 3/4 | r60 | 44% | r60 (58.0) | detection r21, boss r33 | Laser 94%, Pulse 6% | 5.0k / 17.4k / 47.1k / — | ground-0 85 | 83 (r47) |
| drone-air | 0/4 | r32 | 0% | r32 (35.3) | detection r19, detection-2 r24, boss — | Drone 50%, Pulse 33%, Sniper 11% | 5.0k / 16.9k / — / — | ground-0 152 | 66 (r38) |
| naive | 0/4 | r26 | 0% | r26 (73.8) | — | Pulse 89%, Scatter 11% | 5.0k / — / — / — | ground-0 151 | 44 (r21) |
| scatter | 3/4 | r60 | 22% | r32 (47.5) | detection r19, detection-2 r21, plated r30, air r25, boss r38, air-2 —, air-3 — | Sniper 29%, Pulse 26%, Scatter 21% | 5.0k / 17.3k / 47.1k / — | ground-0 119, air 1 | 84 (r47) |
| bulwark | 4/4 | r60 | 62% | r40 (33.0) | pulse-wall r16, detection r19, detection-2 r21, laser r33, boss r47, air r52 | Sniper 42%, Laser 25%, Pulse 20% | 5.0k / 17.4k / 47.2k / — | ground-0 57 | 81 (r47) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r15 1.5, r16 3.5, r18 3.5, r26 1.5, r54 1.3
- pulse-spam: r14 0.8, r22 15, r23 27, r24 23, r26 79, r27 7.0
- missile-sniper: r17 12, r24 1.5, r26 33, r27 26, r54 79
- eco-rush: r11 2.3, r13 2.8, r14 4.5, r15 7.0, r16 23, r18 5.0, r20 6.8, r22 2.8, r23 13, r24 2.5, r25 0.8, r26 7.0
- arc-cryo: r11 1.8, r13 3.8, r14 3.5, r15 2.3, r16 14, r17 2.8, r18 1.0, r20 2.0, r22 6.8, r24 1.0, r25 16, r27 2.0, r28 7.3, r34 1.3, r37 1.5, r38 52, r39 3.7, r40 39
- laser-boss: r37 4.3, r38 1.0, r44 7.5, r47 7.3, r48 6.5, r60 58
- drone-air: r11 3.0, r12 4.0, r13 21, r14 17, r15 8.5, r16 18, r20 2.0, r22 0.5, r23 9.5, r24 4.8, r26 1.3, r32 35, r35 17, r39 21, r40 14
- naive: r14 1.0, r16 2.3, r18 2.3, r20 2.0, r22 15, r23 30, r24 20, r26 74, r27 10
- scatter: r13 2.0, r17 1.0, r26 11, r27 12, r28 2.8, r32 48, r33 0.5, r35 3.0, r40 30, r42 11
- bulwark: r14 0.8, r16 1.0, r26 14, r27 5.8, r32 2.5, r40 33

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 88 | 52 | 27 | 13 | 9 | 5 | 3 | 2 | 2 |
| air | 100 | 75 | 42 | 28 | 21 | 21 | 11 | 4 | 2 | 1 |

### dustfall-mine · hard · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r80 | 68% | r26 (12.3) | detection r15, detection-2 r18, plated r21, boss r36, air r41 | Sniper 40%, Missile 20%, Laser 20% | 5.0k / 17.4k / 47.2k / 130.0k | ground-0 32 | 166 (r72) |
| pulse-spam | 0/4 | r26 | 0% | r26 (28.3) | plated r20, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 102 | 44 (r21) |
| missile-sniper | 0/4 | r54 | 0% | r26 (33.5) | detection r17, plated r24, boss r36 | Sniper 62%, Missile 38% | 5.0k / 17.3k / — / — | air 39, ground-0 62 | 81 (r47) |
| eco-rush | 0/4 | r24 | 0% | r16 (22.5) | detection r18, plated r22, boss — | Pulse 86%, Sniper 11%, Missile 3% | 6.1k / — / — / — | ground-0 101 | 53 (r22) |
| arc-cryo | 0/4 | r25 | 0% | r25 (34.5) | detection r8, plated r25, boss — | Arc 43%, Pulse 37%, Cryo 19% | 5.0k / — / — / — | ground-0 100, air 3 | 86 (r38) |
| laser-boss | 0/4 | r60 | 0% | r72 (51.0) | detection r22, boss r35 | Laser 93%, Pulse 7% | 5.0k / 17.4k / 47.1k / — | ground-0 103 | 138 (r72) |
| drone-air | 0/4 | r20 | 0% | r13 (21.3) | detection —, detection-2 —, boss — | Pulse 55%, Drone 35%, Sniper 7% | 4.9k / — / — / — | ground-0 102 | 58 (r25) |
| naive | 0/4 | r26 | 0% | r26 (32.0) | — | Pulse 88%, Scatter 12% | 5.0k / — / — / — | ground-0 102 | 49 (r25) |
| scatter | 0/4 | r32 | 0% | r32 (40.5) | detection r18, detection-2 r21, plated r31, air r25, boss —, air-2 —, air-3 — | Pulse 47%, Scatter 32%, Sniper 15% | 5.0k / 16.9k / — / — | ground-0 101, air 0 | 68 (r37) |
| bulwark | 0/4 | r40 | 0% | r32 (55.3) | pulse-wall r16, detection r20, detection-2 r23, laser r31, boss —, air — | Pulse 55%, Sniper 16%, Laser 16% | 5.0k / 17.2k / — / — | ground-0 100 | 60 (r37) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r15 1.0, r16 5.0, r18 5.8, r20 3.0, r23 1.8, r26 12, r27 2.0, r33 1.0
- pulse-spam: r14 1.5, r16 1.0, r20 1.0, r22 18, r23 27, r24 24, r26 28
- missile-sniper: r17 22, r20 0.8, r24 0.8, r26 34, r27 27, r54 16
- eco-rush: r11 16, r12 1.8, r13 13, r14 4.5, r15 7.0, r16 23, r18 3.5, r20 6.5, r21 1.5, r23 9.8, r24 19
- arc-cryo: r11 1.8, r12 3.8, r13 3.8, r14 4.5, r15 4.3, r16 16, r17 3.8, r18 3.5, r20 1.0, r22 12, r24 1.0, r25 35, r27 6.0, r28 0.5, r38 27
- laser-boss: r37 5.8, r38 1.0, r44 7.5, r47 13, r48 9.5, r52 1.0, r60 33, r62 42, r69 16, r72 51
- drone-air: r11 3.0, r12 4.0, r13 21, r14 17, r15 19, r16 15, r17 1.3, r18 8.0, r20 7.0, r23 6.5, r24 0.5, r31 4.5, r32 7.5
- naive: r14 1.0, r16 3.8, r18 1.3, r20 2.0, r22 11, r23 30, r24 20, r26 32
- scatter: r13 1.5, r14 5.5, r26 12, r27 11, r28 9.8, r31 7.3, r32 41, r33 2.5, r35 2.0, r40 21
- bulwark: r14 1.5, r16 1.0, r26 15, r27 8.5, r32 55, r33 3.3, r40 8.3, r42 19

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 95 | 64 | 36 | 18 | 13 | 7 | 3 | 3 | 2 |
| air | 100 | 78 | 49 | 35 | 27 | 27 | 13 | 3 | 1 | 0 |

### verdant-hollow · easy · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r40 | 100% | — | detection r12, detection-2 r15, plated r17, boss r31, air r39 | Sniper 34%, Missile 29%, Pulse 28% | 5.0k / 17.4k / — / — | — | 61 (r40) |
| pulse-spam | 0/4 | r27 | 0% | r26 (78.8) | plated r17, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 201 | 44 (r21) |
| missile-sniper | 4/4 | r40 | 98% | r17 (4.5) | detection r16, plated r21, boss r31 | Sniper 66%, Missile 34% | 5.0k / 17.4k / — / — | air 5 | 57 (r40) |
| eco-rush | 4/4 | r40 | 100% | — | detection r17, plated r18, boss r27 | Sniper 41%, Pulse 29%, Missile 25% | 7.2k / 29.0k / — / — | — | 61 (r37) |
| arc-cryo | 4/4 | r40 | 96% | r40 (6.5) | detection r6, plated r22, boss r28 | Arc 43%, Cryo 32%, Pulse 25% | 5.0k / 17.4k / — / — | air 1, ground-0 7 | 102 (r38) |
| laser-boss | 4/4 | r40 | 100% | — | detection r19, boss r31 | Laser 83%, Pulse 17% | 5.0k / 17.4k / — / — | — | 62 (r37) |
| drone-air | 4/4 | r40 | 89% | r32 (17.0) | detection r18, detection-2 r22, boss r34 | Drone 59%, Pulse 28%, Sniper 9% | 5.0k / 17.4k / — / — | ground-0 23 | 69 (r37) |
| naive | 0/4 | r28 | 0% | r28 (86.8) | — | Pulse 65%, Scatter 35% | 5.0k / — / — / — | ground-0 209 | 44 (r21) |
| scatter | 4/4 | r40 | 100% | — | detection r17, detection-2 r19, plated r28, air r25, boss r36, air-2 r40, air-3 — | Scatter 46%, Pulse 28%, Sniper 19% | 5.0k / 17.4k / — / — | — | 60 (r37) |
| bulwark | 4/4 | r40 | 100% | — | pulse-wall r14, detection r17, detection-2 r19, laser r30, boss —, air — | Pulse 46%, Sniper 23%, Laser 15% | 5.0k / 17.4k / — / — | — | 67 (r40) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 12, r23 27, r24 13, r26 79, r27 69, r29 2.0
- missile-sniper: r17 4.5
- eco-rush: none
- arc-cryo: r17 1.3, r40 6.5
- laser-boss: none
- drone-air: r32 17, r37 3.5, r39 2.3
- naive: r22 7.5, r23 27, r24 9.5, r26 38, r27 29, r28 87, r29 5.5
- scatter: none
- bulwark: none

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 83 | 19 | 9 | 8 | 6 | 4 | 3 | 3 | 1 |
| air | 100 | 89 | 81 | 81 | 71 | 57 | 6 | 2 | 0 | 0 |

### verdant-hollow · medium · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r60 | 100% | — | detection r14, detection-2 r17, plated r19, boss r34, air r41 | Sniper 41%, Missile 32%, Pulse 12% | 5.0k / 17.4k / 47.2k / — | — | 88 (r60) |
| pulse-spam | 0/4 | r27 | 0% | r26 (78.8) | plated r19, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 151 | 44 (r21) |
| missile-sniper | 0/4 | r54 | 0% | r54 (84.8) | detection r17, plated r23, boss r34 | Sniper 61%, Missile 39% | 5.0k / 17.4k / — / — | air 104, ground-0 49 | 77 (r47) |
| eco-rush | 4/4 | r60 | 100% | — | detection r17, plated r21, boss r30 | Sniper 49%, Missile 29%, Pulse 13% | 6.4k / 27.5k / 67.7k / — | — | 83 (r47) |
| arc-cryo | 4/4 | r60 | 86% | r40 (13.5) | detection r7, plated r24, boss r30 | Arc 57%, Cryo 30%, Pulse 14% | 5.0k / 17.4k / 47.2k / — | air 1, ground-0 20 | 136 (r60) |
| laser-boss | 4/4 | r60 | 100% | — | detection r21, boss r33 | Laser 92%, Pulse 8% | 5.0k / 17.4k / 47.2k / — | — | 138 (r60) |
| drone-air | 0/4 | r46 | 0% | r42 (79.5) | detection r19, detection-2 r23, boss r37 | Drone 60%, Pulse 27%, Sniper 9% | 5.0k / 17.4k / — / — | ground-0 152 | 73 (r38) |
| naive | 0/4 | r28 | 0% | r28 (42.3) | — | Pulse 70%, Scatter 30% | 5.0k / — / — / — | ground-0 160 | 44 (r21) |
| scatter | 4/4 | r60 | 99% | r37 (1.0) | detection r19, detection-2 r21, plated r30, air r25, boss r38, air-2 r41, air-3 r46 | Scatter 32%, Sniper 29%, Pulse 12% | 5.0k / 17.4k / 47.2k / — | air 1 | 97 (r60) |
| bulwark | 4/4 | r60 | 88% | r26 (8.3) | pulse-wall r16, detection r19, detection-2 r21, laser r33, boss r47, air r52 | Sniper 38%, Laser 24%, Pulse 21% | 5.0k / 17.4k / 47.2k / — | ground-0 18 | 102 (r60) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 11, r23 27, r24 13, r26 79, r27 21
- missile-sniper: r17 16, r26 26, r27 23, r54 85
- eco-rush: none
- arc-cryo: r17 1.3, r40 14, r44 1.5, r55 5.3
- laser-boss: none
- drone-air: r32 16, r35 2.0, r37 7.5, r39 5.8, r42 80, r43 4.5, r46 46
- naive: r22 7.0, r23 27, r24 7.3, r26 38, r27 29, r28 42
- scatter: r37 1.0
- bulwark: r26 8.3, r27 4.5, r32 2.5, r46 2.3

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 72 | 23 | 11 | 9 | 8 | 5 | 4 | 3 | 1 |
| air | 100 | 88 | 80 | 75 | 60 | 44 | 8 | 3 | 2 | 1 |

### verdant-hollow · hard · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r80 | 100% | — | detection r15, detection-2 r18, plated r21, boss r36, air r41 | Sniper 37%, Missile 36%, Laser 13% | 5.0k / 17.4k / 47.2k / 130.1k | — | 219 (r80) |
| pulse-spam | 0/4 | r26 | 0% | r26 (48.5) | plated r20, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 101 | 44 (r21) |
| missile-sniper | 0/4 | r54 | 0% | r27 (26.5) | detection r17, plated r25, boss r36 | Sniper 59%, Missile 41% | 5.0k / 17.3k / — / — | air 49, ground-0 52 | 77 (r47) |
| eco-rush | 4/4 | r80 | 64% | r26 (33.3) | detection r18, plated r22, boss r32 | Sniper 43%, Missile 34%, Laser 14% | 6.2k / 26.9k / 67.1k / 160.4k | ground-0 36 | 165 (r80) |
| arc-cryo | 0/4 | r40 | 0% | r40 (96.3) | detection r8, plated r25, boss r31 | Arc 42%, Cryo 30%, Pulse 28% | 5.0k / 17.0k / — / — | air 3, ground-0 102 | 102 (r38) |
| laser-boss | 0/4 | r72 | 0% | r72 (95.3) | detection r22, boss r35 | Laser 96%, Pulse 4% | 5.0k / 17.4k / 47.2k / — | ground-0 102 | 153 (r72) |
| drone-air | 0/4 | r42 | 0% | r42 (41.5) | detection r20, detection-2 r24, boss r37 | Drone 56%, Pulse 30%, Sniper 9% | 5.0k / 17.4k / — / — | ground-0 102 | 69 (r38) |
| naive | 0/4 | r27 | 0% | r26 (43.3) | — | Pulse 72%, Scatter 28% | 5.0k / — / — / — | ground-0 102 | 44 (r21) |
| scatter | 1/4 | r80 | 19% | r80 (76.8) | detection r19, detection-2 r21, plated r31, air r25, boss r38, air-2 r41, air-3 r48 | Sniper 36%, Scatter 35%, Missile 9% | 5.0k / 17.4k / 47.2k / 128.9k | air 1, ground-0 82 | 156 (r70) |
| bulwark | 0/4 | r60 | 0% | r32 (43.3) | pulse-wall r16, detection r20, detection-2 r23, laser r31, boss —, air — | Sniper 37%, Pulse 24%, Laser 24% | 5.0k / 17.4k / 47.0k / — | ground-0 101 | 192 (r72) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 9.3, r23 27, r24 15, r26 49
- missile-sniper: r17 25, r24 1.3, r26 24, r27 27, r54 24
- eco-rush: r24 0.8, r26 33, r27 2.0
- arc-cryo: r17 1.3, r20 1.5, r22 1.0, r40 96
- laser-boss: r67 4.8, r72 95
- drone-air: r26 0.8, r32 16, r35 4.8, r37 12, r39 2.3, r40 23, r42 42, r46 1.0
- naive: r22 7.0, r23 27, r24 5.0, r26 43, r27 14, r28 16
- scatter: r17 0.5, r37 0.5, r40 3.3, r80 77
- bulwark: r26 5.8, r27 7.3, r32 43, r42 20, r46 1.7, r60 19, r72 17

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 67 | 18 | 11 | 9 | 8 | 5 | 3 | 2 | 1 |
| air | 100 | 85 | 74 | 66 | 53 | 42 | 7 | 2 | 1 | 0 |

### rimeholm-colony · easy · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r40 | 76% | r40 (43.0) | detection r13, detection-2 r16, plated r18, boss r33, air r40 | Sniper 41%, Missile 28%, Pulse 22% | 4.7k / 15.8k / — / — | ground-1 3, ground-0 46 | 54 (r40) |
| pulse-spam | 0/4 | r29 | 0% | r26 (59.3) | plated r18, boss — | Pulse 100% | 4.7k / — / — / — | ground-0 102, ground-1 100 | 49 (r25) |
| missile-sniper | 4/4 | r40 | 82% | r26 (21.8) | detection r16, plated r22, boss r33 | Sniper 71%, Missile 29% | 4.7k / 15.9k / — / — | air 11, ground-0 13, ground-1 12 | 50 (r40) |
| eco-rush | 4/4 | r40 | 82% | r16 (18.8) | detection r18, plated r19, boss r28 | Sniper 45%, Missile 29%, Pulse 25% | 6.8k / 27.2k / — / — | ground-1 19, ground-0 13, air 5 | 49 (r37) |
| arc-cryo | 0/4 | r38 | 0% | r38 (96.3) | detection r6, plated r23, boss r29 | Cryo 52%, Arc 30%, Pulse 18% | 4.7k / — / — / — | ground-0 99, ground-1 106, air 1 | 68 (r38) |
| laser-boss | 3/4 | r40 | 51% | r40 (60.0) | detection r20, boss r32 | Laser 84%, Pulse 16% | 4.7k / 15.8k / — / — | ground-0 73, ground-1 26 | 57 (r37) |
| drone-air | 0/4 | r39 | 0% | r32 (55.0) | detection r19, detection-2 r23, boss r36 | Drone 52%, Pulse 33%, Sniper 12% | 4.7k / — / — / — | ground-1 104, ground-0 97 | 62 (r38) |
| naive | 0/4 | r28 | 0% | r26 (64.0) | — | Scatter 54%, Pulse 46% | 4.7k / — / — / — | ground-1 108, ground-0 106 | 45 (r27) |
| scatter | 0/4 | r40 | 0% | r40 (78.3) | detection r18, detection-2 r20, plated r29, air r26, boss r37, air-2 —, air-3 — | Scatter 58%, Sniper 22%, Pulse 17% | 4.7k / 15.4k / — / — | ground-1 102, ground-0 105, air 2 | 62 (r38) |
| bulwark | 0/4 | r40 | 0% | r40 (90.0) | pulse-wall r14, detection r18, detection-2 r20, laser r32, boss —, air — | Pulse 54%, Sniper 28%, Drone 10% | 4.7k / 15.4k / — / — | ground-0 111, ground-1 96 | 58 (r36) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r16 2.5, r18 1.0, r24 0.5, r26 1.5, r40 43
- pulse-spam: r22 15, r23 24, r24 15, r26 59, r27 54, r28 10, r29 22, r30 1.5
- missile-sniper: r17 7.5, r23 3.0, r24 3.3, r26 22
- eco-rush: r14 2.5, r15 5.8, r16 19, r18 2.5, r20 5.0, r22 2.0
- arc-cryo: r13 2.0, r22 8.8, r25 12, r26 5.0, r27 18, r28 1.8, r32 19, r33 19, r34 18, r37 32, r38 96
- laser-boss: r22 5.0, r23 3.0, r24 3.0, r26 8.8, r27 7.5, r28 3.0, r29 5.0, r30 6.0, r32 8.8, r37 4.7, r40 60
- drone-air: r13 0.5, r15 1.0, r16 3.0, r20 0.5, r23 1.3, r26 29, r27 20, r28 3.3, r29 6.8, r30 6.0, r32 55, r33 3.5, r34 0.8, r35 32, r37 14, r38 7.5, r39 23
- naive: r22 12, r23 24, r24 8.5, r26 64, r27 59, r28 33
- scatter: r17 1.5, r25 1.8, r26 17, r27 15, r28 1.3, r32 57, r33 2.5, r35 26, r40 78
- bulwark: r26 27, r27 23, r32 22, r35 18, r37 8.0, r38 2.0, r39 10, r40 90

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 91 | 81 | 70 | 58 | 40 | 25 | 9 | 5 | 3 |
| ground-1 | 100 | 91 | 82 | 74 | 59 | 40 | 22 | 7 | 4 | 3 |
| air | 100 | 81 | 46 | 18 | 7 | 4 | 3 | 1 | 1 | 1 |

### rimeholm-colony · medium · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 1/4 | r40 | 10% | r40 (28.0) | detection r14, detection-2 r18, plated r20, boss r35, air — | Sniper 39%, Missile 29%, Pulse 23% | 4.8k / 16.4k / 45.5k / — | ground-1 53, ground-0 77, air 8 | 73 (r60) |
| pulse-spam | 0/4 | r27 | 0% | r26 (61.0) | plated r20, boss — | Pulse 100% | 4.8k / — / — / — | ground-0 75, ground-1 76 | 51 (r25) |
| missile-sniper | 0/4 | r27 | 0% | r26 (34.0) | detection r18, plated r24, boss — | Sniper 73%, Missile 27% | 4.8k / — / — / — | ground-1 50, ground-0 52, air 49 | 46 (r25) |
| eco-rush | 0/4 | r26 | 0% | r26 (36.0) | detection r18, plated r22, boss — | Pulse 80%, Sniper 13%, Missile 7% | 5.9k / — / — / — | ground-1 75, ground-0 58, air 18 | 50 (r10) |
| arc-cryo | 0/4 | r33 | 0% | r38 (47.0) | detection r7, plated r25, boss r31 | Cryo 53%, Arc 25%, Pulse 22% | 4.8k / — / — / — | ground-0 63, ground-1 86, air 2 | 72 (r38) |
| laser-boss | 0/4 | r48 | 0% | r40 (75.7) | detection r22, boss — | Laser 88%, Pulse 12% | 4.8k / 16.6k / 44.9k / — | ground-1 40, ground-0 111 | 83 (r60) |
| drone-air | 0/4 | r32 | 0% | r32 (46.3) | detection r19, detection-2 r23, boss — | Pulse 45%, Drone 39%, Sniper 12% | 4.8k / — / — / — | ground-1 76, ground-0 76 | 57 (r31) |
| naive | 0/4 | r27 | 0% | r26 (62.0) | — | Pulse 53%, Scatter 47% | 4.8k / — / — / — | ground-1 76, ground-0 75 | 48 (r25) |
| scatter | 0/4 | r40 | 0% | r32 (56.3) | detection r18, detection-2 r21, plated r31, air r25, boss —, air-2 —, air-3 — | Scatter 59%, Pulse 23%, Sniper 16% | 4.8k / 16.1k / — / — | ground-0 88, ground-1 72, air 3 | 61 (r38) |
| bulwark | 0/4 | r37 | 0% | r32 (45.8) | pulse-wall r16, detection r20, detection-2 r22, laser r34, boss —, air — | Pulse 67%, Sniper 20%, Drone 5% | 4.8k / — / — / — | ground-0 74, ground-1 77 | 59 (r36) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r15 3.8, r16 9.0, r18 9.8, r20 14, r22 4.0, r23 1.5, r25 1.8, r26 25, r27 14, r31 0.5, r32 2.3, r34 8.0, r40 28, r42 14, r44 16
- pulse-spam: r22 17, r23 24, r24 17, r26 61, r27 32
- missile-sniper: r8 7.0, r15 1.0, r17 12, r18 1.0, r20 9.3, r21 16, r22 3.3, r23 17, r24 20, r26 34, r27 31
- eco-rush: r11 2.0, r12 1.0, r13 2.3, r14 2.5, r15 7.0, r16 19, r18 1.0, r20 16, r22 10, r23 29, r24 21, r25 6.5, r26 36, r27 13
- arc-cryo: r11 0.8, r13 2.0, r14 1.0, r15 4.5, r16 13, r20 1.8, r22 11, r25 27, r26 16, r27 17, r28 4.5, r29 3.8, r32 18, r33 14, r34 8.5, r37 12, r38 47
- laser-boss: r12 1.0, r22 6.3, r23 3.0, r24 3.0, r26 9.5, r27 8.3, r28 3.0, r29 4.3, r37 3.3, r40 76, r47 14, r48 8.0, r52 5.0, r60 67
- drone-air: r14 0.5, r15 1.8, r16 8.8, r20 4.3, r21 2.5, r22 2.0, r23 8.0, r24 4.3, r25 2.0, r26 29, r27 23, r28 8.3, r29 12, r30 8.3, r31 1.8, r32 46
- naive: r16 0.5, r22 12, r23 24, r24 12, r26 62, r27 41
- scatter: r13 1.8, r14 1.0, r17 2.5, r26 19, r27 22, r31 7.0, r32 56, r33 7.8, r35 20, r40 17
- bulwark: r16 0.8, r22 4.3, r23 0.8, r26 32, r27 25, r28 3.3, r29 2.8, r32 46, r33 7.8, r35 13, r37 15, r38 15

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 94 | 88 | 78 | 65 | 48 | 31 | 12 | 7 | 4 |
| ground-1 | 100 | 92 | 88 | 82 | 69 | 51 | 32 | 12 | 7 | 4 |
| air | 100 | 82 | 55 | 28 | 12 | 9 | 7 | 5 | 4 | 3 |

### rimeholm-colony · hard · loadout none

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 0/4 | r26 | 0% | r20 (28.3) | detection r15, detection-2 r18, plated —, boss —, air — | Pulse 59%, Sniper 22%, Missile 14% | 4.9k / — / — / — | ground-1 50, ground-0 34, air 18 | 60 (r10) |
| pulse-spam | 0/4 | r26 | 0% | r26 (33.3) | plated r20, boss — | Pulse 100% | 5.0k / — / — / — | ground-0 51, ground-1 51 | 57 (r25) |
| missile-sniper | 0/4 | r17 | 0% | r15 (26.5) | detection r17, plated —, boss — | Sniper 85%, Missile 15% | — / — / — / — | ground-0 27, ground-1 42, air 32 | 45 (r10) |
| eco-rush | 0/4 | r22 | 0% | r16 (25.5) | detection r18, plated —, boss — | Pulse 89%, Sniper 9%, Missile 2% | 6.1k / — / — / — | ground-1 43, ground-0 36, air 23 | 53 (r10) |
| arc-cryo | 0/4 | r26 | 0% | r25 (26.0) | detection r8, plated r25, boss — | Cryo 48%, Pulse 31%, Arc 21% | 5.0k / — / — / — | ground-1 57, ground-0 43, air 2 | 53 (r27) |
| laser-boss | 0/4 | r40 | 0% | r40 (61.7) | detection r22, boss — | Laser 84%, Pulse 16% | 5.0k / 17.2k / 46.3k / — | ground-0 73, ground-1 34 | 86 (r47) |
| drone-air | 0/4 | r24 | 0% | r23 (20.3) | detection r20, detection-2 r24, boss — | Pulse 58%, Drone 32%, Sniper 9% | 5.0k / — / — / — | ground-0 48, ground-1 52, air 1 | 57 (r25) |
| naive | 0/4 | r26 | 0% | r26 (47.8) | — | Pulse 55%, Scatter 45% | 5.0k / — / — / — | ground-1 55, ground-0 46 | 50 (r10) |
| scatter | 0/4 | r32 | 0% | r26 (27.3) | detection r18, detection-2 r21, plated r31, air r25, boss —, air-2 —, air-3 — | Scatter 53%, Pulse 32%, Sniper 11% | 5.0k / — / — / — | ground-1 54, ground-0 44, air 4 | 63 (r31) |
| bulwark | 0/4 | r29 | 0% | r27 (36.5) | pulse-wall r16, detection r20, detection-2 r23, laser —, boss —, air — | Pulse 85%, Sniper 10%, Drone 3% | 5.0k / — / — / — | ground-0 49, ground-1 51 | 55 (r25) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r13 4.0, r15 6.3, r16 19, r18 13, r20 28, r22 13, r23 3.7, r25 3.7, r26 19
- pulse-spam: r22 20, r23 27, r24 20, r26 33
- missile-sniper: r8 11, r9 12, r11 13, r12 0.5, r15 27, r16 12, r17 25, r18 3.0
- eco-rush: r11 2.0, r12 2.5, r13 4.3, r14 4.3, r15 7.3, r16 26, r18 6.0, r20 22, r21 12, r22 7.0, r23 25
- arc-cryo: r11 0.8, r12 2.3, r13 2.0, r14 1.0, r15 5.0, r16 17, r17 1.5, r20 1.5, r22 23, r23 3.8, r24 5.5, r25 26, r26 11, r27 12
- laser-boss: r7 2.3, r12 1.0, r22 6.3, r23 3.8, r24 3.0, r26 9.5, r27 1.0, r37 8.7, r40 62, r47 35, r52 6.0, r60 41
- drone-air: r13 0.5, r15 11, r16 15, r18 4.8, r20 13, r21 6.3, r22 6.8, r23 20, r24 18, r26 11
- naive: r16 1.5, r22 13, r23 27, r24 10, r26 48
- scatter: r13 1.8, r14 1.3, r16 1.0, r17 2.0, r18 2.3, r20 0.8, r23 0.8, r25 1.0, r26 27, r27 20, r28 5.3, r31 21, r32 21
- bulwark: r22 6.5, r23 1.5, r26 34, r27 37, r28 15, r29 8.3, r30 1.0

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 96 | 92 | 83 | 71 | 53 | 34 | 14 | 7 | 4 |
| ground-1 | 100 | 96 | 93 | 88 | 78 | 58 | 36 | 14 | 8 | 4 |
| air | 100 | 83 | 59 | 35 | 16 | 11 | 10 | 6 | 5 | 5 |

### dustfall-mine · easy · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r40 | 100% | — | detection r14, detection-2 r17, plated r19, boss r32, air r39 | Pulse 36%, Sniper 35%, Laser 9% | 5.1k / 17.5k / — / — | — | 59 (r37) |
| pulse-spam | 0/4 | r27 | 0% | r26 (79.0) | plated r17, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 206 | 44 (r21) |
| missile-sniper | 4/4 | r40 | 100% | — | detection r17, plated r22, boss r32 | Sniper 64%, Missile 23%, Vega 13% | 5.1k / 17.5k / — / — | — | 55 (r37) |
| eco-rush | 4/4 | r40 | 100% | r15 (6.0) | detection r17, plated r18, boss r27 | Sniper 43%, Pulse 34%, Missile 10% | 7.5k / 29.3k / — / — | ground-0 10 | 57 (r37) |
| arc-cryo | 3/4 | r40 | 69% | r40 (60.3) | detection r5, plated r23, boss r28 | Arc 62%, Pulse 24%, Rook 8% | 5.1k / 17.3k / — / — | ground-0 126 | 72 (r38) |
| laser-boss | 4/4 | r40 | 100% | — | detection r20, boss r31 | Laser 70%, Vega 18%, Pulse 12% | 5.1k / 17.5k / — / — | — | 55 (r37) |
| drone-air | 4/4 | r40 | 94% | r13 (13.0) | detection r19, detection-2 r22, boss r34 | Drone 57%, Pulse 27%, Sniper 8% | 5.1k / 17.5k / — / — | ground-0 42 | 59 (r37) |
| naive | 0/4 | r27 | 0% | r26 (78.8) | — | Pulse 89%, Scatter 11% | 5.0k / — / — / — | ground-0 201 | 44 (r21) |
| scatter | 4/4 | r40 | 100% | — | detection r18, detection-2 r20, plated r28, air r25, boss r36, air-2 r40, air-3 — | Pulse 39%, Scatter 24%, Sniper 21% | 5.1k / 17.5k / — / — | — | 62 (r40) |
| bulwark | 4/4 | r40 | 100% | — | pulse-wall r13, detection r17, detection-2 r19, laser r31, boss —, air — | Pulse 52%, Sniper 24%, Drone 10% | 5.1k / 17.5k / — / — | — | 62 (r40) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 18, r23 27, r24 24, r26 79, r27 57
- missile-sniper: none
- eco-rush: r13 1.3, r14 1.0, r15 6.0, r16 2.0
- arc-cryo: r13 1.0, r14 0.5, r38 2.0, r40 60
- laser-boss: none
- drone-air: r11 5.0, r12 2.0, r13 13, r14 5.5, r15 6.0, r16 7.5, r17 1.0, r18 1.8
- naive: r14 1.0, r16 3.3, r18 0.8, r22 14, r23 27, r24 20, r26 79, r27 55
- scatter: none
- bulwark: none

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 93 | 53 | 21 | 9 | 5 | 3 | 2 | 1 | 1 |
| air | 100 | 64 | 30 | 19 | 15 | 13 | 4 | 0 | 0 | 0 |

### dustfall-mine · medium · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r60 | 100% | — | detection r16, detection-2 r19, plated r21, boss r35, air r41 | Sniper 42%, Pulse 19%, Laser 16% | 5.1k / 17.5k / 47.3k / — | — | 117 (r60) |
| pulse-spam | 0/4 | r27 | 0% | r26 (79.0) | plated r19, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 155 | 44 (r21) |
| missile-sniper | 4/4 | r60 | 100% | r26 (13.0) | detection r17, plated r25, boss r35 | Sniper 64%, Missile 25%, Vega 10% | 5.1k / 17.5k / 47.3k / — | ground-0 19, air 3 | 79 (r47) |
| eco-rush | 4/4 | r60 | 100% | r16 (14.8) | detection r17, plated r22, boss r31 | Sniper 48%, Pulse 17%, Missile 15% | 6.5k / 27.4k / 67.6k / — | ground-0 27 | 84 (r47) |
| arc-cryo | 0/4 | r40 | 0% | r40 (147.8) | detection r7, plated r25, boss r31 | Arc 59%, Pulse 25%, Cryo 9% | 5.1k / 17.0k / — / — | ground-0 381 | 82 (r38) |
| laser-boss | 4/4 | r60 | 100% | r22 (26.3) | detection r23, boss r34 | Laser 78%, Vega 17%, Pulse 5% | 5.1k / 17.5k / 47.3k / — | ground-0 26 | 106 (r60) |
| drone-air | 4/4 | r60 | 61% | r40 (22.3) | detection r18, detection-2 r24, boss r36 | Drone 70%, Pulse 14%, Sniper 9% | 5.0k / 17.4k / 47.2k / — | ground-0 105 | 154 (r60) |
| naive | 0/4 | r26 | 0% | r26 (73.8) | — | Pulse 89%, Scatter 11% | 5.0k / — / — / — | ground-0 151 | 44 (r21) |
| scatter | 4/4 | r60 | 96% | r40 (20.0) | detection r19, detection-2 r21, plated r31, air r25, boss r38, air-2 r41, air-3 r47 | Sniper 33%, Pulse 20%, Scatter 16% | 5.1k / 17.5k / 47.3k / — | ground-0 22 | 115 (r60) |
| bulwark | 4/4 | r60 | 100% | — | pulse-wall r15, detection r19, detection-2 r21, laser r33, boss r48, air r52 | Sniper 43%, Pulse 25%, Laser 16% | 5.1k / 17.5k / 47.3k / — | — | 86 (r60) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 20, r23 27, r24 23, r26 79, r27 8.3
- missile-sniper: r17 0.8, r26 13, r27 5.5, r54 2.5
- eco-rush: r13 1.3, r14 1.0, r15 6.0, r16 15, r20 1.3, r23 2.3
- arc-cryo: r11 0.8, r13 4.8, r14 0.5, r25 5.0, r40 148
- laser-boss: r22 26
- drone-air: r11 5.5, r12 2.3, r13 17, r14 12, r15 6.3, r16 19, r18 3.3, r20 2.3, r23 2.8, r40 22, r60 13
- naive: r14 1.0, r16 2.3, r18 2.3, r20 2.0, r22 15, r23 30, r24 20, r26 74, r27 10
- scatter: r13 1.5, r40 20
- bulwark: none

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 84 | 41 | 17 | 7 | 5 | 2 | 2 | 2 | 2 |
| air | 100 | 64 | 30 | 19 | 15 | 14 | 6 | 1 | 0 | 0 |

### dustfall-mine · hard · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r80 | 100% | r18 (1.3) | detection r17, detection-2 r20, plated r22, boss r36, air r41 | Sniper 39%, Missile 20%, Laser 16% | 5.1k / 17.5k / 47.3k / 130.1k | ground-0 2 | 138 (r80) |
| pulse-spam | 0/4 | r26 | 0% | r26 (37.5) | plated r20, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 106 | 44 (r21) |
| missile-sniper | 4/4 | r80 | 91% | r54 (22.3) | detection r18, plated r26, boss r36 | Sniper 69%, Missile 25%, Vega 5% | 5.1k / 17.5k / 47.3k / 130.1k | ground-0 16, air 24 | 117 (r65) |
| eco-rush | 4/4 | r80 | 100% | r16 (14.8) | detection r18, plated r23, boss r32 | Sniper 47%, Missile 23%, Laser 16% | 6.2k / 26.7k / 66.9k / 160.2k | ground-0 50 | 108 (r65) |
| arc-cryo | 0/4 | r40 | 0% | r40 (98.8) | detection r7, plated r24, boss r32 | Arc 57%, Pulse 26%, Cryo 10% | 5.1k / 17.0k / — / — | ground-0 374, air 2 | 70 (r38) |
| laser-boss | 0/4 | r72 | 0% | r72 (73.3) | detection r24, boss r36 | Laser 81%, Vega 15%, Pulse 4% | 5.1k / 17.5k / 47.3k / — | ground-0 139 | 167 (r72) |
| drone-air | 0/4 | r23 | 0% | r80 (57.0) | detection —, detection-2 —, boss — | Drone 44%, Pulse 42%, Sniper 7% | 5.0k / 17.2k / 47.2k / 127.9k | ground-0 129 | 302 (r80) |
| naive | 0/4 | r26 | 0% | r26 (32.0) | — | Pulse 88%, Scatter 12% | 5.0k / — / — / — | ground-0 102 | 49 (r25) |
| scatter | 0/4 | r40 | 0% | r80 (93.5) | detection r18, detection-2 r20, plated r32, air r26, boss r38, air-2 —, air-3 — | Sniper 30%, Pulse 29%, Scatter 24% | 5.1k / 17.3k / 47.2k / 129.1k | ground-0 134 | 217 (r80) |
| bulwark | 4/4 | r80 | 100% | r60 (5.8) | pulse-wall r16, detection r20, detection-2 r22, laser r31, boss r49, air r54 | Sniper 57%, Laser 14%, Drone 13% | 5.1k / 17.5k / 47.3k / 130.1k | ground-0 6 | 151 (r80) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r18 1.3, r20 0.5
- pulse-spam: r20 0.8, r22 16, r23 27, r24 24, r26 38
- missile-sniper: r17 1.5, r26 12, r27 4.0, r54 22
- eco-rush: r11 13, r12 0.8, r13 9.5, r14 1.0, r15 6.0, r16 15, r20 3.3, r22 0.8, r25 0.5
- arc-cryo: r11 0.8, r12 1.3, r13 4.8, r14 0.8, r17 1.8, r18 1.3, r22 2.5, r40 99
- laser-boss: r22 27, r37 0.5, r48 3.8, r62 20, r67 27, r69 3.3, r72 73
- drone-air: r11 3.8, r12 7.3, r13 21, r14 23, r15 11, r16 17, r20 9.0, r23 16, r40 25, r80 57
- naive: r14 1.0, r16 3.8, r18 1.3, r20 2.0, r22 11, r23 30, r24 20, r26 32
- scatter: r13 1.5, r14 3.5, r40 78, r80 94
- bulwark: r60 5.8

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 84 | 40 | 15 | 6 | 5 | 2 | 2 | 1 | 1 |
| air | 100 | 56 | 28 | 17 | 13 | 12 | 5 | 1 | 0 | 0 |

### verdant-hollow · easy · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r40 | 100% | — | detection r14, detection-2 r17, plated r19, boss r32, air r39 | Sniper 32%, Pulse 31%, Missile 24% | 5.1k / 17.5k / — / — | — | 62 (r40) |
| pulse-spam | 0/4 | r29 | 0% | r26 (78.5) | plated r17, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 208 | 44 (r21) |
| missile-sniper | 4/4 | r40 | 100% | — | detection r17, plated r22, boss r32 | Sniper 60%, Missile 24%, Vega 16% | 5.1k / 17.5k / — / — | — | 58 (r40) |
| eco-rush | 4/4 | r40 | 100% | — | detection r17, plated r18, boss r27 | Sniper 40%, Pulse 30%, Missile 21% | 7.5k / 29.3k / — / — | — | 57 (r37) |
| arc-cryo | 4/4 | r40 | 100% | — | detection r5, plated r23, boss r28 | Arc 40%, Cryo 29%, Pulse 24% | 5.1k / 17.5k / — / — | — | 65 (r37) |
| laser-boss | 4/4 | r40 | 100% | — | detection r20, boss r31 | Laser 57%, Vega 32%, Pulse 11% | 5.1k / 17.5k / — / — | — | 68 (r40) |
| drone-air | 4/4 | r40 | 100% | — | detection r19, detection-2 r22, boss r34 | Drone 62%, Pulse 24%, Sniper 8% | 5.1k / 17.5k / — / — | — | 74 (r40) |
| naive | 0/4 | r28 | 0% | r28 (86.8) | — | Pulse 65%, Scatter 35% | 5.0k / — / — / — | ground-0 209 | 44 (r21) |
| scatter | 4/4 | r40 | 100% | — | detection r18, detection-2 r20, plated r28, air r25, boss r36, air-2 r40, air-3 — | Scatter 38%, Pulse 35%, Sniper 17% | 5.1k / 17.5k / — / — | — | 60 (r40) |
| bulwark | 4/4 | r40 | 100% | — | pulse-wall r13, detection r17, detection-2 r19, laser r31, boss —, air — | Pulse 52%, Sniper 24%, Drone 14% | 5.1k / 17.5k / — / — | — | 73 (r40) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 11, r23 27, r24 13, r26 79, r27 72, r29 6.8
- missile-sniper: none
- eco-rush: none
- arc-cryo: none
- laser-boss: none
- drone-air: none
- naive: r22 7.5, r23 27, r24 9.5, r26 38, r27 29, r28 87, r29 5.5
- scatter: none
- bulwark: none

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 78 | 10 | 4 | 3 | 3 | 2 | 2 | 1 | 1 |
| air | 100 | 89 | 81 | 79 | 67 | 43 | 1 | 0 | 0 | 0 |

### verdant-hollow · medium · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r60 | 100% | — | detection r16, detection-2 r19, plated r21, boss r35, air r41 | Sniper 40%, Missile 27%, Pulse 15% | 5.1k / 17.5k / 47.3k / — | — | 128 (r60) |
| pulse-spam | 0/4 | r27 | 0% | r26 (79.0) | plated r19, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 156 | 44 (r21) |
| missile-sniper | 4/4 | r60 | 100% | r26 (7.8) | detection r17, plated r25, boss r35 | Sniper 58%, Missile 29%, Vega 13% | 5.1k / 17.5k / 47.3k / — | ground-0 11, air 0 | 78 (r47) |
| eco-rush | 4/4 | r60 | 100% | — | detection r17, plated r22, boss r31 | Sniper 47%, Missile 28%, Pulse 14% | 6.5k / 27.4k / 67.6k / — | — | 93 (r60) |
| arc-cryo | 4/4 | r60 | 100% | — | detection r7, plated r25, boss r31 | Arc 52%, Cryo 29%, Pulse 12% | 5.1k / 17.5k / 47.3k / — | — | 122 (r52) |
| laser-boss | 4/4 | r60 | 100% | r22 (16.0) | detection r23, boss r34 | Laser 74%, Vega 22%, Pulse 5% | 5.1k / 17.5k / 47.3k / — | ground-0 16 | 115 (r60) |
| drone-air | 4/4 | r60 | 100% | — | detection r18, detection-2 r24, boss r36 | Drone 73%, Pulse 12%, Sniper 9% | 5.1k / 17.5k / 47.3k / — | — | 165 (r60) |
| naive | 0/4 | r28 | 0% | r28 (42.3) | — | Pulse 70%, Scatter 30% | 5.0k / — / — / — | ground-0 160 | 44 (r21) |
| scatter | 4/4 | r60 | 100% | — | detection r19, detection-2 r21, plated r31, air r25, boss r38, air-2 r41, air-3 r47 | Scatter 29%, Sniper 28%, Pulse 17% | 5.1k / 17.5k / 47.3k / — | — | 126 (r60) |
| bulwark | 4/4 | r60 | 100% | — | pulse-wall r15, detection r19, detection-2 r21, laser r33, boss r48, air r52 | Sniper 40%, Pulse 24%, Laser 17% | 5.1k / 17.5k / 47.3k / — | — | 81 (r60) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 11, r23 27, r24 14, r26 79, r27 25
- missile-sniper: r26 7.8, r27 3.3
- eco-rush: none
- arc-cryo: none
- laser-boss: r22 16
- drone-air: none
- naive: r22 7.0, r23 27, r24 7.3, r26 38, r27 29, r28 42
- scatter: none
- bulwark: none

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 64 | 12 | 5 | 5 | 4 | 3 | 2 | 1 | 1 |
| air | 100 | 88 | 79 | 71 | 52 | 31 | 2 | 0 | 0 | 0 |

### verdant-hollow · hard · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r80 | 100% | — | detection r17, detection-2 r20, plated r22, boss r36, air r41 | Sniper 36%, Missile 33%, Laser 17% | 5.1k / 17.5k / 47.3k / 130.2k | — | 203 (r80) |
| pulse-spam | 0/4 | r26 | 0% | r26 (54.3) | plated r20, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 104 | 44 (r21) |
| missile-sniper | 4/4 | r80 | 100% | r26 (19.5) | detection r18, plated r26, boss r36 | Sniper 63%, Missile 31%, Vega 6% | 5.1k / 17.5k / 47.3k / 130.1k | ground-0 24, air 0 | 201 (r80) |
| eco-rush | 4/4 | r80 | 100% | — | detection r18, plated r23, boss r32 | Sniper 43%, Missile 33%, Laser 15% | 6.2k / 26.8k / 67.0k / 160.2k | — | 271 (r80) |
| arc-cryo | 0/4 | r80 | 0% | r80 (100.0) | detection r7, plated r24, boss r32 | Arc 57%, Cryo 33%, Pulse 6% | 5.1k / 17.5k / 47.3k / 126.0k | ground-0 102 | 211 (r80) |
| laser-boss | 0/4 | r72 | 0% | r72 (98.8) | detection r24, boss r36 | Laser 81%, Vega 16%, Pulse 3% | 5.1k / 17.5k / 47.3k / — | ground-0 122 | 164 (r72) |
| drone-air | 0/4 | r80 | 0% | r80 (100.0) | detection r19, detection-2 r22, boss r38 | Drone 81%, Sniper 11%, Pulse 5% | 5.1k / 17.5k / 47.3k / 128.4k | ground-0 103 | 420 (r80) |
| naive | 0/4 | r27 | 0% | r26 (43.3) | — | Pulse 72%, Scatter 28% | 5.0k / — / — / — | ground-0 102 | 44 (r21) |
| scatter | 3/4 | r80 | 58% | r80 (42.8) | detection r18, detection-2 r20, plated r32, air r26, boss r38, air-2 r41, air-3 r48 | Sniper 34%, Scatter 32%, Pulse 9% | 5.1k / 17.5k / 47.3k / 129.7k | ground-0 44 | 200 (r80) |
| bulwark | 4/4 | r80 | 100% | — | pulse-wall r16, detection r20, detection-2 r22, laser r31, boss r49, air r54 | Sniper 49%, Laser 21%, Drone 15% | 5.1k / 17.5k / 47.3k / 130.2k | — | 306 (r80) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: none
- pulse-spam: r22 11, r23 27, r24 12, r26 54
- missile-sniper: r26 20, r27 4.8
- eco-rush: none
- arc-cryo: r80 100
- laser-boss: r22 18, r67 2.5, r72 99
- drone-air: r80 100
- naive: r22 7.0, r23 27, r24 5.0, r26 43, r27 14, r28 16
- scatter: r80 43
- bulwark: none

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 55 | 15 | 7 | 6 | 5 | 4 | 3 | 1 | 1 |
| air | 100 | 78 | 61 | 46 | 33 | 20 | 1 | 0 | 0 | 0 |

### rimeholm-colony · easy · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 4/4 | r40 | 90% | r40 (19.8) | detection r15, detection-2 r17, plated r19, boss r34, air — | Sniper 38%, Missile 25%, Pulse 22% | 4.8k / 15.9k / — / — | ground-0 1, ground-1 21 | 52 (r10) |
| pulse-spam | 0/4 | r32 | 0% | r27 (51.3) | plated r18, boss — | Pulse 100% | 4.8k / — / — / — | ground-0 105, ground-1 106 | 52 (r31) |
| missile-sniper | 4/4 | r40 | 94% | r26 (15.8) | detection r18, plated r23, boss r34 | Sniper 66%, Missile 27%, Vega 7% | 4.8k / 15.9k / — / — | ground-0 15, ground-1 13 | 57 (r40) |
| eco-rush | 4/4 | r40 | 100% | r16 (16.0) | detection r17, plated r19, boss r28 | Sniper 44%, Missile 28%, Pulse 26% | 6.9k / 27.3k / — / — | ground-1 11, ground-0 8, air 1 | 47 (r37) |
| arc-cryo | 0/4 | r38 | 0% | r38 (108.3) | detection r6, plated r24, boss r30 | Cryo 51%, Arc 24%, Pulse 19% | 4.8k / 15.3k / — / — | ground-0 125, ground-1 203 | 75 (r38) |
| laser-boss | 4/4 | r40 | 100% | — | detection r21, boss r33 | Laser 71%, Vega 18%, Pulse 11% | 4.8k / 16.0k / — / — | — | 57 (r37) |
| drone-air | 2/4 | r40 | 10% | r40 (128.5) | detection r19, detection-2 r23, boss r36 | Drone 54%, Pulse 30%, Sniper 10% | 4.8k / 15.7k / — / — | ground-0 104, ground-1 95 | 62 (r38) |
| naive | 0/4 | r28 | 0% | r26 (64.0) | — | Scatter 54%, Pulse 46% | 4.7k / — / — / — | ground-1 108, ground-0 106 | 45 (r27) |
| scatter | 4/4 | r40 | 41% | r40 (118.3) | detection r18, detection-2 r20, plated r30, air r25, boss r38, air-2 —, air-3 — | Scatter 57%, Sniper 19%, Pulse 18% | 4.8k / 15.8k / — / — | ground-1 42, ground-0 86 | 60 (r40) |
| bulwark | 4/4 | r40 | 43% | r40 (108.8) | pulse-wall r14, detection r17, detection-2 r20, laser r32, boss —, air — | Pulse 55%, Sniper 28%, Drone 8% | 4.8k / 15.9k / — / — | ground-1 57, ground-0 61 | 57 (r36) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r16 1.3, r18 1.0, r40 20
- pulse-spam: r22 15, r23 24, r24 13, r26 45, r27 51, r28 2.0, r29 21, r30 28, r32 13
- missile-sniper: r22 0.8, r26 16, r27 12
- eco-rush: r14 0.8, r15 2.3, r16 16
- arc-cryo: r16 3.0, r25 4.5, r32 2.5, r33 7.3, r34 7.5, r37 26, r38 108, r40 98
- laser-boss: none
- drone-air: r15 0.5, r16 3.8, r24 0.5, r26 3.0, r27 0.5, r32 22, r35 15, r37 3.0, r38 4.8, r39 12, r40 129
- naive: r22 12, r23 24, r24 8.5, r26 64, r27 59, r28 33
- scatter: r32 4.3, r35 5.5, r40 118
- bulwark: r26 4.0, r27 1.5, r32 0.5, r35 1.3, r37 0.8, r39 1.0, r40 109

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 90 | 80 | 68 | 55 | 33 | 18 | 7 | 3 | 2 |
| ground-1 | 100 | 90 | 81 | 72 | 57 | 35 | 18 | 6 | 4 | 3 |
| air | 100 | 77 | 34 | 9 | 2 | 1 | 1 | 0 | 0 | 0 |

### rimeholm-colony · medium · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 2/4 | r44 | 36% | r40 (74.3) | detection r16, detection-2 r19, plated r21, boss r36, air — | Sniper 39%, Missile 28%, Pulse 18% | 4.9k / 16.6k / 45.6k / — | ground-1 90, ground-0 38, air 2 | 82 (r60) |
| pulse-spam | 0/4 | r27 | 0% | r26 (49.0) | plated r20, boss — | Pulse 100% | 4.9k / — / — / — | ground-0 78, ground-1 79 | 53 (r28) |
| missile-sniper | 4/4 | r60 | 99% | r26 (19.5) | detection r17, plated r25, boss r36 | Sniper 60%, Missile 32%, Vega 8% | 4.9k / 16.7k / 45.6k / — | ground-0 25, ground-1 18, air 1 | 69 (r52) |
| eco-rush | 4/4 | r60 | 89% | r40 (34.8) | detection r17, plated r22, boss r31 | Sniper 52%, Missile 33%, Pulse 12% | 6.3k / 26.5k / 65.8k / — | ground-1 49, ground-0 37, air 5 | 79 (r60) |
| arc-cryo | 0/4 | r38 | 0% | r38 (102.7) | detection r7, plated r25, boss r32 | Cryo 51%, Arc 22%, Pulse 21% | 4.9k / 16.1k / — / — | ground-0 175, ground-1 225, air 1 | 94 (r38) |
| laser-boss | 4/4 | r60 | 79% | r22 (33.3) | detection r23, boss r35 | Laser 77%, Vega 17%, Pulse 5% | 4.9k / 16.7k / 45.6k / — | ground-0 49, ground-1 17 | 104 (r60) |
| drone-air | 0/4 | r40 | 0% | r40 (74.3) | detection r18, detection-2 r22, boss r37 | Drone 50%, Pulse 33%, Sniper 10% | 4.9k / 16.3k / — / — | ground-0 58, ground-1 113, air 1 | 59 (r38) |
| naive | 0/4 | r27 | 0% | r26 (62.0) | — | Pulse 53%, Scatter 47% | 4.8k / — / — / — | ground-1 76, ground-0 75 | 48 (r25) |
| scatter | 0/4 | r40 | 0% | r40 (143.8) | detection r17, detection-2 r20, plated r32, air r26, boss r38, air-2 —, air-3 — | Scatter 53%, Pulse 24%, Sniper 18% | 4.9k / 16.3k / — / — | ground-0 82, ground-1 83, air 1 | 67 (r38) |
| bulwark | 1/4 | r40 | 13% | r40 (103.0) | pulse-wall r16, detection r19, detection-2 r22, laser r31, boss —, air — | Pulse 51%, Sniper 27%, Laser 10% | 4.9k / 16.5k / 45.6k / — | ground-0 71, ground-1 80 | 78 (r47) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r16 1.5, r20 5.0, r26 1.5, r27 2.0, r40 74, r44 50
- pulse-spam: r22 19, r23 24, r24 14, r26 49, r27 49, r28 5.0
- missile-sniper: r8 4.0, r11 4.0, r26 20, r27 15, r54 1.3
- eco-rush: r14 0.8, r15 2.8, r16 17, r20 8.0, r22 1.5, r23 1.3, r24 1.5, r26 15, r27 7.3, r40 35
- arc-cryo: r11 0.5, r15 1.3, r16 3.0, r18 1.5, r22 1.0, r25 8.5, r26 1.5, r27 4.8, r32 2.5, r33 13, r34 24, r37 7.3, r38 103, r40 40
- laser-boss: r22 33, r60 33
- drone-air: r15 1.5, r16 8.8, r20 6.5, r21 1.0, r22 2.3, r23 5.5, r24 4.0, r26 6.5, r27 2.3, r32 26, r35 16, r36 12, r37 3.5, r38 9.5, r39 8.5, r40 74
- naive: r16 0.5, r22 12, r23 24, r24 12, r26 62, r27 41
- scatter: r13 2.5, r20 1.5, r26 2.0, r27 2.0, r32 11, r35 1.0, r40 144
- bulwark: r22 1.3, r26 4.0, r27 1.5, r32 9.8, r33 2.5, r35 6.5, r40 103, r42 5.5, r44 5.5, r48 20

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 84 | 72 | 60 | 47 | 31 | 17 | 6 | 3 | 2 |
| ground-1 | 100 | 85 | 75 | 65 | 52 | 35 | 19 | 6 | 4 | 2 |
| air | 100 | 77 | 39 | 13 | 4 | 2 | 1 | 0 | 0 | 0 |

### rimeholm-colony · hard · loadout default

| bot | wins | reached (median) | lives left | worst round (mean lost) | milestones | top damage | worth r20 / r40 / r60 / r80 | leaks by lane | peak units |
|---|---|---|---|---|---|---|---|---|---|
| generalist | 2/4 | r44 | 50% | r44 (33.3) | detection r17, detection-2 r20, plated r22, boss r36, air — | Sniper 38%, Missile 30%, Pulse 15% | 5.1k / 17.3k / 47.2k / 130.1k | ground-1 77, ground-0 10, air 7 | 111 (r78) |
| pulse-spam | 0/4 | r26 | 0% | r26 (38.3) | plated r20, boss — | Pulse 100% | 5.1k / — / — / — | ground-0 52, ground-1 52 | 53 (r25) |
| missile-sniper | 2/4 | r27 | 22% | r27 (28.3) | detection r17, plated r26, boss — | Sniper 62%, Missile 25%, Vega 13% | 5.0k / 17.4k / 47.2k / 130.0k | ground-0 52, ground-1 57, air 16 | 72 (r78) |
| eco-rush | 1/4 | r27 | 25% | r40 (62.5) | detection r18, plated r23, boss — | Pulse 53%, Sniper 25%, Missile 17% | 6.2k / 26.5k / 66.9k / 160.1k | ground-0 49, ground-1 63, air 11 | 87 (r80) |
| arc-cryo | 0/4 | r38 | 0% | r38 (72.3) | detection r7, plated r24, boss r32 | Cryo 52%, Arc 22%, Pulse 21% | 5.1k / — / — / — | ground-1 78, ground-0 41, air 0 | 103 (r38) |
| laser-boss | 0/4 | r62 | 0% | r62 (69.5) | detection r24, boss r36 | Laser 77%, Vega 18%, Pulse 5% | 5.1k / 17.5k / 47.2k / — | ground-0 80, ground-1 63 | 105 (r65) |
| drone-air | 0/4 | r32 | 0% | r40 (100.0) | detection r19, detection-2 r23, boss — | Pulse 43%, Drone 39%, Sniper 11% | 5.1k / 17.1k / — / — | ground-0 39, ground-1 76, air 1 | 60 (r36) |
| naive | 0/4 | r26 | 0% | r26 (47.8) | — | Pulse 55%, Scatter 45% | 5.0k / — / — / — | ground-1 55, ground-0 46 | 50 (r10) |
| scatter | 0/4 | r40 | 0% | r40 (88.5) | detection r18, detection-2 r20, plated r32, air r26, boss r38, air-2 —, air-3 — | Scatter 53%, Pulse 25%, Sniper 17% | 5.1k / 17.0k / — / — | ground-0 70, air 3, ground-1 74 | 71 (r38) |
| bulwark | 0/4 | r40 | 0% | r40 (75.5) | pulse-wall r16, detection r20, detection-2 r22, laser r31, boss —, air — | Pulse 64%, Sniper 16%, Laser 9% | 5.1k / 17.1k / — / — | ground-1 45, ground-0 74 | 63 (r36) |

Lives lost per round (mean over seeds; rounds under 0.5 omitted):

- generalist: r14 2.0, r15 2.8, r16 3.5, r18 6.3, r20 14, r21 3.0, r22 2.3, r23 1.0, r26 2.5, r27 2.0, r28 0.5, r34 2.3, r40 25, r44 33
- pulse-spam: r22 21, r23 27, r24 18, r26 38
- missile-sniper: r8 10, r9 11, r11 9.5, r12 18, r15 1.0, r16 1.3, r18 1.0, r22 5.5, r24 1.5, r26 19, r27 28, r29 6.0, r54 10, r64 20
- eco-rush: r13 2.0, r14 0.8, r15 5.3, r16 22, r20 14, r21 2.3, r22 8.0, r23 7.5, r24 12, r25 4.3, r26 14, r27 8.0, r40 63
- arc-cryo: r11 1.0, r12 1.5, r14 3.0, r15 1.3, r16 5.0, r18 4.5, r22 3.5, r25 5.5, r26 2.5, r27 6.5, r33 1.8, r34 21, r37 7.3, r38 72
- laser-boss: r22 35, r40 4.3, r60 24, r62 70, r63 8.5, r67 16
- drone-air: r13 2.3, r14 1.0, r16 12, r18 1.0, r20 9.5, r21 1.0, r22 8.5, r23 9.0, r24 16, r25 2.0, r26 2.0, r27 5.0, r32 22, r40 100
- naive: r16 1.5, r22 13, r23 27, r24 10, r26 48
- scatter: r13 2.5, r20 3.5, r26 4.3, r27 1.5, r28 1.0, r31 5.8, r32 15, r34 1.0, r40 89
- bulwark: r22 1.3, r26 6.3, r27 2.8, r32 15, r35 4.8, r39 1.5, r40 76

Enemy pressure by lane segment (RBE × seconds in each tenth of the lane, entry → Core, first tenth = 100; mean over bots):

| lane | 0–10% | 10–20% | 20–30% | 30–40% | 40–50% | 50–60% | 60–70% | 70–80% | 80–90% | 90–100% |
|---|---|---|---|---|---|---|---|---|---|---|
| ground-0 | 100 | 87 | 72 | 58 | 46 | 31 | 18 | 6 | 3 | 1 |
| ground-1 | 100 | 86 | 73 | 63 | 51 | 37 | 21 | 6 | 3 | 1 |
| air | 100 | 76 | 41 | 16 | 6 | 3 | 2 | 1 | 1 | 0 |

## Bots

- **generalist** (Balanced generalist): Pulse → Sniper → Missile → Arc/Cryo → Laser/Drone; detection by r22, plated by r28, boss by r40, air by r45. Default loadout: hero commander-rook, research `logistics`.
- **pulse-spam** (Pulse spam, single tower): Pulse Turrets only: copies, Overclock path, AP Rounds by r28; no camo detection. Default loadout: hero none, research `kinetic`.
- **missile-sniper** (Missile + Sniper): Snipers (Marksman path, Thermal Scope by r22) + Missiles (Frag for Void), Deadeye late. Default loadout: hero vega, research `ordnance`.
- **eco-rush** (Economy rush): 3 Pulses, then Ore x2 early (Rich Veins/Refinery), then Sniper/Missile/Arc; same deadlines. Default loadout: hero commander-rook, research `logistics`.
- **arc-cryo** (Arc + Cryo control): Two Pulses, then Arc Coils (B1 camo early, Storm path) + Cryo Emitters (Deep Freeze, Shatter). Default loadout: hero commander-rook, research `tech`.
- **laser-boss** (Laser boss-killer): Two Pulses, then Laser Lances: Laser #2 Thermal Optics (B3) by r22, Laser #1 Melt (A3) by r40. Default loadout: hero vega, research `tech`.
- **drone-air** (Drone air-defense): 3 Pulses, then Drone Bays (A path + Interceptor AI), Sniper A2 by r22, Arc B1 by r26. Default loadout: hero commander-rook, research `ordnance`.
- **naive** (Naive (no counters), control): Pulse + Scatter, rate upgrades only; never buys camo detection or a Plated answer. Default loadout: hero none, research `none`.
- **scatter** (Scatter-led): Scatter Nodes as main DPS; Sniper + Arc detection by r22, Pulse/Sniper air by r30, Sniper Deadeye + Laser boss by r40. Default loadout: hero commander-rook, research `logistics`.
- **bulwark** (Bulwark (no-leak defence)): Air-capable towers only: 5 Pulses by r10, Sniper A2 + Arc B1 by r20, Laser by r35, Drone wall by r55. Default loadout: hero commander-rook, research `kinetic`.

## Run notes (goals the sim refused, round caps)

- none · dustfall-mine · medium · scatter: dropped goal scatter-node x4 2/4 (pathCapped)
- none · verdant-hollow · medium · scatter: dropped goal scatter-node x4 2/4 (pathCapped)
- none · verdant-hollow · hard · scatter: dropped goal scatter-node x4 2/4 (pathCapped); dropped goal scatter-node x2 2/4 (pathCapped)
- default · dustfall-mine · medium · scatter: dropped goal scatter-node x4 2/4 (pathCapped)
- default · dustfall-mine · hard · scatter: dropped goal scatter-node x4 2/4 (pathCapped); dropped goal scatter-node x2 2/4 (pathCapped)
- default · verdant-hollow · medium · scatter: dropped goal scatter-node x4 2/4 (pathCapped)
- default · verdant-hollow · hard · scatter: dropped goal scatter-node x4 2/4 (pathCapped); dropped goal scatter-node x2 2/4 (pathCapped)

## Performance

Wall time summed over matches: 947.6 s (1316 ms per match); CPU time 659.0 s (915 ms per match). On an idle machine the run takes about CPU time / workers.

Slowest cells (CPU ms per match, peak live units):

- default · verdant-hollow · hard · drone-air: 5543 ms, 420 units (r80)
- default · verdant-hollow · hard · bulwark: 4435 ms, 306 units (r80)
- default · verdant-hollow · hard · arc-cryo: 4427 ms, 211 units (r80)
- default · dustfall-mine · hard · bulwark: 4365 ms, 151 units (r80)
- default · dustfall-mine · hard · eco-rush: 3957 ms, 108 units (r65)
