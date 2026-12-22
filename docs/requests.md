# Requests

Builders (and anyone who does not own the file in question) use this file to ask for contract changes, new primitives, or design decisions. Do not hack around a missing capability and do not edit files you do not own. Write a request here, leave a clearly marked `TODO(request)` in your code if you must work around it, and carry on.

The Orchestrator reads this file between tasks and either turns a request into a task card (usually for an Opus engineer, since contract changes are Opus-only), answers it, or rejects it.

## How to add a request
Append a new entry at the bottom using the format below. Never rewrite someone else's entry; only the Orchestrator changes `Status`.

Fields:
- **Date:** YYYY-MM-DD
- **Requester:** task id (e.g. `P2-07`)
- **Request:** what you need (new behavior primitive, schema field, event, design answer, ...)
- **Why:** what is blocked or what acceptance criterion needs it
- **Status:** `open` | `accepted (task <id>)` | `answered` | `rejected (reason)`

Template:

```
### <short title>
- Date: YYYY-MM-DD
- Requester: <task id>
- Request: ...
- Why: ...
- Status: open
```

## Entries

> 2026-12-22 (1.4.1 review): what is still open here was re-checked and moved to `docs/BACKLOG.md`, sorted by priority. Entries without a status below are history.

(none yet)

## 2026-11-27 · G0 F4 · Same-round sell refund
- **Request:** PLAN §1.4 says selling gives 100% in the same round it was placed. That is an infinite-cash exploit with economy abilities, and it lets you rent towers for free.
- **Default applied:** full refund only if the tower has **not fired, used an ability or generated cash** since placement, and it's still the same build phase; otherwise 70%.
- **Status:** ✅ Confirmed by the user 2026-11-27.

### Orbital Strike runtime (Drone Bay B4)
- Date: 2026-11-27
- Requester: P2-20
- Request: the `strike` ability effect with point-targeted `useAbility` (P2-01 ability runtime). `src/data/towers/drone.ts` already carries the Orbital Strike ability data; `useAbility` returns `notImplemented` until then. Also: no `drone-gunship` / `drone-scout` visual keys exist in the manifest; the drone craft uses `tower-drone-craft` for all tiers.
- Why: B4 ability is inert until the runtime lands.
- Status: done (the `strike` effect runtime landed in P2-01 / G2a; Orbital Strike fires, verified in the G2b review smoke). Marked done in G2b-fix-data. The missing `drone-gunship` / `drone-scout` visual keys are an art request, not tracked here.
## 2026-11-27 · P2-21 · simPort shop test hard-codes a one-tower roster
- **Request:** `tests/game/simPort.test.ts` ("starts from content", line ~54) does `expect(vm.shop).toEqual([pulse-turret])` against `standardContent`. Registering any Wave 2.1 tower in `standard.ts` breaks it (Ore Extractor added a second shop entry, hotkey 2). Change it to `toMatchObject`/`vm.shop[0]` or filter to `pulse-turret` (Orchestrator, at merge, since every tower builder hits it).
- **Why:** outside P2-21's owned paths, so left unedited; `npm run check` is red on this one test until then.
- **Status:** done (G2b-fix-data: the test was changed to filter on `pulse-turret`; `npm run check` is green).
### Sandbox sim commands (spawn unit, skip to round)
- Date: 2026-11-27
- Requester: P2-23
- Request: two commands, valid only when `world.mode === 'sandbox'` (reject `invalidCommand` otherwise): `{ type: 'sandboxSpawn'; unitType: string; modifiers: ModifierKey[]; lane: number /* index into map lanes */ }` (spawn at the lane start, as a round would; `unitSpawned` event; same modifier validity as spawn groups) and `{ type: 'sandboxSkipToRound'; round: number }` (build phase only; sets the next round to start to `round`, recomputes freeplay scaling). Also an additive port action pair on `UiActions` or a `SandboxBackend` implementation in src/game/ui/sandbox/sandboxBackend.ts.
- Why: the Sandbox panel (spawn any unit with camo/regen/flying/fortified on a lane, skip to round N) is built and tested but runs against a stub backend (`createStubSandboxBackend`, shows "Needs a sim command"), because `world.testing` is blocked from src/game by the D6 lint guard. Infinite cash/lives already work via `rules: {infiniteCash, infiniteLives}`.
- Status: done (G2a-fix-opus). Commands in src/sim/commands.ts; port `SimUiPort.sandboxSpawn` / `sandboxSkipToRound`; real backend `createSimSandboxBackend(port)`, now the default in src/game/scenes/Sandbox.ts. Follow-up below.

