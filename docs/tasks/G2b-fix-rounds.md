# G2b-fix-rounds: F3 (round variety, rounds 15–80)
- **Tier:** sonnet-builder · **Owns:** src/data/rounds/**, tools/round-gen.ts, tests/sim/p2-10-*.test.ts, tests/sim/g2b-rounds-*.test.ts
- Rounds 1–14 stay exactly as they are.
- Rework rounds 15–80 so spacing and composition vary:
  - dense rushes (spacing 0.1–0.3 s) that reward splash/chain
  - spread-out tanky groups
  - mixed-lane flying waves
  - camo/regen "theme" rounds
  - breather rounds after boss rounds
  - Fix `MAX_SPACING` clamping in tools/round-gen.ts.
- Hand-author the milestone and boss rounds (15, 22, 24, 25, 28, 40, 60, 80) plus at least 10 "signature" rounds; generated ones fill the rest.
- Keep the milestones (PLAN §1.3) and the pacing targets (PLAN §1.10: Medium 45–60 min including build time, so roughly 60–90 s per late round).
- Tests: a spacing histogram must show real variety (e.g. ≥15% of groups in rounds 15–80 under 0.35 s spacing, ≥15% over 1.2 s); milestones present; the monotone-ish RBE rule kept; a printed table.

`npm run check` green. Changelog. Commit on `g2b/rounds`.
