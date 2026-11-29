# G5-fix-opus: storage integrity + XP edge cases (G5 F2, F5, F8, F12)
- **Tier:** opus-engineer · **Owns:** `src/data/schemas.ts` (ProfileSchema + Settings migration), `src/meta/**`, `src/game/scenes/Game.ts` (the F12 lines only), tests for these
- **F2 + F5:** move **Labs levels, achievements and daily-crate state** (the parts that carry Shards value) into the Profile:
  - `ProfileSchema.labs`, `achievements` and `daily`, all optional with defaults, plus a migration that folds the current separate keys (`labs`, `breachline.extras.v1` achievements/daily) in once.
  - Stats, seen-units and mode records may stay per-device in extras (no currency value), but make the split explicit in comments.
  - Save codes (BL1 export) carry the new fields; a replace-import restores Labs consistently with Shards.
  - Tests: export → import on a fresh device round-trips Labs/achievements/daily; no double crate or achievement pay; old 1.0.1 profiles load.
- **F8 (Orchestrator decision):** 1.0.x stored `graphics: 'high'` as its default, so nobody explicitly chose it. Migrate a stored `'high'` → `'auto'` **once** (with a settings-version flag), and keep `'low'`. After the migration, explicit choices are respected.
- **F12:** when Game.ts discards a save because the content hash changed, pay its unpaid tower XP via `quitTowerXpFromSave` first (same no-double-count token).
- **F13, stepper pacing:** no change. A TD sim slowing down on very slow devices (rather than spiralling) is acceptable; document it in docs/PLAYTEST.md's device section.
`npm run check` and `npm run build` green; the meta and e2e smoke specs pass on Chrome. Changelog. Commit on `g5/opus`.
