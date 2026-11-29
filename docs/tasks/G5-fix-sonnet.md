# G5-fix-sonnet: UI fit + small gaps (G5 F1, F3, F6, F7, F10, F11, F14)
- **Tier:** sonnet-builder · **Owns:** `src/game/ui/hud/**`, `src/game/ui/tutorial/**`, `src/game/ui/daily/**`, `src/meta/extras.ts` + `src/meta/modeRecords.ts` (in-memory fallback only; G5-fix-opus moves currency-bearing fields into the Profile in parallel, so keep your change to the storage-unavailable fallback, fenced `// G5-F3`), `src/game/ui/transitions.ts`, `src/game/views/BossExplosions.ts`, `src/game/scenes/MapSelect.ts`, `src/game/ui/sandbox/**`, `src/data/modes/dailyPool.ts`, `package.json` (version), comments anywhere for F10, `tests/e2e/p4-10-tutorial.spec.ts` and related specs, `tests/ui/g5-*`
- Read docs/reviews/G5.md.
- **F1:** the tutorial highlight is 56 px off (the P5-56 XP widget moved the rows). Export one layout function for the real tower-panel rects (target button, upgrade cards) used by the HUD, `Tutorial.ts` and the e2e. No hard-coded y values.
- **F3:** when localStorage/IDB is unavailable (the sandboxed claude.ai frame), extras and mode records must fall back to an in-memory store for the session, so the crate pays at most once per page load and Stats, Bestiary and achievements record. Check the `saveExtras` result in `crate.ts`.
- **F6:**
  - the upgrade card stat line sits on the border
  - Sandbox shop with 3 hero rows: names cut off, the pager label overprints a card (shopLayout.ts:40-48)
  - the map-select "1/3" counter overlaps the planet art
  - Sandbox lane buttons overlap on 4-lane maps
  Fix each, with unit fit tests where possible.
- **F7:** motion/FX prefs should read Auto's *effective* graphics level (Low → no boss-death shake or debris).
- **F10:** remove the 12 source comments naming the inspiring franchise (the list is in G5.md); the original-IP rule.
- **F11:**
  - add `crystal-caverns` to the daily pool
  - bump `package.json` to **1.1.0**
  - check the Breach XP row: if P5-60 hasn't set `difficultyMul` for Breach (src/data/progression.ts), note it in requests; P5-60 owns that number.
- **F14:** make the e2e suite stop rewriting tracked `docs/screens/*.png` by default. Write screenshots to `test-results/` unless `PW_SCREENSHOTS=1`.
`npm run check` green; the tutorial, menu, p3-33-hud and sandbox e2e on Chrome desktop + pixel-7. Changelog. Commit on `g5/sonnet`. Never commit node_modules.
