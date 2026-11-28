# G4-fix-balance-2: G4 F3 remainder (escalated from Sonnet, Opus)
- **Tier:** opus-engineer · **Owns:** src/data/roundgen.ts, src/data/rounds/**, src/data/difficulties.ts, src/data/maps/*.ts (roundPressure only), src/data/towers/sniper.ts (Rail Sniper), tests/sim/** touching those values, docs/balance/g4-after*.md, docs/balance/README.md
- **State after the G4-fix-balance merge** (see docs/balance/g4-after.md): drone-air fixed; research and hero trims landed. Still unmet on **Dustfall and Verdant Hard with the default loadout**: the generalist (plus eco-rush, bulwark and missile-sniper) wins at 100% lives in every seed, and 6 of 10 bots win 4/4 on Verdant. Research and hero cuts moved nothing, because Verdant Hard is won at 100% even with the `none` loadout.
- The late-round ease (the 0.70 floor in round gen, which Fable's F3 flagged) and Rail Sniper's base stats are the remaining levers. Prefer a **Hard-only** lever (a difficulty pressure multiplier, or a Hard-specific late floor) so Easy and Medium stay where they are.
- **Targets** (Hard, Dustfall + Verdant):
  - **default:** the generalist wins but drops lives in at least one seed per map; at most ~5 of 10 bots win 4/4.
  - **none:** the generalist still wins both maps; every existing `none` target from docs/balance/README.md still holds.
  - **Everywhere:** no new one-type wins, and no tower above 60% of damage.
  - **Rimeholm Hard default:** the generalist must not drop below 2/4.
- Determinism: golden tests may change only if round content changes; update goldens deliberately and say so.
- Measure with `npm run balance` (both loadouts, all bots, 4 seeds for the final run). Append the results to docs/balance/g4-after.md (or g4-after-2.md) and update the README findings.
`npm run check` green. Changelog. Commit on `g4/balance2`.

## Contract change (opus-engineer, flag for the next Fable gate)
- **schemas.ts, additive:** `DifficultyDef.lateScaling?: { fromRound, hpPerRound, speedPerRound, popCashMul? }`.
  For rounds past `fromRound`, with j = min(round, finalRound) − fromRound: multi-HP layer HP × (1 + hpPerRound·j),
  unit speed × (1 + speedPerRound·j), pop cash × popCashMul (default 1). Held at its finalRound value in freeplay,
  with freeplay scaling added on top. Applies in every mode on that difficulty, so the Hard Challenges
  (Nonstop, Zero Tolerance, Austerity) get it too. Absent = old behaviour.
- **src/sim/rounds.ts** `roundScaling(rules, round, finalRound, freeplay, out, late?)`: optional sixth parameter.
  **src/sim/world.ts** `updateScaling` passes `difficulty.lateScaling`. No event, snapshot or behavior-interface
  change; scaling is recomputed from `state.round`, so restores match (tested).
- Outside the card's owned paths: src/data/schemas.ts, src/sim/rounds.ts, src/sim/world.ts (the sim hook the
  schema field needs) and the new tests/sim/g4-late-scaling.test.ts.
- Golden b27995dc → 84865b76: content hash only (the Hard difficulty gained the field; the golden run is Medium r1–5,
  and with the field removed the hash is b27995dc again).
- Result: docs/balance/g4-after-2.md. The "generalist drops lives" target is NOT met; diagnosis and next lever
  (Commander Rook) are there.
