# G3-fix-opus: G3 F1–F4 + the Opus parts of F6
- **Tier:** opus-engineer · **Owns:** src/meta/**, src/game/matchContent.ts, src/game/scenes/Game.ts (save/resume hooks only), src/data/schemas.ts (moving the meta schemas), src/sim/** (only if needed for F2 mid-round saves; no behavior change, golden unchanged), tests/meta/**, tests/game/g3-*
Per docs/reviews/G3.md:
- **F1:**
  - three-state `kv.get` (found / missing / error); never write a default profile after a failed read (keep in-memory and show a notice; retry later)
  - mirror the profile to localStorage as a second copy and take the newer `updatedAt` on load (reconcile tiers)
  - reopen IndexedDB and retry on a failed write; surface failures as notices
  - show the memory-only fallback to the player (a menu notice "Progress can't be saved in this browser mode")
  - Tests reproducing Fable's probes.
- **F2:** Nonstop matches must be resumable. Save at chained round ends mid-round (snapshot restore must be exact, with an equality test). If exact mid-round restore isn't feasible, Quit in Nonstop confirms and pays the loss, and tab-close saves at the next safe point. Prefer the real fix.
- **F3:** a typed `hero` in `MetaWorldInputs` + the match-save zod shape; store `heroId` and `drops` in `MatchSaveConfig`; Continue → Restart keeps the hero and the drops brought. Tests.
- **F4:** commit the reward and clear the match save in **one** transaction (IndexedDB transaction over both keys; localStorage best effort with an idempotency token so a replayed final round can't pay twice). Test with a kill-between-writes simulation.
- **F4 decision (orchestrator):** keep max-merge for shards/drops (friends-only game); document in docs/PLAYTEST.md that merge-import is generous.
- **F6 (Opus parts):**
  - move `ProgressionSchema`/`ProfileSchema` into `schemas.ts` (re-export from meta for compatibility)
  - remove the BTD-naming comment at `schemas.ts:729`
  - "starting a new match replaces a saved one" must ask for confirmation first (a Game-scene start hook with a simple confirm, or block at MapSelect with a dialog if Continue exists; coordinate: the Sonnet card owns MapSelect, so expose a `meta.hasSavedMatch()` helper and note it)
`npm run check` and `npm run build` green; e2e for meta/loadout specs (`PW_CHANNEL=chrome`, unique PW_PORT). Changelog. Commit on `g3/opus`.

## Result (opus-engineer, 2026-11-27)
Contracts touched (all additive, no `SNAPSHOT_VERSION` / `MATCH_SAVE_VERSION` / `PROFILE_VERSION` bump, golden unchanged, no sim edit). Flag for the delta review:
- `KvStore` (src/meta/kv.ts): new required members `read(key): Promise<KvRead>` (`found` / `missing` / `error`) and `setMany(entries)` (IndexedDB: one transaction). `get` kept (convenience). New `openMirrorStore(primary, env)`. IndexedDB store reopens the connection once and retries a failed op.
- `MetaService`: `hasSavedMatch()`, `storageWarning` (persistent line or null), `retryStorage()`, option `mirror`; `STORAGE_NOTICE` texts. Notices now include the memory-backend notice.
- Persisted formats (optional fields): `Profile.paidAwards?: string[]` (award idempotency tokens, capped 16, union on merge); `MatchSave.matchId?`; `MatchSaveConfig.heroId?: string | null`, `drops?`; `MetaWorldInputs.hero?: string | null` (all in the zod shape). `checkMatchSave` now returns the PARSED value.
- `MatchEndSummary.alreadyPaid?: true` (a replayed award; `awarded` false).
- `MatchSession`: chained Nonstop round ends are saved mid-round; `matchId` option/field; exports `awardToken`, `newMatchId`, `PAID_AWARDS_KEPT`.
- src/game/matchContent.ts: `LoadoutInputs` removed (use `MetaWorldInputs`); `matchConfigFromSave(config, inputs?)` returns `heroId` / `drops` (fallbacks for pre-G3 saves); new `saveConfigOf(cfg)`.
- src/data/schemas.ts: `ProgressionSchema`, `SettingsSchema` (+ `SettingsData`), `PROFILE_VERSION`, `MedalRecordSchema`, `ProfileStatsSchema`, `ProfileSchema` moved here; src/meta/schema.ts re-exports; `sanitizeSettings` / `DEFAULT_SETTINGS` now derive from `SettingsSchema` (same behaviour, tested).

Follow-ups for other owners (docs/requests.md is owned by the Sonnet card this wave, so listed here):
- MapSelect / Loadout (Sonnet): confirm "Replace your saved match?" before Start when `meta.hasSavedMatch()`.
- Menu (Sonnet, optional): show `meta.storageWarning` as a persistent line (today it appears once via `takeNotices`).
- Match-end card (Sonnet, optional): `summary.alreadyPaid` -> "Rewards already received" instead of "Sandbox: no rewards".
- tests/e2e/p3-34-loadout.spec.ts `seedProfile` now writes `updatedAt: Date.now()` (a seed older than the mirrored first-boot default loses, by design).
