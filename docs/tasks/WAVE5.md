# Wave 5: "More of everything" (overnight, after 1.0)
Colin (2026-11-28): more towers, enemies, upgrades and maps, plus anything else that improves the game; tracks: feel and juice, content, balance, performance. Full wave.

**Stage A (parallel, now):** P5-00 Opus primitives · P5-30 Opus perf · P5-20/21 maps · P5-40 hero · P5-41 modes · P5-50 combat FX · P5-51 juice and motion · P5-52 audio · P5-53 HUD and menus scale-up
**Stage B (after P5-00 merges):** P5-10 Gravity Well · P5-11 Radar Array · P5-12 Inferno Projector · P5-13 enemies I · P5-14 enemies II plus the Hive Queen boss
**Stage C (after B):** P5-60 Opus integration (new units into rounds, bots learn the new towers, full balance, G4 leftovers) · P5-61 research, achievements, challenges and help for the new content
**Gate:** G5 Fable → fixes → delta → main → republish the artifact.

**Rules for every card:**
- Golden rules in CLAUDE.md. The 2×4 upgrade rule stands (4/2, never 3/3).
- New content goes into `src/data/standard.ts` marker blocks (append only).
- Art is flat-vector SVG in `assets/svg/**`, matching the existing style, distinguishable at 24 px, then `npm run atlas`. Commit the regenerated atlas; the Orchestrator re-runs it if merges conflict.
- Only Opus edits `schemas.ts`, `sim/world.ts` events or `sim/behaviors/types.ts`.
- Original IP only.

**Content IDs (reserve, don't rename):**
- Towers: `gravity`, `radar`, `inferno`
- Units: `aegis`, `phantom`, `mender`, `burrower`, `hive-queen` (boss)
- Maps: `cinder-rift`, `orbit-nine`
- Hero: `juno`

**Added 00:26 (Colin):** P5-15 Drone Bay rework. Hotfix 1.0.1 (freeplay continue + hero pops) on main.

**Added 00:05 (Colin: "anything else that would make it feel like a more full game like btd5, more upgrades for research and other things"):**
- P5-62 Research 2.0 · P5-63 Tower Labs · P5-64 Breach difficulty, Deflation and medals · P5-65 daily crate, stats, bestiary, Support Drops
- P5-22 Tidewater Docks and P5-23 Crystal Caverns maps
- These start as running agents free up (the box is CPU-bound).
- Earlier additions: P5-54/55 per-tier tower art; P5-56 live tower XP.

**Integration TODO (Orchestrator / P5-60 at stage C):**
- Game.ts: call `musicModeForMap(mapId, bossAlive)` + `setBossLayer(alive)` (P5-52)
- Confirm the new towers' audio fx kinds (P5-52 guessed burst/beam/ramp)
- Tower recoil wired in TowerViews (P5-54)
- Labs and Stats/Bestiary Menu buttons (P5-63/65 requests)
- Full `npm run check` once the box is quiet
- Daily Challenge hooks in Game.ts / matchConfigFromParams (`withDailyChallenge`, `dailySeed`, no seed increment on Restart) (P5-41)
- Challenge-level round set + start cash so Boss Rush doesn't need its own difficulty; `unitSpeedMul` rule for the "Fast units" daily (P5-41 requests → Opus)
- Challenge list paging (Boss Rush is the 6th row) + `drawDailyCard` in MapSelect (→ P5-53 or integration)
- Juno Overclock point-target single-tower selector (P5-40 request → Opus, optional)
- Colin playtest (00:53, Dustfall Hard, a Pulse-heavy build): r70–79 felt easy with **$29.7k banked unspent at r76**, then **lost at r80** (Titan). For P5-60: smooth the curve. The r70s need more pressure, r80 less of a cliff, and the late-game cash glut needs a sink (Labs/T5s will help). Colin said "nvm about the difficulty", so this is a feel issue, not a mandate to make Hard harder overall.
- P5-51 requests: `reduceMotion` in SettingsSchema (Opus) + a toggle (P5-53); `addPressSpring` in makeButton; a HUD life-counter shake hook; shared boss-bar geometry.
- G5 notes from P5-30: (a) the help "modes" page overflows (scale 0.6, 774 > 516.6) because the challenge and mode list grew, so split it; (b) the stepper is fed Phaser's smoothed delta, so slow devices play in slow motion (an Opus decision); (c) new particle kinds need Low budgets.
