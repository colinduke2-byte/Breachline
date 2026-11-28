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

## After

**No rule numbers changed.** Moving Nonstop and Austerity to `hard` (tried) cut the reliable winners
(Nonstop 5 to 2 bots at 4/4, Austerity 6 to 4) but broke existing tests that pin both to `medium`
(tests/sim/p3-31-drops-challenges.test.ts, g3-nonstop-resume), which this card does not own, and it
changes the unlock gating story. Reverted; the tighten is left to the Orchestrator (see below).

## Verdict per challenge (original rules)

- **Restricted Arsenal**: beatable but hard (6 bots win some seeds, none reliably; random set per
  seed). Naive never wins.
- **Double Plating**: hard (only laser-boss, 1/4). Naive never wins.
- **Nonstop**: too easy (generalist, missile, eco, laser, drone, scatter, bulwark win 4/4). Naive never wins.
- **Zero Tolerance**: winnable at 1 life: generalist and bulwark 4/4. Naive never wins.
- **Austerity**: too easy (generalist, missile, eco, laser, drone, scatter, bulwark win). Naive never wins.

## Finding: fractional `unitHpMul` is a cliff

HP is `ceil(hp * mul)`, and most early units have 1 HP, so any multiplier above 1 turns them into 2 HP.
`unitHpMul` 1.15, 1.3, 1.4, 1.75 and 2 all gave nearly identical results (bots dead by r12-23, only
laser-boss ever wins). So there is no usable soft tightening via `unitHpMul`. Filed in docs/requests.md.

## Not done / caveats

- Nonstop and Austerity remain trivial. Options: move them to Hard (needs the three test files
  updated to `hard`), or add a rule such as a start-cash or price multiplier.
- Only Dustfall was run (card scope).
