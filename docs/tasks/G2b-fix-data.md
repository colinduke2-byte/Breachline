# G2b-fix-data: F1, F4, F6, F8 (tower data, unlocks, single-tower rule)
- **Tier:** sonnet-builder · **Owns:** src/data/towers/*.ts, src/data/standard.ts (header comment only), docs/requests.md (mark done items), tests/sim/g2b-*.test.ts, tests/sim/p2-2*-*.test.ts, tests/sim/p2-30-*.test.ts
- **Orchestrator decisions:**
  - **F1, single-tower rule definition:** on **Easy and Medium**, every tower that costs ≤ starting cash (Pulse, Scatter, Sniper, Missile, Cryo, Arc) must clear rounds 1–14 alone with a reasonable bot: buy the tower, then spend all cash on more copies of it and its upgrades. Towers costing more than starting cash (Drone 850, Laser 750, Ore 1000) and Hard difficulty are **exempt**. Ore is exempt entirely, being an economy tower.
  - **Missile fix:** give the missile `homing: true` (data only), then tune minimally until the rule passes.
  - **Cryo** must pass too (it's ground-only and freezes). If it can't kill alone, small damage tuning is allowed.
- **F1 test:** add a headless test (copy tests/sim/standard-harness.ts patterns) running the rule for the 6 towers on Dustfall Easy and Medium, rounds 1–14. Keep rounds 1–14 unchanged (another builder is reworking rounds 15–80 only).
- **F4:** Ore `unlockLevel: 6`; Cryo T3/T4 `xpRequired` 300/900. Add a test asserting the PLAN §1.7 unlock table and that every attack tower's T3/T4 has 300/900.
- **F6:**
  - Sniper B2 Burst Fire shouldn't triple all A-path damage for $400. Rebalance (e.g. fewer shots, a higher cost, or slower spacing).
  - Bunker Buster becomes a real boss answer (much higher damage, or a shorter cooldown).
  - Cluster bomblets respect Fragmentation (A2+B2 bomblets get `bypassImmunity: ['blast']` via the patch).
  - Keep every PLAN §1.3 threat with ≥2 answers.
- **F8:** fix the stale Drone Bay header (Orbital Strike works), mark the done requests in docs/requests.md as done, and update the standard.ts header text.

`npm run check` green. Changelog with the rule results table. Commit on `g2b/data`.
