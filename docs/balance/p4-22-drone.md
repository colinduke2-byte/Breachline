# P4-22: Drone Bay tuning

Slice: `npm run balance -- --bots drone-air,generalist,laser-boss --map dustfall-mine,verdant-hollow --difficulty hard --seeds 4 --loadout default` (24 matches). Hash before `f38f7f40`.

## Changes (numbers only)
- Gunship: interval x0.5 -> x0.85.
- Spectre Swarm: cost 6000 -> 8000, drones 6 -> 4, +speed 120 -> +80.
- Strafing Run: damage 3 -> 2, cooldown 30 -> 45. Orbital Strike cooldown 50 -> 60.
- Research ordnance-3 (Quick Bays): rate x1.05 -> x1.03.
- Base fire rate, Missile Pods and Interceptor AI (x2 vs flying) untouched; heroes untouched.

A base-interval nerf (0.6 -> 0.9) was tried and rejected: drone-air died r16-23 on Dustfall.

## Before / after (Hard, default loadout)
| | before | after |
|---|---|---|
| drone-air Dustfall | 3/4 win, Drone 83% of damage | 1/4 win (r23-66), cell not won |
| drone-air Verdant | 4/4 win, Drone 83-84% | 1/4 win (r70-77), cell not won |
| pooled Drone share in winning runs | 60% (Drone 83% / 50%) | 36% (Sniper 24%, Missile 23%) |
| generalist | Dustfall r63-78; Verdant 3/4 | unchanged (Dustfall r63-78; Verdant 3/4) |
| laser-boss | r62-72 | unchanged; Laser 79-82%, Vega 15-17% (no win) |
| Rook share | 2% | 2% (Vega 15-17%): both under 40% |

Anti-air check: drone-air still wins Medium on both maps (4/4 each, 86% / 140% lives).

## Caveats
- The one remaining drone-air win on each map is still ~82% Drone (single runs; the bot only buys drones). It is no longer a majority-win cell, but a skilled player could still win a drone-heavy Hard run. Further nerf risks the r16-23 early deaths.
- Dustfall seed 4 now dies r23 (baseline won): early air round with a thinner mid-game; seed-layout variance.
- Hero sanity: no winning run had a hero above 17% of damage; Rook/Vega numbers left as is.
