# P4-20: Scatter Node strategy bot

Full run: [p4-20-scatter-run.md](p4-20-scatter-run.md)
(`npm run balance -- --bots scatter,generalist --map all --difficulty easy,medium --seeds 4 --loadout none`, content hash f38f7f40).

New bot `tools/balance/bots/scatter.ts` (copied from generalist): 1-4 Scatter Nodes as the main ground DPS,
2 Pulse early, Sniper A2 + Arc B1 detection by r22, Scatter A3 (Plasma Ring, plated), 3 Pulse A2 by r30 (air),
Sniper A3 + Laser by r40 (boss). It also buys Drone Bay (r45, r52) and one Missile for the r54 air theme round
(not on the card's list; without them every run died at r54 on Verdant Medium, same as missile-sniper).

## Before / after

Before: only the naive control bought Scatter, and no bot with Scatter won anything beyond Easy.
First version of the Scatter bot (air by r30 only): Medium r21-54, no wins.

| map . difficulty | scatter bot v1 | scatter bot final | generalist |
|---|---|---|---|
| dustfall easy | 2/4 win | WIN 53% | WIN 99% |
| dustfall medium | r27-32 | r40-42 | WIN 72% |
| verdant easy | WIN 59% | WIN 100% | WIN 100% |
| verdant medium | r54 | **WIN 74%** (4/4) | WIN 98% |
| rimeholm easy | r24-26 | r40 | WIN 86% |
| rimeholm medium | r21-23 | r32-40 | r40-42 |

## Decision: no change to scatter.ts

The card's acceptance (a Scatter-led bot wins Medium on >= 1 map, Scatter not > 60% damage) is met with bot
changes only: Verdant Medium 4/4, Scatter 16% of damage (Sniper 33%, Missile 21%). No dominance flag.
Remaining losses are r40 (boss, Rimeholm wall r40 4/5 runs) and air rounds, which a ground-only tower cannot
answer. Observation for the Orchestrator: even in the Scatter-led bot Scatter deals only 11-16% of damage in
winning runs (52-68% in losing runs, where it is the only strong damage), so it is not dominant but is not the
"main DPS" either. If a buff is wanted, the Supernova (A4, 4200) and Maelstrom (B4, 3800) are the levers; I did
not touch them since the card says tune only when Scatter cannot win Medium.
