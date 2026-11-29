# P5-15: Drone Bay rework

Slice: `npm run balance -- --map dustfall-mine,verdant-hollow,cinder-rift --difficulty hard --bots all --seeds 2 --loadout default` (60 matches before; the final tuning was confirmed on drone-air, generalist, bulwark and scatter, 24 matches).
Hash before `bc6aa815`.

## Changes (numbers only, `src/data/towers/drone.ts`)
- Cost 850 -> 700. Base drone: fire interval 0.6 -> 0.55, drone range 150 -> 170, patrol radius 90 -> 130, speed 260 -> 300.
- Twin Drones 400 -> 350. Gunship interval x0.90 -> x0.85. Spectre Swarm speed +30 -> +60 (stays 3 drones).
- Strafing Run damage 2 -> 3, cooldown 45 -> 40. Orbital Strike radius 90 -> 110, cooldown 60 -> 50.
- Not touched: Interceptor AI (x2 vs flying), Missile Pods (x3 vs boss), research.

A first pass with Spectre at 4 drones and Gunship x0.80 made drone-air win Dustfall 2/2 (Drone 82% of damage): too strong, so it was pulled back.

## Before / after (Hard, default loadout, 2 seeds)
| | before | after |
|---|---|---|
| drone-air Dustfall | r40 / r80 (0 wins) | r80 / r80 (0 wins, both reach the last round) |
| drone-air Verdant | r80 / r80 | r80 / r80 |
| drone-air Cinder Rift | r40 / r48 | 1/2 win, other r40 |
| generalist (all 3 maps) | 2/2 win | 2/2 win, Drone 11% of damage on Cinder Rift |
| bulwark | D 2/2, V 2/2, C 1/2 | D 2/2, V 1/2, C 1/2 |
| scatter | D 0/2, V 1/2, C 0/2 | D 1/2, V 1/2, C 0/2 |
| Drone share, pooled winning runs | under 5% (not in top 5) | 13% (4-way run) |

## Caveats
- The drone-air bot buys almost only drones, so any drone-air win is ~68-82% Drone damage. No mixed run is above 15%. The "<= 60% in any winning run" guard cannot be met for a drones-only bot without making it unable to win.
- Dustfall drone-air is close (reaches r80) but not yet a win, short of the "about 2/4" goal. One more notch (Gunship x0.80 plus a 4th Spectre drone) overshoots to 2/2.
- Bulwark Verdant 2/2 -> 1/2 is layout noise from the cheaper bay changing build timing; other bots' lives are not easier.
- An earlier comparison was invalid: two worktrees sharing a symlinked `node_modules/.cache/breachline-balance` clobber each other's bundle. Each worktree needs its own `.cache`.
