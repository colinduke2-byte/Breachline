# G1-fix-opus: G1 findings F2–F6
- **Tier:** opus-engineer · **Gate:** G1 delta → contract freeze
- **Owns:** src/sim/**, src/data/schemas.ts, src/game/ui/port.ts (additive only), src/game/ui/simPort.ts, src/game/ui/hud/** (only to consume new additive fields, e.g. targetingModes), tests/sim/**, tests/game/**
- **Do not touch:** tests/e2e/** (Sonnet G1-fix-sonnet)

Fix F2 (splash hits its own fresh children), F3 (homing parks on the target it already hit; update the schema text), F4 (hit-ring size from the max interned pierce, bounded, plus a dense-stack test), F5 (contract text fixes; `unitLeaked` gains x/y and lane; then make the game layer's leak flash use them) and F6 (add `targetingModes` to SelectedTowerVM now and wire it; put the other F6 gaps in docs/tasks/CARRYOVER-G1.md for the Phase 2 primitives card) per docs/reviews/G1.md.

Each fix gets a regression test reproducing Fable's case. The golden replay hash may change; if so, explain why in the changelog. `npm run check` and `npm run build` green. Commit on `g1/opus`.
