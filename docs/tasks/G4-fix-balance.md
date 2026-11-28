# G4-fix-balance: G4 F3 (Hard with hero + research too easy; drone-only wins)
- **Tier:** sonnet-builder (escalate to Opus only if numbers alone can't do it) · **Owns:** src/data/towers/drone.ts, src/data/research.ts, src/data/heroes/*.ts, src/data/rules.ts (hero XP numbers only), tests/sim/p2-20-*, p3-21-*, p3-30-*, docs/balance/g4-*.md
- Fable's full matrix on HEAD (`docs/balance/g4-final.md`; 720 matches): with the **default** loadout (hero + research), Verdant Hard is won 4/4 at 100% lives by 8 of 10 bots; drone-air wins Verdant Hard 4/4 (Drone 78–84% of damage) and Dustfall Hard 2/4. With **none**, Dustfall/Verdant meet every target, so **don't touch rounds or base tower stats beyond Drone Bay**.
- Targets with **default** on Dustfall + Verdant Hard: the generalist wins, but not at 100% lives in every seed; no single tower type > 60% of damage in any winning run; at most ~5 of 10 bots win 4/4.
- Levers in order:
  1. research node strength (the research preset gives up to 10 points; trim the biggest global buffs)
  2. hero power (Vega's damage, Rook's aura strength)
  3. Drone Bay's late tiers once more (Spectre Swarm / Interceptor vs flying), keeping it the best anti-air
- Measure with `npm run balance -- --map dustfall-mine,verdant-hollow --difficulty hard --bots all --seeds 4 --loadout default`, plus a final full run of both loadouts (both must still meet the `none` targets). Commit the final report as `docs/balance/g4-after.md`, and update docs/balance/README.md's findings section to describe the shipped content.
`npm run check` green. Changelog. Commit on `g4/balance`.
