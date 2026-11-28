# G3-fix-sonnet: G3 F5 + the Sonnet parts of F6
- **Tier:** sonnet-builder · **Owns:** src/game/ui/hud/**, src/game/scenes/{MapSelect,Menu}.ts, src/game/input/** (hero tap radius only; if pickTower lives in Game.ts, make the minimal edit there and note it), docs/requests.md, tests/ui/g3-*, tests/e2e/* (music assertion only)
- **F5:**
  - With a hero picked, the shop grid (10 cards) must not hide cards under Start: shrink the card height, add a 4th column on narrow layouts, or make the shop scroll; the hero card always shows fully
  - "Commander Rook" fits its card (wrap or shrink the font, min 18 px)
  - hero tap radius uses the hero footprint
- **F6 (Sonnet parts):**
  - mark the five done entries in docs/requests.md as done
  - remove the Menu `openProfile` workaround (ProfileScene is registered in main.ts now)
  - add a `musicMode()` accessor to `GameTestHook` (minimal Game.ts edit allowed) and assert the boss track switch in the Rimeholm boss e2e
  - If `meta.hasSavedMatch()` exists (the Opus card adds it), MapSelect Start asks "Replace your saved match?" before starting; otherwise leave a TODO.
- Screenshots of the hero-picked shop on pixel-7 and desktop; look at them.
`npm run check`, `npm run build` and the touched e2e green. Changelog. Commit on `g3/sonnet`.
