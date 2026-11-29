# G5 drone trim (drone-air one-type win)

Measure: `npm run balance -- --map dustfall-mine,tidewater-docks,verdant-hollow --difficulty hard --bots drone-air,generalist,spotter --seeds 2 --loadout default` (2-seed slice).

Lever tried (one, single iteration): Gunship (Swarm T3) interval multiplier 0.85 -> 0.89 (about 4.7% less fire rate on the whole A path from T3). Test bound (>= 0.8) still holds.

| cell (hard, default loadout) | before | after |
|---|---|---|
| dustfall-mine drone-air | 2/2 win, Drone 81% | 1/2 win (14% lives), Drone 81% |
| tidewater-docks drone-air | 1/2 win (r72), Drone 74% | 0/2 (r60 / r72) |
| verdant-hollow drone-air | 1/2 win (r80), Drone 82% | 1/2 win (42% lives), Drone 79% |
| generalist (all 3 maps) | 6/6 win, Sniper-led, Drone not top-3 | 6/6 win, identical |
| spotter (all 3 maps) | 6/6 win | 6/6 win |
| drone-air wins | 4/6 | 2/6 |

Reading: drone-air now wins rarely (target met: "may reach r80 or win rarely"). A winning drone-air run is still ~80% Drone damage because the bot is a Drone build by design; the one-type-win concern is the win rate, which halved. Generalist and spotter are unchanged, so Drone Bay as a generalist placement is unaffected (the lever only touches path A T3+). Slice is small (6 runs per bot); a larger run could confirm.
Not changed: research preset, Spectre speed (held in reserve if wins creep back).