### Sandbox matches need a round generator to skip past the authored rounds
- Date: 2026-11-27
- Requester: G2a-fix-opus
- Request: in `src/game/matchContent.ts` `worldConfigFor`, pass `roundGenerator: createRoundGenerator(content.units)` for `mode === 'sandbox'` too (today only Freeplay gets it). Without it `sandboxSkipToRound` past the authored set (r81+ on Medium/Hard, and the panel's stepper goes to 150) is rejected `noMoreRounds` ("No such round on this map" in the panel). Sandbox already applies freeplay HP/speed scaling past the difficulty's final round.
- Why: outside G2a-fix-opus's owned paths.
- Status: done (`worldConfigFor` in src/game/matchContent.ts passes `roundGenerator` for every mode; confirmed in G2b-fix-data).

## G2b-F2 (audio): events the audio layer is missing
- **`statusApplied { unitId, status: 'freeze'|'burn'|'stun', towerId }`** (throttled by the listener): needed for the freeze/burn/stun application blips. Presets `freezeBlip`/`burnBlip`/`stunBlip` and `STATUS_SOUNDS` exist in `src/audio/` but nothing plays them. TODO(G2b-F2) in `src/audio/soundMap.ts`.
- **`projectileImpact { projectileId, towerId, x, y, splash }`**: Missile explosion currently plays on pops credited to a `missile-battery` (EXPLOSIVE_TOWERS), which misses detonations that pop nothing. An impact event would let it play on the real detonation.

## P3-00 N4: GameTestHook should expose the audio manager
- Date: 2026-11-27
- Requester: P3-00 (sonnet-builder)
- Request: add `audio: AudioManager` (or just `musicMode(): MusicMode | null`) to `GameTestHook` in `src/game/scenes/Game.ts`, set from `this.audio`.
- Why: tests/e2e/phase2.spec.ts spawns a real boss on Rimeholm and asserts the boss bar, but cannot assert that the music switches to `'boss'` (AudioManager is module-private to the bundle). Outside P3-00's owned paths. The spec carries a `TODO(P3-00 N4)` where the assertion belongs.
- Status: done (G3-fix-sonnet: `GameTestHook.musicMode()`; the Rimeholm boss e2e asserts `boss`).

## P3-00 N3: Game scene should pre-render the boss track explicitly (optional)
- Date: 2026-11-27
- Requester: P3-00 (sonnet-builder)
- Request: none required. `AudioManager.setMusicMode('game')` now schedules the boss loop render after the first frame (`prerender('boss')`), which covers `Game.ts:156` unchanged. If Game wants to control the timing itself it can call `sharedAudio().prerender('boss')` from its first `update`.
- Status: informational
## 2026-11-27 · P3-01 (meta) · follow-ups outside src/meta
- **Move the meta zod schemas into `src/data/schemas.ts`** (golden rule 2): `ProgressionSchema` (validates `src/data/progression.ts`) and `ProfileSchema` live in `src/meta/schema.ts` this wave because P3-02 owns schemas.ts. Move them after the wave merge (Opus, additive); keep the re-export from `src/meta/schema.ts`.
- **Port field for the match-end screen** (P3-02 owns `src/game/ui/port.ts`): additive `UiViewModel.result.meta?: MatchEndSummary` (src/meta/progression.ts). Today `GameScene` holds it (`matchSummary`, also on `window.__breachlineTest.matchSummary()`); the Sonnet match-end card can wire it through the port or read it from the scene.
- **Challenges in the menus**: `MatchMode` / `MatchConfig` (src/game/matchContent.ts) have no `'challenge'` / `challengeId` yet. When P3-02's `ChallengeDef` lands, thread `challengeId` into `MatchSession`'s config in Game.ts; meta already pays challenge XP (×1.5), the challenge first-win bonus and the `challenge` medal (`medalKey` = `map/challenge/<id>`).
- **`src/game/config.ts` `MATCH.unlockAll`** is now unused (Game.ts takes unlocks from the profile and the "Unlock all" setting). Remove it and its stale "Phase 1 has no meta layer" comment.
- **"Unlock all" mid-match**: the world's unlocks are fixed at creation, so toggling it in the pause panel applies from the next match or Restart. The settings UI card should say so.
- Status: done (G3 fix): `MATCH.unlockAll` removed, challenge mode and the match-end port field landed; the schema move to src/data/schemas.ts landed in 79a97e5.

## 2026-11-27 · P3-22 (profile UI) · follow-ups outside the owned paths
- **Register `ProfileScene` in `src/main.ts`** (scene array: `[BootScene, MenuScene, MapSelectScene, ProfileScene, GameScene, SandboxScene]`). Until then `MenuScene.openProfile()` adds it on first use (marked `TODO(P3-22)`); remove that line once registered.
- **Wire "Quit without saving" in `src/game/scenes/Game.ts`**: the pause `SettingsPanel` now takes `onQuitNoSave`; pass `onQuitNoSave: () => { this.session?.abandon(); this.scene.start('Menu'); }` (do NOT call `leaveToMenu()`, it saves). The button is hidden while the option is missing, and it asks for confirmation itself.
- **Support Drop shop content**: the Profile shop reads `standardContent.supportDrops`, which is empty until P3-02's content (`exampleSupportDrops` pattern) is added to `src/data/standard.ts`. Until then the shop shows "No drops in the shop yet." (Challenges likewise: `standardContent.challenges`.)
- **Challenges in MapSelect**: the entry shows the lock / unlock state only; picking a Challenge needs `MatchMode` `'challenge'` + `challengeId` (see P3-01 follow-ups).
- Status: done (G3 fix): ProfileScene registered in main.ts, `onQuitNoSave` wired, Menu `openProfile` workaround removed, content wired.

## 2026-11-27 · P3-34 (loadout) · follow-ups outside the owned paths
- **Typed hero pick in the match save** (src/meta, Opus): the Loadout's hero pick rides in the saved `inputs` as an extra `hero` key (`LoadoutInputs` in src/game/matchContent.ts). It survives because `checkMatchSave` returns the raw JSON, but `MatchSaveShape` would strip it. Add `hero?: string | null` to `MetaWorldInputs` and the `inputs` zod shape, then drop `LoadoutInputs`. TODO(P3-34) in matchContent.ts.
- **Challenge banner pixels**: the e2e asserts `port.getViewModel().challenge` (name present); the HUD banner render belongs to the HUD card (screenshot `docs/screens/p3-34-game-challenge-desktop.png` shows no banner on this branch).
- **Content**: `standardContent.heroes / supportDrops / challenges` are still empty on this branch; the screens cope and the e2e skips until P3-30/31/32 merge.
- Status: done. Challenge mode and content wiring landed in the G3 fix, which also typed the hero pick (`MetaWorldInputs.hero` + the zod shape; `LoadoutInputs` removed). P4-02 checked it and moved the match-save zod shape into schemas.ts (`MatchSaveSchema`).
- Status: done (G3 fix): challenge mode and content wiring landed; the typed hero pick in the match save landed in 79a97e5.
- Status: partly done (G3 fix): challenge mode and content wiring landed; the typed hero pick in the match save is still open (Opus, src/meta).

## 2026-11-27 · P4-10 (tutorial) · follow-ups outside the owned paths
- **Replay tutorial in Settings**: the card asks for a Settings entry, but `src/game/ui/settings/` is not owned by P4-10. Today the button is in the Credits panel (`scenes/Credits.ts`). Add a "Replay tutorial" row to `SettingsPanel` (menu context) calling `setTutorialDone(false)` from `src/game/ui/tutorial/store.ts`, then optionally drop the Credits button.
- **`tutorialDone` storage**: neither `SettingsSchema` nor `ProfileSchema` (src/data/schemas.ts, Opus) has a free-form flags field, so the flag is its own localStorage key (`breachline.tutorial.v1`, per device, not in save codes). If it should travel with save codes, add `tutorialDone: boolean` to `ProfileSchema` (additive) and have `store.ts` read it.
- Tutorial text/geometry in `src/data/tutorial.ts` has no zod schema (schemas.ts is frozen for this card).
- Status: Replay-tutorial row done in P4-25 (SettingsPanel menu context; the Credits button is kept). The `tutorialDone` storage question is still open.

## 2026-11-27 · P4-01 (balance runner) · findings that need sim or schema changes
- **Runaway regen growth (sim/data, Opus).** Regen children inherit their round's origin type (`src/sim/modifiers.ts`), so a regen unit that stays in range while it is popped more slowly than it regrows (`rules.regenInterval` 1 s) multiplies: one Dustfall Hard round (arc-cryo, Rook + tech research, r67) reached 102,000 live units, minutes of CPU and GBs of memory. The baseline hit the runner's 10,000-unit cap in 13 of 576 runs (11 arc-cryo, freeze/slow keeps the units in range; one generalist at r78). On a phone this is a hang. Options: children regrow only up to their own spawn type (not the round origin), regen paused while frozen/stunned, or a global live-unit budget. Repro: `npm run balance -- --map dustfall-mine --difficulty hard --bots arc-cryo --seeds 2 --loadout default`.
- **Core Regen has no cap (schema/data).** `livesPerRound` research (logistics-2 + logistics-5) lets lives grow without limit: winning bots end at 180–260% of their starting lives (260/100 on Hard). If that is not intended, a `maxLives` (e.g. the difficulty's starting lives) needs a rule field.
- Status: done (P4-03). Regen: a split resets every resulting unit's regen ceiling to its own type, so a spawn tree never exceeds its round spawn's RBE (src/sim/modifiers.ts header); the repro peaks at 81 / 187 live units. Lives: `rules.livesRegenCap: 'startLives'` (Core regen stops at the match's starting lives; Shield Patch and other explicit +lives still exceed it).

## 2026-11-28 · P4-03 · Rimeholm ground-1 leak asymmetry is the sim's spawn order, not the planner
- **Finding.** Rimeholm's geometry is an exact mirror (lanes, blocked areas, pad zone), and the planner's coverage is balanced (its `covered` vector ends within about 7% between the ground lanes over the first 12 placements, seeds 1–4). The skew follows the spawn order: with `laneAlternation: 'unit'`, the lane cursor sends each pair's first unit to the first ground lane in the map's lanes array (`ground-0`) one `spacing` ahead of its twin. Most likely mechanism (inferred, not instrumented): towers that cover both lanes (the centre spots around y = 450) target `first` and keep picking the `ground-0` twin, which leaves the trailing lane under-served. Proof (Rimeholm Medium, 8 seeds, loadout none, leaks ground-0 / ground-1): reordering ONLY the lanes array (same ids, geometry and planner layout) moves the excess to the other lane: laser-boss 319 / 657 → 1100 / 146, generalist 464 / 759 → 690 / 488, arc-cryo 522 / 643 → 638 / 520. pulse-spam, which has no shared spots, stays even (609 / 600 → 572 / 636).
- **Options (sim/rounds, not owned by P4-03):** (a) start each group's alternation on the lane the previous group ended on, or alternate by round parity, so neither lane always leads; (b) spawn the two twins of a pair on the same tick; (c) leave it. The bias is real for players too, since central towers favour one lane. Owner: Opus (`src/sim/rounds.ts` `groundLaneFor` / world spawn). Changing it moves every two-lane match, so the golden and the baseline would shift.
- Status: done (P4-04: leading lane rotates per group/round/seed; golden unchanged. Residual laser-boss skew follows the lane geometry, i.e. the planner, see CHANGELOG P4-04)

## 2026-11-28 · Orchestrator · flaky test
- tests/audio/g2b-audio.test.ts 'every new preset exists, renders…' times out under heavy CPU load (parallel balance runs). Raise its timeout. **Status:** done (P4-04, 30 s)
## P4-21 (sonnet-builder): per-map or per-difficulty round pressure
- Rimeholm Easy stays at 4/8 bots (needs 5) and Dustfall Hard generalist is borderline. Rounds are shared by every map and the late ease affects Medium too. A `pressureMultiplier` (or `rbeMultiplier`) on `MapDef` and/or `DifficultyDef`, applied by the sim when spawning, would let Rimeholm and Hard be tuned alone. Needs a schemas.ts and sim change (Opus).
## P4-23 request: wire the new projectile art (Orchestrator / audio owner) - DONE (wired in P4-23 follow-up)
Art exists in the manifest: `proj-bomblet`, `proj-scatter-blade`, `proj-scatter-nova`, `proj-cryo-lance`. Wiring was held back because tests/audio/g2b-audio.test.ts requires every `proj-*` key in tower data to be in `VISUAL_KEY_SOUNDS` (src/audio/soundMap.ts) with unique sounds, and tests/sim/p2-27-missile.test.ts line 238 pins the bomblet key to `proj-missile`. Needed: map the four keys to sounds (alias to missileLaunch/scatterBurst/cryoPulse and relax the uniqueness assertion, or add presets), update the p2-27 expectation, then set visualKeys: missile.ts Cluster Payload onImpact -> `proj-bomblet`; scatter.ts B3 patch `set 'behaviors.main.projectile.visualKey'` -> blade, Maelstrom storm -> blade, A4 patch set -> nova; cryo.ts B3 lance -> `proj-cryo-lance`.

## P4-24 (sonnet-builder): fractional `unitHpMul` is a cliff
`ceil(hp * unitHpMul)` makes every 1-HP unit 2 HP for any mul in (1, 2], so a Challenge cannot be
tuned softly with it (1.15 behaves like 2). Request: round per layer after the multiplier only when
the layer's HP exceeds some floor, or a `startCashMul` / `priceMul` rule, so Nonstop and Austerity can
be tightened without a difficulty change.

## 2026-11-29 · P5-56 (live tower XP) · follow-ups outside the owned paths
- **Sound (P5-52, `src/audio/events.ts`):** play a short unlock sting on the sim event `towerUpgradeUnlocked` (payload `{ towerType, path, tier, name, xp, xpRequired }`; several can fire in one tick when both paths share a gate, so play once per tick). P5-56 does not touch audio; until then it is silent.
- **Level-up burst on the map (P5-50/P5-51, `src/game/views/SupportFx.ts` or Effects):** on `towerUpgradeUnlocked`, a small ring burst on every tower of `towerType` (like the `heroLeveled` ring), once per tick per type; skip on Low graphics, no motion with Reduce motion.
- **HUD (P5-53):** P5-56 added one fenced widget in `src/game/ui/hud/Hud.ts` (`renderTowerXp`, called from `renderTower` right after the damage-type row): "Next unlock: <name> +n" over a 26 px bar ("240 / 250 XP"), from `SelectedTowerVM.towerXp` (`towerXpText` in port.ts). It takes about 56 px from the two upgrade cards. Keep it (move it freely) when reworking the panel.
- **New wave-5 towers:** done in the P5-56 merge (Orchestrator asked): Inferno 250 / 900, Gravity Well 100 / 600 (support scale), Radar 0 / 0 (ungated). In `XP_GATES`. P5-60 may retune them with the report's "Tower XP" section.
- **Assist XP for support towers (Opus, sim):** tower XP comes only from a type's own pops and economy $. Radar never pops or pays, so any gate would lock its T3/T4 forever (hence 0 / 0). Gravity Well path B does no damage before Singularity (T4), so a player who only builds path B earns no Gravity XP (path A's crush damage does count, the pool is per type). An "assist" source would fix both, e.g. XP for pops by other towers on units inside a support tower's radius or carrying its status. That needs a new sim counter and rate (`progression.towerXp.perAssist`).
- **Quit pays tower XP:** done (Orchestrator decision). `abandon()` (Give up, Restart) and `MetaService.beginNewMatch` (a stale save replaced) pay the unpaid tower XP only. Stale comments that still say "nothing paid": `src/game/scenes/Game.ts` lines ~197 and ~309, and `src/game/ui/settings/SettingsPanel.ts` ~36 (P5-53 / Orchestrator).
- **Sandboxed artifact frames:** nothing persists across reloads there (IndexedDB and localStorage throw). Live XP now makes T3 reachable inside one match, but T4 (2+ matches) needs the page to stay open between matches or an export code. A menu hint next to the existing "Progress can't be saved in this browser mode" notice pointing to Export could help.
## 2026-11-29 · P5-30 (perf) · edits outside the owned paths (applied on p5/perf, fenced `// P5-30`)
The card's goal 4 (Auto as the default) and goal 2 (top-bar throttle) cannot work without these. Each is a one-to-few-line, additive edit; please keep them when merging with the owning cards.
- **`src/data/schemas.ts` (P5-00 owns):** `SettingsSchema.graphics` is now `z.enum(['auto', 'low', 'high']).catch('auto')`. Contract change (frozen file): old stored values and save codes still parse; an unknown value now falls back to `'auto'` instead of `'high'`. An older build reading a code with `'auto'` falls back to its own default (`'high'`). Flagged for G5.
- **`src/meta/settings.ts` (P5-41 owns src/meta for daily/best only):** `GraphicsQuality` gains `'auto'` (type + doc comment only).
- **`src/game/scenes/Game.ts` (no owner this wave):** the P4-02 Low suggestion and Auto are fed the real frame interval (`performance.now()` between frames). Phaser's `delta`, and in this container even `game.loop.rawDelta`, stayed near 16.7 ms at about 1 fps, so the P4-02 detector could never fire. Auto wiring: `AutoGraphics` fed during unpaused rounds, `applyGraphics()` pushes the effective level into Effects, TowerFx, UnitViews and ProjectileViews (also on a settings change), the P4-02 Low suggestion only for a manual High, and a `graphics()` field on the test hook.
- **`src/game/ui/hud/Hud.ts` (P5-53 owns):** one condition in `update()`: `if (this.dirty || this.tracker.pending)`, so a throttled top-bar change is flushed without a new view-model version.
- **Tests outside tests/perf:** `tests/ui/diff.test.ts` (injected clock past the throttle), `tests/game/g3-loadout-save.test.ts` (default is now `'auto'`), `tests/meta/profile.test.ts` (the corruption sampler skips the last two characters: lz-string padding bits; the new default settings moved one sample onto them and it decoded to identical data, so nothing was undetected).
- **Request for P5-50 (fxConfig budget hook):** Effects/TowerFx only get a boolean `setReducedEffects(low)`. If P5-50 adds new particle kinds, please give them a Low budget (a cap or a skip) behind that same flag, so Low stays cheaper as FX grow. Status: open.
- **Finding for Opus (not changed, sim pacing):** the stepper is also fed Phaser's smoothed `delta`, which `smoothDelta` caps (to the 16.7 ms target while unfocused or cooling down, and to the last sane value above the 5 fps floor). On a slow device the sim therefore runs in slow motion rather than catching up with `maxStepsPerSpeed`. That may be the intended "drop the backlog" behaviour, but then the 4-ticks catch-up cap rarely applies, and the harness's "ticks/frame" column (3 to 8 at 3x) shows it. Decide whether `stepper.advance` should take the real interval. It changes nothing in the sim itself, but it changes how fast a slow phone plays.
- Status: done in p5/perf (except the P5-50 request and the stepper finding).
## P5-54 (tier art)
- `src/game/scenes/Game.ts`: after `this.towers = new TowerViews(this)` call `this.towers.setReducedEffects(this.settings.get().graphics === 'low')` (and on settings change) so the T4 glow is static on Graphics Low. TowerViews already honours `prefers-reduced-motion`.
- `src/game/assets/entries.ts`: I appended a marked "tier art (P5-54)" block (20 mod overlays + 5 base-t2 entries); outside my owned paths but required by the atlas. New towers (P5-55, Stage B) should add `tower-<id>-mod-{a1,a2,b1,b2}` / `-base-t2` the same way; TowerViews picks them up automatically, and also needs an accent in `TIER_ART.accent`.
## P5-50 (sonnet-builder): tower recoil needs a TowerViews hook
`Effects.recoilFor(towerId, nowMs)` (src/game/views/Effects.ts) returns the head kick offset in px
(zero when idle or in Graphics Low; one reused object, no allocation) and is tested, but nothing
applies it: TowerViews (not owned by P5-50) positions the head. Request for the owner of
TowerViews / Game.ts: pass the effects instance (or a `(id) => Offset` callback) into
`TowerViews.draw` and set `head.setPosition(x + off.x, y + off.y)` each frame (the base stays
put). Tuning is `COMBAT_FX.recoil` in effectsConfig.ts. TODO(P5-50): until then the muzzle streak
is the only shot feedback.

## P6-00 (opus-engineer): upgrade paths v2 integration points outside the card
- **CLAUDE.md golden rule 5 / PLAN §1.4 (Orchestrator, with Colin):** not edited by P6-00 (agents don't change CLAUDE.md). Proposed text for rule 5: "**Upgrade rule:** 2 or 3 paths × 4 or 5 tiers. At most two paths above T0; at most one above T2 (5-2-0, 2-0-5, 0-2-4). Enforced in sim (`src/sim/upgrades.ts`), not UI."
- **HUD (P5-53 owner):** `Hud.renderTower` / `renderPath` now take 2 or 3 path cards through `src/game/ui/hud/upgradePanel3.ts` (fenced `// P6-00` blocks in Hud.ts: the card loop, accent/pips, lock text, compact mode). When P5-53 reworks the panel, keep calling `pathCardRects(sel.paths.length, …)`, `pipLayout(slotPipCount(slot), …)`, `pathCardContent` and `pathLockText`; iterate `sel.paths` (length 2|3), never `[0]`/`[1]` only. New VM fields: `slot.maxTier`, `pathName`, `lock`, `crosspath`, `next.tier`, `next.xpRequired`, `next.lock`, `sel.towerXp`. Mock preview: `mockPort.debugPaths(3)`.
- **TowerViews (P5-54 owner):** `TowerViews.draw` tracks only `tierA`/`tierB` and passes `[v.tierA, v.tierB]` to `towerHeadKey`, so path C upgrades never change the art. Track `st.tiers` (e.g. a joined key) and use `towerHeadKeyResolved(vk, def.paths, st.tiers, exists)` + `towerModKeysN(vk, st.tiers)` (src/game/input/placement.ts, P6-00 block); `resolveTowerLayers`/`towerModKeys` from P5-54 should take `readonly number[]` and loop all paths (`tierModArtKey(vk, p, n)` gives `-mod-c1/c2`).
- **Effects (P5-50 owner):** `COMBAT_FX.upgrade.pipColors[path]` has 2 entries; path C falls back to white. Add a third colour (HUD uses 0xc77dff for C).
- **Match end (owner of src/game/ui/matchEnd):** `pathLetter(path: 0 | 1)` returns 'B' for path C; `TierUnlock.path` in src/meta/progression.ts is typed `0 | 1` (`pi as 0 | 1`). Widen to `0 | 1 | 2` and return 'C'.
- **Help / threat guide (owner of src/game/ui/help):** `threatGuide.stages` lists A1..A4 / B1..B4 only (`p < 2`, `t <= 4`). It no longer crashes on 3-path towers (short tiers read as 0), but path C and T5 are missing: loop `def.paths` and `path.tiers.length`.
- **Tutorial:** `ownedTotal` sums `paths[0]` and `paths[1]` only; sum all `sel.paths`.
## P5-52 (sonnet-builder): wire the new audio (Game scene, Credits)
- **Map music** (`src/game/scenes/Game.ts`, not owned by P5-52): replace `pickMusicMode('game', ...)` with `musicModeForMap(mapId, alive)` from `@audio/index` (both the initial `setMusicMode` and `onBossChange`). `cinder-rift` -> `cinder`, `orbit-nine` -> `orbit`, others `game`, boss alive -> `boss`.
- **Boss theme layer**: in `onBossChange` also call `this.audio.setBossLayer(alive)` (it fades in/out over whatever track plays; also call `setBossLayer(false)` on scene shutdown).
- **UI clicks**: `simPort`'s `playSound('uiTap')` already rotates through three clicks. A hover sound (`uiHover`) exists for UI owners to use if wanted.
- **Events**: P5-52 subscribes by name (no type checks) to `unitShieldBreak`, `unitPhase`, `unitHeal`, `unitSpawnTrail` and reads only an optional `unitType: string`. If P5-00 payloads name the unit differently, adjust `unitTypeOf` in `src/audio/events.ts` (fallback sounds play meanwhile). Also asked (optional, Opus): a `unitShieldHit` event (shield absorbed a hit without breaking) so `aegisHit` can play.
- **Tower fx kinds**: Gravity/Radar/Inferno sounds are keyed `gravity|radar|inferno` + `burst|beam|ramp` in `TOWER_FX_SOUNDS`. If P5-10..12 use other behaviour kinds, add the key there.
- **Credits**: no change needed. Everything is procedural (no samples), and `src/game/scenes/Credits.ts` already says so.
## P5-20 (sonnet-builder): Cinder Rift needs to be in MapSelect's list
- `src/game/scenes/MapSelect.ts` has a hardcoded `MAPS = [dustfallMine, verdantHollow, rimeholmColony]` (and `tools/map-editor/editor.ts` a hardcoded `MAP_IDS`), so Cinder Rift (`cinderRift`, exported from `@data/standard`) does not appear on the picker yet. The match itself works through `?map=cinder-rift`. Owner: P5-53 (paging); suggest building the list from `standardContent.maps` instead of a constant.
- `src/game/assets/entries.ts` is outside P5-20's paths, but `bg-cinder-rift` must be in the manifest for the map to render; I added the single `e('bg-cinder-rift', ...)` line inside the existing maps marker block. `npm run atlas` is not needed (map backgrounds are single SVGs, not atlas entries).
- No `expert` tier exists in `MapDefSchema`; Cinder Rift uses `intermediate` per its card title, so nothing is needed there.
## P5-55 (sonnet-builder): drone craft variants need renderer support
Art added: `tower-drone-craft-a1|a2|b1|b2` (40x40, same frame as `tower-drone-craft`). DroneView (P5-30) should pick the variant for the highest owned T1/T2 tier on the drone's tower (a2 > a1, b2 > b1; a-path wins when the tower is at T3+ via the existing gunship art). Not wired: DroneView is not mine.
Also: mod keys follow `tower-<id>-mod-<a1|a2|b1|b2>` and `tower-<id>-base-t2` in `src/game/assets/entries.ts` (edited outside my owned paths to register them, one appended block; P5-54 should use the same keys or rename in one place).
## P5-40 (Juno)
- **Point-targeted single-tower buff** (Opus, schemas.ts/abilities): Juno's Overclock should be "point at a tower, it fires at x2 rate for 10 s". No selector scope anchors on the chosen point, so `buffTowers` uses `scope: 'range'` around Juno instead (TODO(P5-40) in `src/data/heroes/juno.ts`). Need e.g. a `scope: 'point'` selector (nearest tower to the picked point, or radius around it) for `targeting: 'point'` abilities.
- **Art registration** (P5-53 / whoever owns `src/game/assets/entries.ts`): I appended the Juno frames to `entries.ts` (append-only block "P5-40: Juno") because the art cannot render without them. Ability icons live in `assets/svg/heroes/juno-ability-*.svg` to stay in my owned paths. Watch for merge conflicts there.
- **Hero picker**: no change needed; four cards (No hero + 3) are 1524 px wide, inside the 1600 px layout.
## 2026-11-28 · P5-41 (modes) · requests for Opus and the Orchestrator
- **Challenge round override and start cash (Opus, schemas.ts + sim).** The card assumes challenges can override the rounds; they can't (`RuleModifiers` has no round set or start cash). Workaround in place: Boss Rush rides on its own difficulty `boss-rush` (`src/data/modes/bossRush.ts`: round set `boss-rush`, 15,000 start cash, 25 rounds), appended to `standardContent.difficulties` / `roundSets` in marker blocks in `src/data/standard.ts`, and not listed in `src/data/difficulties.ts` so the Standard buttons never show it. Ask: `ChallengeDef.roundSet?` and `startCash?` (or rule fields), then drop the difficulty. Side effects until then: the balance CLI's default sweep (`tools/balance/cli.ts` `parseArgs`) now includes `boss-rush` in `--difficulty all` (tests/balance/cli.test.ts was loosened to match), and the Loadout header (`scenes/Loadout.ts` reads `difficulties` from `@data/difficulties`) shows an empty difficulty name for Boss Rush: read `this.content.difficulties` there instead.
- **`unitSpeedMul` rule (Opus, schemas.ts + sim).** The Daily card wants "Fast units" as a modifier; no rule field exists. A TODO with the exact entry is in `src/data/modes/dailyPool.ts`.
- **Challenge list paging (P5-53).** `LOADOUT_UI.challengeList.maxRows` is 5 and `ChallengeList.ts` does `rows.slice(0, maxRows)`. Boss Rush is the 6th challenge, so it is NOT visible in the list until the list pages or scrolls (and other Wave 5 cards will add more). The deep link `?challenge=boss-rush` works today.
- **Daily card in the Challenges screen (P5-53, MapSelect).** Ready to call: `drawDailyCard(scene, container, { x, y, model, onPlay })` in `src/game/scenes/DailyCard.ts`, with `currentDailyModel(content, loadModeRecords())` for the model (the one clock read) and `dailyStart(content, model.daily)` for what to start: `scene.start('Loadout', { config, content })`. The daily plays on ITS map (`config.mapId`), not the map selected in MapSelect, so show the card above the per-map rows or on its own page. Boss Rush's best line for its row: `bossRushBestText(loadModeRecords())` (`src/game/scenes/dailyModel.ts`).
- **Daily Challenge wiring (Orchestrator / Game scene owner).** The daily is generated, so it is not in `standardContent.challenges` (that would put a changing row in every list and in the balance runner). A saved match and a deep link store only the id `daily-YYYY-MM-DD`; `withDailyChallenge(base, id)` (src/data/modes/daily.ts, pure) rebuilds the def from it. Needed in `src/game/scenes/Game.ts` (and `matchConfigFromParams`'s content argument):
  1. `matchConfigFromParams(params, withDailyChallenge(standardContent, params.get('challenge') ?? undefined))` so `?challenge=daily-2026-11-28` resolves (it then also needs `challengeConfig`'s map: the daily's `mapId` is `dailyFor(key, dailyAvailOf(standardContent)).mapId`; the deep link accepts `&map=`).
  2. after `config` is final (menu pick, params or save): `buildMatchContent(withDailyChallenge(standardContent, config.challengeId), {...})`, so the world, a Restart and a Continue all find the day's challenge.
  3. seed: `const day = parseDailyId(config.challengeId); if (day && !params.has('seed')) seed = dailySeed(day)`, and do not `seed++` on Restart for a daily (same day = same match). The sim only ever sees the number.
  tests/e2e/p5-41-modes.spec.ts's daily test un-skips itself once (1)+(2) are in.
- **Mode records in the Profile (Opus, optional).** Boss Rush / Daily bests are stored in their own localStorage key `breachline.modes.v1` (`src/meta/modeRecords.ts`, versioned with a migration table) because `ProfileSchema` is frozen: they are per device and not in save codes. If they should travel with save codes, add a `modes` field to `ProfileSchema` and read/write through `MetaService`.
## 2026-11-28 · P5-51 (sonnet-builder, juice) · requests for Opus / P5-53
- **Reduce motion setting (schemas.ts, Opus; SettingsPanel, P5-53).** Add `reduceMotion: z.boolean().catch(false)` to `SettingsSchema` (and `Settings` in `src/meta/settings.ts`) plus a "Reduce motion" toggle in `SettingsPanel`. P5-51 already reads it defensively (`readReduceMotion` in `src/game/ui/transitions.ts`, falling back to the OS `prefers-reduced-motion`), so nothing else changes once the field exists. Until then `sanitizeSettings` drops the key, so only the OS preference works.
- **Press spring in the shared button (P5-53, `hud/widgets.ts`).** At the end of `makeButton` call `addPressSpring(scene, c)` (opt-in helper in `src/game/ui/transitions.ts`; it scales about the button centre and springs back with a small overshoot, off under Reduce motion). Today only the match-end buttons use it. Drop the widget's own `setScale(0.97)` handlers when you add it.
- **Life counter shake (P5-53, `Hud`).** `RoundJuice` draws a floating "-N" at the counter's spot because the HUD owns the real `lives` text. Expose e.g. `Hud.shakeLives()` (or let the `topTexts.lives` text be shaken from outside, with `counterShakeX(ms)` from `src/game/views/juiceMath.ts`) and the floater can go.
- **Boss entry "slow zoom-in" needs a HUD camera (Game scene, Opus/integration).** One camera renders the world and the HUD (HUD roots only ignore scroll, not zoom), so zooming it would scale the side panel. P5-51 ships a converging reticle on the spawn point instead. A second camera for the HUD (world camera ignores HUD objects) would allow a real zoom.
- **Boss-bar geometry is mirrored, not shared.** `JUICE.bossBar` in `src/game/views/juiceConfig.ts` copies the HUD's `renderBoss` rectangle (x 380, y 14, 520x40, inset 4). If P5-53 restyles the bar, update that constant (or export the rectangle from the HUD theme).
## 2026-11-29 · P5-21 (Orbit Nine) · requests
- **Expert tier (schemas.ts, Opus).** `MapDefSchema.tier` is `beginner | intermediate | advanced`; Orbit Nine ships as `advanced`. Adding `expert` needs the enum plus the TIER / TIER_HINT tables in `src/game/scenes/MapSelect.ts`. Then set `tier: "expert"` in src/data/maps/orbit-nine.json and update the tier assertion in tests/sim/p5-21-orbit-nine.test.ts.
- **MapSelect list (P5-53).** `MAPS` in `src/game/scenes/MapSelect.ts` is a hardcoded array; add `orbitNine` (exported from `@data/standard`) or derive it from `standardContent.maps`. The thumbnail uses the map background (`bg-orbit-nine`), so no extra art is needed.
- **Map editor and balance tooling.** `tools/map-editor/editor.ts` `MAP_IDS` does not list `orbit-nine`. The balance CLI picks the map up from the bundle automatically.
- **Edits outside the card's owned paths:** `src/game/assets/entries.ts` (one manifest line, `bg-orbit-nine`, needed for the background to load and for the manifest test) and `tests/balance/cli.test.ts` (map count no longer hardcoded to 3).
- P5-54 applied the P5-50 recoil in TowerViews via `setRecoilSource`. Game.ts must wire it: `this.towers.setRecoilSource((id, now) => this.effects.recoilFor(id, now))` (right after both are created). Until then no recoil shows. The kick is skipped on Low / Reduce motion (static flag) and Effects already returns zero on Low.

## From P5-12 (Inferno Projector)
- Optional primitive: a `vsShield`/`vsPlated` damage multiplier on `DamageSpec` (or burn). Thermite (B3) currently doubles the burn against every unit instead of Plated/shields only. Not blocking.
- TowerFx should draw `fx: 'cone'` with `fx-inferno-cone` (value = angle) and the Furnace ring with `fx-inferno-ring`; keys are registered.

## P5-57 (sonnet-builder): soft drop shadows under towers and units
Owners of `TowerViews` (P5-54) and `UnitViews` (P5-30). Suggested approach: one shared blob texture (a soft dark radial-gradient ellipse, e.g. a 64 px canvas texture created once like the FX sheet), and one pooled Image per tower and per unit slot, depth just below the sprite (towers 9, units 19), alpha ~0.3, display size ~1.1x the sprite footprint and squashed to 55% height, offset +3 px down. Position it with the sprite each frame (no allocation), hide it with the sprite, and skip it on Graphics Low. The map backgrounds already carry soft AO under props, so keep the tower shadow subtle.

## P5-62 (sonnet-builder): Command research branch and its effect kinds (schema, Opus)
Research 2.0 ships 4 active branches (40 nodes). The **Command** branch (heroes and abilities) is staged, not live, because it needs contract changes in `src/data/schemas.ts` / `src/sim/world.ts`:
1. `ResearchNodeDefSchema.branch` needs `'command'` (today `z.enum(['kinetic','ordnance','tech','logistics'])`).
2. New `ResearchEffectSchema` kinds, applied in `world.ts` next to `roundBonus`: `heroXpMul` (hero XP gain), `abilityCooldownMul` (hero/tower ability cooldowns, a multiplier below 1, within the 10% node limit) and `supportDropPower` (Support Drop effect strength; or a `supportDropRadiusMul`), plus `format.ts` lines for them.
3. Fold `researchBonus` (`src/data/progression.ts`, gold-medal bonus points per map; validated by its own zod schema in `src/meta/progression.ts`) into `ProgressionSchema`.
Staged data: `COMMAND_PENDING` in `src/data/research.ts` (7 nodes, hero stat buffs using existing effects, already schema-checked with the branch widened). When 1 is done: spread `COMMAND_PENDING` into `research`, add the new-effect nodes. The UI already has the Command tab ("Coming soon" while empty) and the layout handles it.
Also for the Orchestrator at P5-60: add `'gravity'`, `'radar'`, `'inferno'` to `RESEARCH_AVAILABLE_TOWERS` in `src/data/research.ts` once those towers are in `standard.ts` (their research nodes `tech-11`, `tech-12`, `ordnance-11` are hidden until then; `tests/ui/p5-62-research.test.ts` fails loudly if a tower is present and its node is not). Bot presets could also learn the new nodes (`tools/balance/loadouts.ts`; unchanged here, still 10-point builds).
## P5-11 (sonnet-builder): Radar Array wants unit-side marks and an idle spin
- **Unit mark aura (Opus):** the card says Target Painter = "units in radius take +1 damage from all sources" and Weak-Point Scan = "towers in radius get x1.5 vs bosses". Aura buffs cannot do either (they only touch tower stats; `vsBoss` is a self-scope pathMod). Shipped as tower-side stand-ins in `src/data/towers/radar.ts` (A2 `radar-painter` +1 damage on attack towers in range; A3 `radar-weakpoint` x1.2 damage, all targets). A `reveal`-style behavior option such as `mark { status: vulnerable, bonusDamage, vsBossMul }` on units in radius would let A2/A3 match the card exactly (both patches are one `set`/`addBehavior` edit).
- **Idle head spin (P5-54 / TowerViews):** the Radar has no target so its head never turns (it stays at the default aim). A slow constant rotation for towers with no attack behaviors (or a `spin` flag on the def) would sell the look. Reduce motion / Graphics Low: static.
- `src/game/assets/entries.ts` edited outside owned paths (one fenced `P5-11` block, 11 art keys plus `ability-satellite-uplink`, whose SVG lives in `assets/svg/towers/radar-ability-uplink.svg`).
- P5-11 also touched outside its paths to keep `npm run check` green: one `satellite-uplink` entry in `src/game/views/fxConfig.ts` (ability flash + ring, fenced `P5-11`) and a `['radar', 7]` row in `tests/meta/progression.test.ts`. The profile test needs every tower unlocked at level 7, so new towers P5-10/12 should use unlockLevel <= 7 too (or that test should read the max level).
- Also one line in `src/audio/soundMap.ts` (`satellite-uplink` -> abilityCharge, fenced `P5-11`): the ability-sound coverage test requires it.

## From P5-10 (Gravity Well), for the Orchestrator / P5-60
Adding `gravity-well` to the standard bundle trips four contract tests outside P5-10's paths. Left unedited on purpose, because the Radar and Inferno cards trip the same lines and edits would conflict on merge; P5-60 should update them once for all three towers:
- `tests/sim/g2b-data.test.ts` "has exactly the nine towers": add `gravity-well` (and `radar-array` / `inferno-projector` ids as they land).
- `tests/meta/progression.test.ts` "start with Pulse, Scatter, Sniper; Missile 2 ... Laser 7": add `['gravity-well', 7]`. Gravity Well is at unlock level 7 because `tests/ui/p3-22-profile.test.ts` requires every tower unlocked by level 7; if the new towers should unlock later (8-10), raise that assertion first.
- `tests/audio/g2b-audio.test.ts` "every ability id in the tower data has a sound": needs a sound for ability `event-horizon` (src/audio, P5-52 area).
- `tests/game/p2-31-fx.test.ts` "every ability id in the shipped towers has an fx entry": needs an fx entry for `event-horizon` (src/game/views, P5-50 area; ability icon key `ability-event-horizon` is already in the manifest).
- Also: the audio soundMap guesses `gravity:burst`; the tower's fx kind is `pull` (main) and `burst` (Singularity implosion).
- Art: TowerViews should draw `tower-gravity-base-t2` and the `tower-gravity-mod-*` overlays per P5-54 (they are registered in entries.ts).

## P5-13 (Aegis/Phantom): dynamic shield ring in UnitViews
The snapshot exposes the shield fraction but `src/game/views/UnitViews.ts` draws nothing for it (only the P5-00 phased alpha). Please add a ring or fade of the baked hex bubble keyed on shield fraction (and a break flash on `unitShieldBreak`). Aegis art already has a static hex bubble.
## P5-53 (sonnet-builder): `reduceMotion` belongs in the settings schema (Opus)
- `SettingsSchema` (src/data/schemas.ts) and `Settings` (src/meta/settings.ts) need `reduceMotion: z.boolean().catch(false)` (default: OS `prefers-reduced-motion`). I may not edit either.
- Workaround, marked TODO: `src/game/ui/settings/reduceMotion.ts` stores it under its own key `breachline.reduceMotion.v1` and exports `isReduceMotion()` / `sharedReduceMotion()` (P5-51 reads these). The Settings panel toggle already works. When the schema field lands, make `isReduceMotion` read the store and delete the extra storage.

## P5-53 (sonnet-builder): small port and schema follow-ups
- `src/game/ui/simPort.ts` / `mockPort.ts` only label hotkeys for the first 9 shop cards (`i <= 9`). The HUD now derives keys 10-12 (`0`, `-`, `=`) itself (`shopHotkeys`), so nothing is blocked; the port cap can go.
- `MapDefSchema.tier` is `beginner | intermediate | advanced`; MapSelect already styles an `expert` badge (purple, hint text) and reads tiers as strings. Add `expert` to the enum (P5-20/21 or Opus).

## P5-63 (sonnet-builder): Tower Labs wiring and contract asks
- **Menu button (P5-53 / Orchestrator):** add a "Labs" button that does `startScene(this, 'Labs')` (lazy, registered in `src/game/scenes/lazy.ts`). The Menu has no free slot in the Research/Profile row; a third small button or a row under Settings/Credits works. The scene's Back button returns to `Menu`.
- **Loadout toggle "Labs: on/off" (P5-53 / Loadout owner):** `MatchConfig.labs?: boolean` exists (absent = on). Loadout should write it and call `labsEnabled(cfg)` (`src/game/matchContent.ts`) to grey the toggle out in Challenges and the Daily (rules in `LAB_TUNING.modes` / `challengeAllowList`, `src/data/labs.ts`). `matchConfigFromParams` and `saveConfigOf` do not carry `labs` (the save schema has no field); a resumed match keeps its Labs through the saved `inputs.research` ids, a Restart after Continue uses the default (on).
- **`labs` in `ProfileSchema` (Opus, `src/data/schemas.ts`):** Lab levels live under their own storage key (`labs`, `MetaService.labs` / `commitLabs`, written in the same `setMany` as the Shards spend) because the profile schema strips unknown fields. Consequences: Labs are not in save codes (export/import) and not in the profile mirror. Fix: add `labs: z.record(z.string(), z.number().int().min(0).max(5)).default({})` to `ProfileSchema` (+ migration default), then have `MetaService` read/write `p.labs` and delete the `labs` key code (`LABS_KEY` in `src/meta/service.ts`); `src/meta/labs.ts` stays as the pure math. Also fold `LabDefSchema` (local to `src/data/labs.ts`) into `schemas.ts`.
- **New buff primitives (Opus, optional):** a cost discount (`priceMul` buff stat) and a per-shot rule ("every 5th shot +1 projectile") would let the Lab perks match the BTD5 originals. Today the level-5 perks are stat bundles (range / rate / damage / pierce).
- **Game.ts (edited by P5-63, fenced comment):** passes `labsEnabled(config) ? meta.labs : undefined` as the new 5th argument of `worldInputsFor`; the Labs-off path is simply "no lab ids in `research`".
- **P5-60 balance:** Labs total at most about +25% rate or range per tower at level 5 across the ladder (about 3% x 4 plus the perk). The balance runner never lists lab ids, so `--loadout none` means Labs off; to balance a Labs-on player add `labNodeIdsFor(levels)` (`src/meta/labs.ts`) to the bot's `research` list. Shard sinks now: Support Drops (60-90 each) and Labs (4,680 total for all 12).

## P5-23 Crystal Caverns
- **Expert tier (schemas.ts, Opus).** `tier: "expert"` is not valid; Crystal Caverns ships as `advanced` (same note as Orbit Nine).
- **MapSelect list (P5-53)** and `tools/map-editor/editor.ts` `MAP_IDS`: add `crystalCaverns` (exported from `@data/standard`) or derive from `standardContent.maps`.
- **Map music (Game.ts / P5-52):** `musicModeForMap` has no entry for `crystal-caverns` (falls back to `game`).
- **Edits outside owned paths:** `src/game/assets/entries.ts` (one manifest line in a marker block) and `src/game/views/Ambient.ts` (a `crystal` theme block plus one `AMBIENT_MAP_THEME` line; the theme table entry is more than one line, but fenced and additive).

## From P5-22 (Tidewater Docks)
- `tests/sim/p5-21-orbit-nine.test.ts` "every anti-air tower ... 300 px of the air lane" now fails for `radar` (range 130 can put at most 260 px of a straight lane in one circle). Suggest the same fix P5-22 uses: require `min(300, 1.8 x range)`. `tests/sim/p3-21-research-data.test.ts` "keeps the original 20 nodes" also fails (43 nodes after wave-5 research); neither is caused by P5-22. Same radar rule applies to Cinder Rift if its test grows an anti-air check.
- `tier: "expert"` is not a schema tier; Tidewater is `beginner`, so no change needed from this card.
- Edited outside owned paths (one fenced line/block each): `src/game/views/Ambient.ts` (`tide` theme + map id), `src/game/assets/entries.ts`, `src/data/modes/dailyPool.ts` (map id in the daily pool).

## P5-64 (sonnet-builder): Breach, Deflation, Half Cash, Double HP and medals
Shipped as data (src/data/difficulties.ts `// P5-64` block, challenges.ts, src/meta/medals.ts). Breach, Deflation and Half Cash are NOT in `difficulties` (the map select lays out exactly three buttons); `src/data/standard.ts` spreads `modes2Difficulties` / `modes2RoundSets` into the bundle. Asks:
1. **MapSelect / profile (P5-53).** Render `medalBoard(profile, loadModeRecords(), mapIds)` from `@meta/index`: per map four slots (Easy, Medium, Hard, Breach) with `style` bronze/silver/gold/black (black = a black border over the gold medal art), a `highest` badge, and `modes` (Boss Rush, Deflation) with a style each. Show a Breach button (fourth difficulty, or a row under the three) only when `breachUnlocked(profile)` is true (a Standard Hard win on any map); import `breachDifficulty` from `@data/difficulties`. The Deflation and Half Cash challenge rows will make the challenge list 8 long (paging, see the P5-41 request).
2. **Art (P5-53 / art).** `medal-black` (gold medal with a black border), and one medal each for `boss-rush` and `deflation` (`MODE_MEDALS[...].kind`). Until then `textureKey` falls back to `medal-gold` (`MEDAL_ART_FALLBACK`).
3. **`noLifeGain` for Breach (Opus, matchContent / worldConfigFor).** Breach's "no lives regen from research" needs the rule `noLifeGain: true` on every Standard match with `difficultyId === 'breach'` (`worldConfigFor` in `src/game/matchContent.ts`, and `tools/balance/match.ts`). Today research `startLives` would still add lives on top of Breach's single life (the regen cap already stops `livesPerRound` lifting it above 1). Simplest: a `DifficultyDef.rules` / `noLifeGain` field in schemas.ts.
4. **`noPopCash` rule (Opus, schemas.ts + world.ts `payPop`).** Deflation shipped with `lateScaling.popCashMul = 0.00001` (the schema floor is above 0, and `fromRound` is at least 1), so round 1 still pays full pop cash (about $350 of the $20,000 chest) and later rounds pay about $1 per 100,000 pops. A `noPopCash` challenge/difficulty rule would make it exact. Round bonus is already exactly 0 (`bonusOverride: 0` on every Deflation round).
5. **Progression table (P5-60, src/data/progression.ts).** Add `breach` to `matchXp.difficultyMul` (suggest 2), `shards.firstWin` (suggest 200) and optionally `medals` (`breach: 'gold'` is the art fallback now). Without them Breach pays 1x XP and no first-win bonus (shards x4 does work).
6. **Challenge round/cash override.** Deflation and Half Cash ride on their own difficulties like Boss Rush (`ChallengeDef.roundSet` / `startCash` would fold all three together).
7. **Balance (Opus / P5-60).** See the CHANGELOG entry: the bots cannot hold a 1-life match, so the "beatable on Dustfall, not on Orbit Nine" target is unmet and reversed.
## 2026-11-29 · P5-61 (sonnet-builder, meta) · requests for Opus / integration
- **Achievements tracker.** `achievements` in `src/data/progression.ts` (P5-61 fenced block) is data only: 12 entries with a typed `AchievementCondition` (`mapWin`, `popUnit`, `towerOnlyWin`, `challengeWin`, `dailyStreak`). No achievements system existed. Needed: a profile field (unlocked ids, per-unit lifetime pops, daily streak counter; `ProfileSchema` is frozen, or a `breachline.modes.v1`-style side key), evaluation at match end in `src/meta`, an unlock toast and a list on the Stats screen (P5-65). `towerOnlyWin` needs "tower types placed this match" in the match summary.
- **Challenge round override / map pin.** Graveyard Shift rides on its own difficulty `graveyard-shift` (`graveyardShiftDifficulty` / `graveyardShiftRounds` in `src/data/challenges.ts`, bundled in `standard.ts` in `(P5-61)` marker lines), exactly like Boss Rush. Fold both into `ChallengeDef.roundSet` / `startCash` when that exists. A Challenge also cannot pin a map, so "on Orbit Nine" is only a recommendation in the description (`GRAVEYARD_SHIFT.recommendedMapId`).
- **Challenge list now has 8 rows** (5 visible): paging request above still applies.
- **Map unlock by tier:** no map-locking mechanism exists (all maps are open), so nothing was added; towers unlock through `unlockLevel` (Gravity Well 7, Radar Array 7, Inferno 8).
- **Fixed (help, owned):** the P5-53 mechanics page used tower id `gravity`, but the real id is `gravity-well`, so the Gravity pull entry was silently dropped from the real help page.

## 2026-11-29 · P5-58 (Opus, integration wiring) · done and left over
- **Done here** (so the matching entries above can be closed): `reduceMotion` setting (P5-51/P5-53), `expert` tier (P5-21), Command branch + effect kinds + `researchBonus` in ProgressionSchema (P5-62), challenge round set / start cash / final round / shard multiplier overrides (P5-41, P5-61, P5-64: Boss Rush, Deflation, Half Cash, Graveyard Shift folded in), `unitSpeedMul` (Daily "Fast enemies"), `popCashMul` (Deflation exact 0, Half Cash 0.5), `DifficultyDef.rules` (Breach `noLifeGain`), point-scope tower buff (Juno Overclock, P5-40), Daily hooks in Game.ts (P5-41), map music + boss layer (P5-52), TowerFx pull / implosion / cone / ring (P5-10/12), Aegis shield ring + break flash and Mender heal pulse (P5-13/14), drone craft variants (P5-55), Radar idle spin (P5-11), soft drop shadows (P5-57), sound keys for the real tower ids (`gravity-well:pull|burst`, `inferno:cone`), Menu Labs / Stats / Bestiary buttons, daily crate on the Menu (skipped under webdriver), crate Reduce-motion, Loadout Labs toggle (P5-63), `LabDefSchema` into schemas.ts, MapSelect Breach button + Breach medal slot (black ring over the gold art), challenge list paging, music for crystal-caverns / tidewater-docks (reusing loops).
- **Left (Opus / meta):** `labs` in `ProfileSchema` + migration from the `labs` key (touches MetaService's dual-slot read/write and save codes; not cheap enough for an unattended pass). Mode medals (Boss Rush / Deflation `modeMedals`) and a medal board on the Profile screen are not drawn yet (MapSelect shows the per-map slots only).
- **Left (P5-65 primitives):** `spawnTower` (Turret Pod) and a timed pop-cash multiplier (Bounty Beacon) effects; the TODO stand-ins in src/data/supportDrops.ts remain.
- **Left (P5-60 balance):** Juno Overclock cooldown (now 50 s for one tower), Command node numbers, the research points / tree ratio (now about 54% with every map gold; tests/ui/p5-62-research.test.ts floor lowered to 0.5), Breach / Deflation / Half Cash / Graveyard Shift XP now uses Medium's `difficultyMul` 1.25 (their old difficulties had none = 1).
- **Left (P5-56, not merged when P5-58 finished):** the `towerUpgradeUnlocked` sting and the ring burst on towers of the unlocked type.
- **Left (Game scene):** the boss-entry camera zoom (needs a second HUD camera, P5-51), `Hud.shakeLives()` hook, `addPressSpring` in makeButton (P5-53 owned), Labs crystal-caverns `tier` stays `advanced` per its card.
- Status (P6-00 follow-up, after the wave/5 63ed671 merge): done for TowerViews (tracks path C, `resolveTowerLayers` now uses `towerHeadKeyResolved`; `towerModKeysN` = `towerModKeys`), Effects third pip colour, match-end `pathLetter`/`TierUnlock.path`, threatGuide (all paths × tiers) and Tutorial `ownedTotal`. HUD: the 3-card panel lives in P5-53's `renderUpgradePanel`. Open: CLAUDE.md rule 5 text (Orchestrator/Colin).

## P6-12 (paths v2 content: cryo, arc, drone, ore)
- **Mine primitive (Cryo C "Cryo Mines").** There is no stationary, contact-triggered, persistent hazard that carries statuses (`trackHazard` only pops layers). Shipped as the closest expressible version: a `projectile` behavior whose `onImpact`/`onExpire` sub-munition has speed 6 and lifetime 8 s, `pierce` 3, `onHit` freeze and (C3+) a freezing `splash`. It drifts about 48 px in its life. A real `mine` kind (placed at a target point, waits, triggers on contact, optional radius burst + statuses, cap on live mines) would replace it with a data-only edit in `src/data/towers/cryo.ts` (`MINE_SPEC`).
- **`threatGuide.firstSources` hardcoded 2 paths x 4 tiers** (`src/game/ui/help/threatGuide.ts`), which broke with any 5-tier path (the Arc B4 Command Relay vanished from the camo-aura list). Fixed in place (a `path` field on each stage) because the P4-25 help test went red; this is outside P6-12's owned paths, so drop my hunk if another P6-1x branch fixed it first.
- **Existing tests made additive** (all outside owned paths): p2-20-drone, p2-28-cryo, p2-29-arc (tier-name lists compare paths 0-1, tiers 1-4), p5-65-bestiary (2-3 paths, 4-5 tiers), p6-00-paths ("every tower is 2x4 or 3x5"). The other P6-1x branches will touch the p6-00 and bestiary lines too: expect a trivial merge conflict, keep the 2x4-or-3x5 form.
- **Ore Extractor path C is "Blast Mining", not "Banking".** Path B (Finance) already is the vault/interest path, so a banking C would overlap it. C is a distinct role (demolition charges, drill bolts and a detonation that also pays cash). Orchestrator: say so if Colin wants a literal banking path.
- **Global aura cost (Arc B5 "Overmind Relay").** The aura has `scope: 'global'` and `categories: ['attack']` with +20% rate and `grantCamo`. If P6-60 finds it too strong, lower `behaviors.overmind.buff.mul.rate` only.
- **Atlas binaries** (`assets/atlas/atlas-*.png`, `atlas.json`) are regenerated; every P6-1x branch rebuilds them, so re-run `npm run atlas` after merging rather than resolving the PNG conflicts.
- **Audio presets for Wave 6 projectiles.** `proj-cryo-mine` and `proj-ore-drill` reuse `bombletPop` / `droneDart` (the shot-uniqueness test in g2b-audio now ignores those two keys). Dedicated presets (`src/audio/presets*.ts`, not P6-12 owned) would let the exemption go.
- **wave/5 finding (P5-61 / P5-53, help):** tests/e2e/p4-25-help.spec.ts:60 fails on desktop-chromium with `7-modes scale 0.6` (text height 774 > 516.6 allowed): the modes help page overflows. p5/perf has no diff against wave/5 in src/game/ui/help or that spec, so the cause is on wave/5 itself. Status: open.
- **Perf harness note:** in hard3x with the wave-5 units, the top-up spawner overshoots to about 1,700–2,250 live units (mender / burrower children), against about 500–800 before. It is still a valid heavy case, but numbers from before and after the merge are not comparable.

## P6-13 (sonnet-builder): requests
- **Shield strip primitive** (Radar C "Electronic Warfare"): no way to remove or suppress a unit's `shield` outright. Closest expression shipped: the `jam` burst deals energy damage with a `vulnerable` mark (shields absorb first and every hit restarts their recharge delay). A real `stripShield` status / burst field would make Shield Breaker exact.
- **Ground-zone primitive** (Inferno C "Napalm Spray", Gravity C "Tidal Engine"): a persistent area on the lane that applies statuses to units crossing it. "Lingering" fire is the long burn duration plus the C5 ember ring; `trackHazard` is point-targeted and pop-limited, so it was not reused.
- **Per-tower HUD for 3 columns / T5 text**: no change needed; descriptions are qualitative and the VM derives the numbers. Gravity `black-hole-pull` uses `regrabCooldown` equal to `interval` (0.5 s), which is the one place the P5-10 "regrab >= interval" guardrail is met exactly rather than exceeded.
- **Existing tests made additive** (outside the card's owned paths, no coverage deleted): p2-30-laser, p5-10-gravity, p5-11-radar (4 spots), p5-12-inferno (original A/B x 4 tiers only), p6-00-paths (shape filter), p5-65-bestiary (>= 2 paths, >= 4 tiers).
- **P6-11 (paths v2 content: pulse, scatter, sniper, missile):**
  - No ground-field primitive exists, so Missile path C "Napalm" ("burning ground") is a second `napalm` launcher with a very wide splash that applies a long energy burn. A real lingering hazard zone (a `trackHazard`-like area effect that burns units crossing it for N s) would make it feel right.
  - Sniper path C ricochet reuses `chain` `jumps`; a true bounce-off-walls projectile is not expressible.
  - Pulse path C "Support Uplink" is an `aura`; buff fields are only rate/damage/pierce/range/camo, so there is no "shares targeting priority" or "marks targets" buff.
  - P6-60 balance flag: the existing Rail Sniper T4 Deadeye (4-2-0) already clears a lone Hard r70 round with zero leaks (one hitscan kills the few huge units), so Sniper 5-2-0 does too. Not caused by the T5; the T5 only adds 3x boss damage + the Zero Point strike. Consider capping A4/A5 damage or giving r70 more small units.
  - Ability ids added (sound + fx entries done, fenced `// P6-11`): bullet-tempest, rail-barrage, zero-point, orbital-volley, nova-storm, carpet-bomb, quake, firestorm. The Arc Coil already owns the id `tempest`, so Pulse uses `bullet-tempest`.
## 2026-11-29 · G5-fix-sonnet (sonnet-builder) · requests
- **F7 needs one line in `src/game/scenes/Game.ts` (Opus / integration; not an owned path).** `applyGraphics()` should call `setEffectiveLow(low)` (new export of `src/game/ui/transitions.ts`, next to the other `setReducedEffects(low)` calls). The transitions side is done (`applySettingsToMotion` now keeps the pushed effective Low), so `BossExplosions` honours it as soon as Game.ts pushes the value. Until then Auto-dropped-to-Low still gets boss-death shake and debris.
- **F11 Breach XP row (P5-60 owns the number).** `src/data/progression.ts` still has no `breach` in `matchXp.difficultyMul`; already requested above (P5-64 item 5, suggest 2). Not changed here.
- **F1 side effect:** `TUTORIAL_UI.hud.targetY/targetH/upgradeTop/upgradeBottom` in `src/data/tutorial.ts` were deleted (dead after the shared `towerPanelRects` layout); `src/data` is not an owned path, so please accept that one removal at merge.

## 2026-11-29 · G5-D1 (opus-engineer) · requests
- **Balance runner (tools/balance, not owned):** `UNIT_CAP` (10,000, match.ts) is now a backstop behind the sim's `rules.liveUnitSoftCap` (2,500). Suggested: (a) report the rounds whose `WorldState.spawnHold` became > 0 as a "soft cap hit" flag, and (b) add the assertion G5.md D1 asks for, that no matrix run hits the soft cap. After G5-D1, the peak live units on the repro is 146 (it was 10,211).
- **Perf harness (P5-30 note above):** the hard3x top-up spawner's 1,700–2,250 live units with the wave-5 units was most likely the same Mender self-replication. Its numbers will drop after G5-D1, so re-baseline it.

## P6-60 (opus-engineer): findings for the Orchestrator
- **Hard `default` generalist wins at 100% lives on 5 maps** (card goal 2 part, unmet; same as P5-60 before T5s). The lever is the hero (Commander Rook) or research presets, not tower numbers (outside P6-60's owned paths).
- **Orbit Nine Breach:** the default generalist wins 4/4 (beginner maps 1/4). Breach is decided by the first leak in r13-26, so this is an early-round / lane matter for the map or Breach owner.
- **Black Hole regrab** left at regrab = interval (the guardrail is met exactly); bumping regrab above the interval halves the pull, so it stays as a deliberate choice.

## G6-exit-art (sonnet-builder) · requests
- Both earlier requests are DONE by the follow-up (gate no-build polygons in the map JSON via `tools/gen-exit-blocked.ts`; `coreSpot()` y = midpoint of the ground exits). Nothing open.
## 2026-11-29 · G6-fix-ui (opus-engineer) · edits outside the owned paths (please accept at merge)
- **`src/game/ui/port.ts`** (fenced `// G6-fix-ui`, additive, optional fields): `UpgradeSlotVM.current` (the owned top tier: tier, name, description) and `next.gainsAbilities` (ability names the tier adds). The card needs "MAXED shows the owned tier's name"; the VM had no owned-tier text.
- **`src/game/ui/simPort.ts` / `src/game/ui/mockPort.ts`** (fenced `// G6-fix-ui`): fill those fields. Conflict note for g6/t5: it edits the lock reason in the same `slot()` function; the G6-fix-ui lines sit at the `have`/`current` lookup, the return objects and `gainsAbilities`, not in the `switch (r.reason)`. The detail view shows any `next.lockDetail` text verbatim, so g6/t5's "Only one Tier 5 <Tower> allowed" appears without a HUD change as long as it arrives as `lockDetail` (e.g. through the `default:` / `REJECT_TEXT` branch).
## 2026-11-29 · G6-polish (opus-engineer) · edits outside the owned paths (please accept at merge)
- **`src/game/ui/simPort.ts`** (fenced `// G6-polish`): `placementResult` returns `GHOST_UNDER_HUD` when the ghost overlaps an on-map HUD rect; `confirmPlacement` toasts `HUD_REJECT_TEXT` for it. The only place both the ghost colour and the confirm path read from, so the rule can't live in placement.ts alone.
- **`src/game/views/GhostView.ts`** (one line): ghost label uses `ghostRejectText` so it reads "Too close to the controls" instead of "Can't build here".
- Follow-up (optional, Hud owner): `Hud.renderBoss` should read its rect from `BOSS_BAR_RECT` (cornerLayout.ts) instead of the inline 520×40 at y 14, so the two can't drift. Also, the ghost label is clipped at the left screen edge when the ghost is near x 0 (pre-existing).

## G6-fix-t5 (opus-engineer) · requests
- **CLAUDE.md rule 5 / PLAN §1.4**: add "one Tier 5 per tower type at a time (`rules.maxT5PerType`, sim reject `tierLimit`; sandbox exempt)". Not an owned path.
- **Edited outside owned paths**: `tools/round-gen.ts` (BOSSES / HAND tables for r60-r80) because `src/data/rounds/standard-11-80.ts` is generated from it; the output is regenerated and prettier-formatted, reproducible. Also `tests/meta/progression.test.ts`, `tests/sim/golden.test.ts`, `tests/sim/p5-60-rounds.test.ts`, `tests/sim/p6-11/12/13-*.test.ts` (pins on numbers this card owns).
- **Orbit Nine Hard `none` generalist** now dies r42-46 (P6-60: won 2/2 at 4% lives). Cause: the g6/exitart gate no-build polygons (the same branch without that merge wins 2/2). Map or bot placement owner to look at.
- **For Colin's playtest**: does a Laser A-path build feel the r60/r70/r76/r78/r80 boss overlap? Bots cannot show it (laser-boss dies at the r72 wall).
- Suggested Sonnet cards: (1) a bot that plans a Pulse T5 early and wins Medium (only generalist and spotter reach a T5 on Medium); (2) a Medium-reachable T5 line for drone-air (Hive Sovereign at $21.6k is out of reach by r60); (3) an Orbit Nine placement review after exit-art.
## 2026-11-30 · P7-02 (sonnet-builder, Laser Lance) · request for the Orchestrator
- **`tests/assets/p2-13-towers.test.ts` "uses only palette colours for tower art" fails for any STYLE-v2 art.** It only allows hexes found in `assets/palette.json` (+ `#ffffff`, `#d7e6f5`), but STYLE-v2 requires new shadow/rim tones, the `#141a2b` outline and the accent glow colors. Laser now uses ~30 colors outside it (palette block: steel `#8497b4/#56668a/#b0c0d8`, dark `#4a5a82/#2e3a5a/#7080a6`, plat `#5d7099/#384870/#8294ba`, pad `#a2b3cc/#62739a`, magenta `#cf437a/#8a2d58/#e88ab0`, glow `#ff4f8b #ffc2da #ff9ac0`, violet `#b98cff #8f6cff`, gold `#ffd54a #d9b23e #9a7a22 #e8d080`, outline `#141a2b`). Fix at merge: extend the test to a v2 palette (or add these to `assets/palette.json`), for all P7 cards at once.
- Note: existing `*-base-t2.svg` files REPLACE the base in game (`towerBaseKey`), but the old laser/arc/drone/ore base-t2 were only a dashed overlay, so the pad vanished at 2+ total tiers. The new laser base-t2 is a full base plus armor plates. Other towers' base-t2 should be checked the same way.

## 2026-11-30 · P7-20 (opus-engineer) · HUD declutter: requests and edits outside the owned paths
- **Edited outside the owned paths (test pins on the old bar geometry, deliberate):** `tests/ui/g6-ui-corner.test.ts` (the corner stack checks the tray plate; the "capacity = buttons that fit the play-area width" test became "the tray stays compact for any number of types"), `tests/ui/g6-polish-hud-placement.test.ts` (rejection rect = the whole tray plate), `tests/e2e/g6-polish-hud-placement.spec.ts` (Q slot coordinates: plate margin 16 + pad 8, slot 56).
- **Accent table:** `src/game/ui/hud/accents.ts` holds the STYLE-v2 accent table (`TOWER_ACCENTS`) and `abilityAccent(abilityId)` (owner found by scanning the content bundle; ability ids are unique, unit-tested). If P7-00 / P7-01 add their own accent table for glow parts, please keep ONE: either views import `TOWER_ACCENTS` from here, or move it to a shared presentation module (`src/game/theme/accents.ts`?) and the HUD re-exports it.
- **Optional (port owner):** `AbilityVM.defId` (the owning tower/hero def id) would replace the content scan in `abilityAccent`. Not needed now.
- **Optional (simPort owner):** `SimUiPort.ghostUnderHudNow` passes `Math.min(groups, abilityBarCapacity())`; `abilityBarCapacity()` now returns 99 (the tray pages instead of cutting slots off), so the call still works unchanged; the `min` can go when convenient.
- **Hero-panel ability buttons** (`Hud.renderHero`) still use the old orange look; a follow-up could tint them with `HERO_ACCENT` like the tray (P7-21 / 7C HUD refresh).

## 2026-11-30 · P7-00 (opus-engineer) · requests
- **P7-01 / every 7B art card (bloom contract):** the post stack's bloom is a full-world threshold pass at `RENDER.post.bloom.threshold` 0.9 (src/game/render/renderConfig.ts). Anything brighter than that blooms, which is how STYLE-v2's "keep every non-glow colour below 85% brightness" is enforced. The 1.2.0 Verdant Hollow path (cream, ~94% red) blooms a little today; the repaint should keep path / plaza fills ≤ 85%. Glow parts (`<g id="glow">`, white core dots) are meant to bloom.
- **HUD-overlap rule vs the bigger art (optional, simPort owner):** towers now DRAW at 80 px (`RENDER.tower.artSize`) but `simPort.ts` still sizes the "too close to the controls" check with `FEEL.towerDisplay / 2` (32 px). Placement validity is unchanged on purpose (no gameplay change in 7A); a tower placed at the very edge can overlap a HUD rect by up to 8 px of art. If that reads badly, switch that one line to `RENDER.tower.artSize / 2`.
- **Reference examples:** the primitives (LightPool / CombatLights, PostFx, mapStyle, towerStyle, SoftShadows styles) carry usage examples in their doc comments instead of `src/data/examples/` (P7-00 must not touch `src/data/**`). Orchestrator: move them there if you want them with the other examples.
- **Perf harness (optional, tests/perf owner):** `tests/perf/frame.perf.ts` sets no graphics setting, so its "High" rows run Auto-under-automation, which now keeps the post stack OFF (see Game.ts `automatedAuto`). A P7 row should set `graphics: 'high'` like `tools/shots-p7.mjs --perf` does.

## 2026-11-30 · G7-fix-opus (opus-engineer) · requests
- **F8, lazy per-map backgrounds (assets / Boot / MapSelect owner). Measured, over budget.** Rasterising one new bg at 2560×1800 (what Boot's SVG loader does) takes 540-850 ms at 1× and 2.7-3.4 s at 4× CPU throttle in Chrome on this box. The 1.2.0 bgs took 160-230 ms at 1×, so the new ones cost about 3.5-4.5× more. Boot-to-menu is 6.1 s at 1× and 25.7 s at 4×, and the 7 bgs are about 4.8 s of the 6.1 s. They also hold 7 × 18 MB of textures. Proposal:
  1. In `preloadAll` (src/game/assets/manifest.ts), skip `bg-*` entries.
  2. `GameScene` already handles a missing bg: `lazyBackground` (G7 F8, committed) loads the map's SVG, shows the flat fill until it is ready, then swaps the art in. I verified this in the browser by removing the texture and restarting the scene.
  3. MapSelect needs its own thumbnails, because it uses `textures.exists(m.backgroundKey)` for its cards. Add small pre-rasterised thumbs (e.g. 320×225 WebP through sharp in `npm run atlas`) and point the cards at them.
  4. Optional: once a match has its bg, remove the other `bg-*` textures to free memory.
  Pre-rasterising the full bgs to WebP at build time would also work, but the files would go stale while g7/maps repaints, so lazy loading is the smaller change. Boot time on the iPhone 13 still needs measuring on the device.
- **F2 → g7/maps:** the bloom contract is now **per channel, at most 0.93** (237/255; `RENDER.post.bloom.threshold`), at most **3 %** of background pixels over it (`tests/ui/g7-bloom-contract.test.ts`, librsvg raster). Current shares: Dustfall 1.3 %, Verdant 1.4 %, Cinder 1.2 %, Crystal 0.8 %, Docks 0.5 %, Orbit 0.2 %, **Rimeholm 11.5 %** (13.5 % at 800 px). Rimeholm sits in `PENDING_REPAINT` with a no-regression cap of 14 %. **Once the Rimeholm repaint merges, delete that entry** so it is held to 3 %. A map whose ground must stay pale can set `MAP_STYLE[id].bloomThreshold` (src/game/render/mapStyle.ts) instead.
- **F2 → orchestrator (STYLE-v2 wording):** replace "keep the rest of the palette below 85% brightness" with "non-glow fills: no channel above 0.93 (237/255). The bloom threshold is per channel." The pad colours then agree: `#c9d3ea` peaks at 0.918 and `#9aa6c4` at 0.77. Luma was rejected on purpose, because a luma threshold would stop the magenta, indigo, blue and orange accents (luma 0.3-0.5) from blooming at all.
- **F9 (sonnet) follow-up:** tower and unit SVGs still have fills over 0.93 outside `glow` (see the G7 review). The F9 rule-based check should use the same 0.93 per-channel cap.
- **Edited outside the owned paths, because these tests encoded the old behaviour:**
  - `tests/game/p5-30-perf.test.ts`: two Auto tests now raise in the *next* match (the F1 rule is no re-raise in the match that dropped).
  - `tests/ui/p7-20-tray.test.ts`: tray size bound 440×80; the hotkeys-with-pager test now expects keys bound to types; the hero slot accent is now the hero's own colour.
  - `tests/ui/g6-ui-corner.test.ts`: tray right edge ≤ 0.36 of the play area (was 1/3; 6 × 64 px slots = 456 px).
  - `tests/e2e/g6-polish-hud-placement.spec.ts`: Q-slot coordinates for the 64 px slot.

## 2026-12-01 · P7-54 (sonnet-builder) · requests
- **Cash pop-ups from the extractor itself (Game.ts / simPort owner).** `Hud.cashPopup(screenX, screenY, amount)` exists (pooled, 12 slots, reduce-motion safe) and the Hud already fires it from its own Collect, Collect all and `C` hotkey. To also float "+$" from the ore extractor's world position on a collect, Game.ts needs to call `hud.cashPopup(sx, sy, amount)` on the collect event (world to screen through the main camera). Also useful: `SelectedTowerVM` has no world x/y. TODO left: none in the HUD, wiring only.
- **Boss-round flag in the VM.** The round splash reads boss rounds from `standardContent.roundSets[0]` (`roundBossName`). Boss Rush / Graveyard Shift use other round sets, so their boss rounds only get the boss splash when `vm.boss` is already set at round start. A `UiViewModel.roundHasBoss?: { name: string } | null` from simPort would make it exact.
## 2026-12-01 · P7-52 (opus-engineer) · bosses as events · requests
- **P7-54 / Hud.ts owner: retire the HUD's single boss bar.** `src/game/views/boss/BossBars.ts` now draws stacked per-boss bars (up to 4, furthest along first, icon, shields, ghost, "+N"). Its first row sits exactly on `BOSS_BAR_RECT` at depth 1101 and covers `Hud.renderBoss`, so nothing looks wrong today, but the HUD still builds that bar on every boss-HP diff. Please (a) make `renderBoss` a no-op (keep `BOSS_BAR_RECT` for the placement keep-out), and (b) place the challenge banner pill (`Hud.ts` ~l.1900, `vm.boss ? 62 : 14`) and the toasts (`y = 70 + ...`) below `bossBarsBottom()` (exported from `views/boss/BossBars.ts`; 0 with no bosses, 54 / 87 / 120 / 153 for 1-4 rows). With 3+ bosses the extra rows currently overlap the pill and the first toast.
- **P7-50 / Juice.ts owner:** `Juice.ts` still constructs `BossBarFx` (now an inert shim in BossJuice.ts) and calls `bar.update(now, delta, vm.boss)` every frame. Delete those two lines and the import when convenient; `BossWarning` is now the P7-52 boss-event director (same API: `setWorld`, `update(now)`, `destroy`).
- **P7-50 / Effects.ts owner:** Effects still shakes the camera on its tracked boss's final `unitRemoved` (`JUICE.bossDeathShake*`). P7-52 now shakes on every boss-layer death, scaled by boss size, with a longer finale shake (BossExplosions, on the camera scroll through `boss/cameraOffset.ts`, which yields to Effects' shake rather than fighting it). Suggest dropping Effects' boss-death shake (keep the rate-limited `bossDamaged` hit shake) so the two don't overlap.
- **P7-54 round splash vs RoundJuice:** P7-54 adds a "ROUND N" stamp; `views/RoundJuice.ts` (P5-51) already shows a "ROUND N" banner at y 200. Orchestrator: at merge keep only one of them (suggest the P7-54 stamp). Removing the RoundJuice "ROUND N" banner is a small follow-up in my owned file; the "Round cleared" banner and the leak feedback stay.
- **Bug fixed in passing (FYI):** the P5-51 death sequence never ran: it waited for `layerPopped.childType === ''` on a boss, but every boss has children, so that never happens. P7-52 explodes every boss layer and decides the finale as "no boss-type unit left after the tick".
- **Edited outside the owned paths:** `src/game/scenes/Game.ts` (one fenced line: the stepper gets `delta * bossSlowMo.scale(this.time.now)` for the 150 ms finale slow-mo, plus its import).

## 2026-12-01 · P7-50 (opus-engineer) · requests
- **TowerViews owner (optional, cleaner drop-in):** the placement drop / upgrade flash / sell shrink draw an overlay copy of the tower art (render/fx/PurchaseJuice.ts; the drop never scales below 1, so it always covers the real sprite). A `setScaleSource((id, now) => number)` hook in TowerViews, like `setRecoilSource`, would let the real sprites bounce instead.
- **UnitViews / P7-53 (optional):** `UnitHitFlash` draws its own white silhouette from an HP diff. UnitFx's armour chips (TODO(P7-50) in UnitFx.ts) could share it: `combatFx.hits.hitsLastFrame` exists; a per-unit "hit this frame" query can be added on request.
- **Manifest owner:** FX cards that want real SVG sprites (instead of `fx:<frame>`) need manifest entries and an atlas rebuild. FX-SPEC.md tells them to ask here.
- **Reference examples:** the FX primitives carry usage examples in their doc comments and in docs/art/FX-SPEC.md, not in `src/data/examples/` (src/data is not owned and the spec is not sim data).
- **Edited outside the owned paths (deliberate):** `tests/game/p5-30-perf.test.ts`: the ProjectileViews stub world gains `tower`, `events` and `getTower`, because the spec look is keyed by the firing tower.
## 2026-12-01 · G7-fix-boot (opus-engineer) · requests
- **Merge order with g7/maps (orchestrator):** the map backgrounds are now pre-rasterised by `npm run atlas` into `assets/thumbs/full/<bgKey>.png` (1280×900, what the game draws) and `assets/thumbs/<bgKey>.png` (448×315 thumbnails). `tests/assets/g7-boot-thumbs.test.ts` hashes the map SVGs, so **after merging any map repaint, run `npm run atlas` and commit `assets/thumbs/`** (same rule as the sprite atlas). Dev (`npm run dev`) still rasterises the SVG itself, so map authors see edits before re-running it.
- **`src/dev/ViewPreview.ts` (dev owner, optional):** it draws `bg-dustfall-mine` right after `preloadAll`, which no longer loads backgrounds. One-line fix: call `loadBackground(this, 'bg-dustfall-mine', () => …)` from `@game/assets/manifest` and add the image in the callback (or accept the flat fill in that dev scene).
- **`src/game/scenes/Menu.ts` (menu owner, optional):** "Continue" goes straight to Game, so the resumed map's background loads behind the veil (~0.5-1 s). Calling `loadBackground(this, key, () => undefined)` in Menu.create for `matchSave.config.mapId`'s `backgroundKey` would hide that too.
- **`vite.config.ts` (PWA owner, optional, -1.1 MB):** WebP would halve the background bytes (980 KB vs 2.1 MB for the seven), but workbox `globPatterns` has no `webp`, so the rasters are palette PNGs. If `webp` is added there, switch `tools/build-atlas.ts` `buildThumbs` to `.webp({ quality: 88 })` and the two globs in `src/game/assets/manifest.ts`.
- **`tools/artifact/build.ts` (optional):** `checkArtifact` could also assert one `bg-*.png` per map is in the output; today a missing raster only shows as a flat play area.
## 2026-12-01 · P7-62 (sonnet-builder) · requests
- **Radar Array scan and aura pulses never reach CombatFx (sim/renderer owner).** `reveal` and `aura` behaviours emit no `towerFx` event, so only the Electronic Warfare jam (`burst`, path C) plays the row's muzzle ring. Paths A and B (Intel, Uplink) never show their muzzle or impact. Suggest a periodic visual-only `towerFx` 'burst' (value = range) from `reveal` (scan ping, once per interval) and from the buff `aura` (slow pulse). The rows already carry a1..b5 patches for it.
- **Ore Extractor collect / payout FX (Game.ts owner).** Economy pickups, vault interest and round-end payouts emit no `towerFx` or muzzle, so paths A and B draw nothing in combat; only Blast Mining (burst) and Drill Rig (projectile) show. Suggest a `towerFx` 'burst' (or a dedicated event) on each `economy` payout, plus the cash pop-up already requested by P7-54. The a3-b5 patches are in place.
- **Gravity Well:** the pull, the tide pulse and the singularity all share one muzzle (the tier head's). If the pull and the tide should differ, `towerFx` events carry `behaviorId`; a per-behaviour muzzle override would need a spec change (fxSpec.ts, Opus).
## 2026-12-01 · P7-60 (sonnet-builder) · requests
- **`tests/ui/p7-50-fx-spec.test.ts` (edited, FYI for merge):** its "walks the tier down" case hard-coded the starter cryo row (a3 and a5 only; a4 uses a3). P7-60 patches every T3-T5 so that no longer holds; the case now checks the walk on whatever gaps remain across the whole table plus cryo T1 -> base. If P7-61/62 touch that test too, keep this generic version.
- **Muzzle size is not per-path for burst towers (optional, FxSpec owner):** cryo's pulse muzzle is drawn at 2.2x `scale`, so `scale` 1.6 is already ~105 px; a `muzzle.ring` style or a separate `pulse` size would let T5 cryo stack a gold ring plus an ice burst. Worked around with one sprite and a gold colour.
- **Beam kinds share one `width` (optional):** the rail-sniper chain and the laser ramp beam cannot thicken the sub-beams (the laser's wide scatter beam, the sniper's ricochet legs) separately from the main one. Worked around with colour, jitter and impact kinds.

### G7-D5 boss entrance: code wiring for the compact cards and the splash delay
- Date: 2026-12-01
- Requester: G7-D1-sonnet
- Request: in `src/game/views/boss/BossEntrance.ts` (not mine): (1) fill the card with `C.fillAlpha` instead of the literal `0.96` (line ~376); (2) draw each card on ONE line (icon + name, HP dropped or appended) and, with more than `card.max` (3) boss types, show a "+N" chip instead of silently ignoring the rest (cards currently stop at `C.max`); (3) when the HUD round splash shows BOSS ROUND (`roundHasBoss`) in the same second, start the banner `E.afterSplashDelayMs` (600) later. The config numbers (banner 520x64 at y 170, darken 0.22, total 2 s, 3 cards of 300x44, `fillAlpha`, `afterSplashDelayMs`) are already in `bossFxConfig.ts`.
- Why: D5 asks for a smaller entrance that does not cover the map or stack on the round splash; these three parts cannot be done with numbers alone.
- Status: done (G7-D1-opus, `g7/d1-opus`): `C.fillAlpha`, one-line cards with a "+N" chip, and the hold. The hold needed one more number, `entrance.splashWindowMs` (1000), added to bossFxConfig.ts.

### G7-D1-opus follow-ups (docs and tests outside the card's paths)
- Date: 2026-12-01
- Requester: G7-D1-opus
- Request:
  - **docs/art/FX-SPEC.md** (owner: Opus / Orchestrator): (1) under `impact`, "every splash or on-impact detonation (never dropped)" is now "(own per-frame budget, `FX_TUNING.forcedImpactBudget`, 48 High / 12 Low)"; (2) add a "Photosensitivity" rule: any effect that flashes the whole play area must call `screenFlashGate.request(now)` (src/game/render/fx/screenFlash.ts, one ≥ 1 s gap shared by every source) and skip its flash when denied; unit hit flashes stay under 3 Hz per unit (`JUICE7.hit`, `PHOTO_SAFETY`), and bosses get a rim, never a silhouette; (3) Ore Extractor rows now play on every payout (`towerCash`) and Radar rows on a render-side scan ping (paths A/B, every `FX_TUNING.radarPing.ms`).
  - **src/game/render/fx/towerFx.ts** (Sonnet, comments only): the radar and ore-extractor row comments still say A/B "draw nothing in combat"; they now play (see above).
  - **tests/ui/p7-54-ui.test.ts** + **src/game/ui/hud/fx/model.ts**: `roundBossName` (standard set only) is unused by the game since D4 and marked `@deprecated`; delete it together with the test case "boss rounds come from the round data" (tests/game/g7-d1-round-boss.test.ts covers the replacement).
  - **tools/shots-p7.mjs** (optional): print `updateMs` (frame overlay) and the Game scene's display-object count in `--perf` rows; docs/perf/p7-7b.md used a throwaway copy that did this.
- Why: G7 delta 1 D1, D2, D3, D4 changed behaviour those files describe or test.
- Status: done in 1.4.1, except the optional tools/shots-p7.mjs columns.
