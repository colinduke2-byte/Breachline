# G2b-fix-fx: F5 + F7 (FX gaps, Phase 2 browser tests, screenshots)
- **Tier:** sonnet-builder · **Owns:** src/game/views/**, tests/game/**, tests/e2e/**, docs/screens/**, tools/shots-*.mjs, src/dev/**
- **F5:**
  - `TowerFx.ramp` keys slots by tower id **and beam index**, so Split Beam / Prism Array show all beams.
  - The Sniper's hitscan gets its own tracer (`proj-sniper` streak) instead of the Arc lightning. Tell them apart by tower def or visual key in the `towerFx` payload.
  - Add FX entries for `bunker`, `maelstrom`, `solar` and `strafe`, and fix or remove the dead `shockwave` entry (check the real ability ids in src/data/towers/*.ts).
- **F7:** add an e2e that starts a Sandbox match on **Verdant Hollow** and on **Rimeholm Colony**, places 3 different Phase 2 towers, spawns a few units via the sandbox panel, runs a round, and asserts no page errors. Run it with `PW_CHANNEL=chrome` on desktop-chromium + pixel-7. Refresh docs/screens with current Phase 2 screenshots (map select, a Verdant match with Laser + Arc + Cryo FX visible, a Rimeholm match with a boss), and look at them.

`npm run check`, `npm run build` and e2e green. Changelog. Commit on `g2b/fx`.
