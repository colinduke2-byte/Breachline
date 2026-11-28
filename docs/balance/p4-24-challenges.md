# P4-24: Challenge balance (Dustfall Mine, `default` loadout, 4 seeds, 10 bots)

Command: `npm run balance -- --map dustfall-mine --challenge all --loadout default --seeds 4`
(new `--challenge <id|all|a,b>` option; reports group by challenge id). Runs on wave/4 after the
P4-03 regen fix and P4-21 round tuning (merged into this branch). Bots now respect challenge rules
(tools the rules forbid are skipped and a generic repeat block over the allowed towers is used), the
runner plays Nonstop (bot buys every second and at each round change), and a new `bulwark` bot
(air-capable towers only, no leaks) exists for Zero Tolerance.

Cells: WIN = all seeds won, `k/4` = seeds won, `rK` = died round K.

## Before (original rules)

| challenge | generalist | pulse | missile | eco | arc | laser | drone | naive | scatter | bulwark |
|---|---|---|---|---|---|---|---|---|---|---|
| restricted-arsenal | 1/4 | lost r17-37 | 1/4 | 1/4 | 1/4 | 2/4 | 2/4 | lost r15-22 | 2/4 | 2/4 |
| double-plating | lost | lost | lost | lost | lost | 1/4 | lost | lost | lost | lost |
| nonstop | WIN | r29 | WIN | WIN | 3/4 | WIN | WIN | r29 | WIN | WIN |
| zero-tolerance | WIN | r22 | r17-26 | r14-16 | r13-40 | r22 | r11-13 | r13-22 | r13-40 | WIN |
| austerity | WIN | r27 | WIN | WIN | 1/4 | WIN | WIN | r26-27 | WIN | WIN |

## After (orchestrator decision: Nonstop and Austerity moved to Hard, plus one more lever each)

Hard alone left 4 (Nonstop 2, Austerity 4) reliable winners with the rest partial, so one integer lever
was added: Nonstop `livesOverride: 25`, Austerity `heroesDisabled: true` (descriptions updated). Tests that
pinned the two challenges to `medium` were moved to `hard` (p3-31-drops-challenges, g3-nonstop-resume).

| challenge | generalist | pulse | missile | eco | arc | laser | drone | naive | scatter | bulwark |
|---|---|---|---|---|---|---|---|---|---|---|
| nonstop | WIN | r25 | r9 | r14-16 | r39-41 | r23-67 | r14-21 | r17-26 | 1/4 | WIN |
| austerity | WIN | r26 | r54 | WIN | r38-40 | r67-72 | r16-40 | r26 | 1/4 | r42-72 |

Reliable (4/4) winners: Nonstop generalist, bulwark; Austerity generalist, eco-rush. Naive never wins.
Restricted Arsenal, Double Plating and Zero Tolerance are unchanged (see Before: beatable but hard;
Zero Tolerance won 4/4 by generalist and bulwark; Double Plating only laser-boss 1/4).

## Finding: fractional `unitHpMul` is a cliff

HP is `ceil(hp * mul)`, and most early units have 1 HP, so any multiplier above 1 turns them into 2 HP.
`unitHpMul` 1.15, 1.3, 1.4, 1.75 and 2 all gave nearly identical results (bots dead by r12-23, only
laser-boss ever wins). Filed in docs/requests.md.

## Caveats

- Only Dustfall was run (card scope). Double Plating is a thin pass (one bot, 1/4).
