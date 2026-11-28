# Review G2b — 2026-11-27
Verdict: PASS WITH FIXES
Summary: All 9 towers, the 14-unit roster and the 3 maps build, validate and run: `npm run check` is green (1191 tests, re-run on 5666350), CI on 5666350 is green, and a throwaway browser smoke (every tower at 4/2 and 2/4 on each map in Sandbox, rounds 45/60/80, every ability fired) produced no page errors and no rejected commands. The G2a delta (F1–F9) is closed and every Phase 2 contract change is additive. Four majors remain: the Missile Battery breaks the "rounds 1–14 with any single tower" rule and nothing tests that rule, Phase 2 shipped no audio, the generated rounds 11–80 all share one spacing, and two towers miss their progression gates.

## Findings (most severe first)

### F1 [major] Missile Battery cannot clear rounds 1–14 alone, and the PLAN §1.3 rule has no test
- Where: src/data/towers/missile.ts:38-40 (interval 1.6, speed 420, no `homing`), src/sim/behaviors/projectile.ts (aims at the current position, no lead), tests/sim/beatability.test.ts (Pulse only, rounds 1–10)
- Problem: no test or report covers "rounds 1–14 beatable by any single tower type"; P2-10 itself calls it "unverified". I ran a throwaway greedy bot (not committed; Dustfall, seed 2026, towers hugging the path, two policies: spam towers, or one tower to 2/2 then the next). Results, lives left after r14:
  - Medium: Pulse 150/134, Scatter 150/124, Sniper 150/150, Cryo 150/146, Arc 147/50, Laser 130/130 (cannot afford the first tower until r2), Drone Bay lost at r13 / 57 (first tower r3, 45 lives gone before it), **Missile lost at r11 with both policies**.
  - Hard: Missile lost at r7/r8, Drone Bay lost at r7/r12, Laser 55 (first tower r3).
  - Missile detail: one battery pops about one layer per 1.6 s against the spaced early rounds (r4 leaks 12–21 of 40 RBE). Its unguided 420 px/s missile also misses crossing targets: at (300,495) on Dustfall, 52 shots gave 55 pops and 22 leaks over r1–3; the same tower with `homing: true` gave 77 pops and 0 leaks.
- Why it matters: this is the new-player safety rule. A level-2 player whose first unlock is the Missile Battery loses on the beginner map. Phase 4 tuning would start from a broken baseline.
- Fix direction: (1) data-only pass on the Missile base (faster missile or `homing`, shorter interval, or lower cost) until it survives r1–14 on Dustfall Medium. (2) Add `tests/sim/p2-beatability-1-14.test.ts`: per attack tower, a simple bot on Dustfall Medium must not lose by r14; print the table. (3) Orchestrator/user decision on what the rule means for towers that cost more than the 650 start cash (Drone 850, Laser 750, Ore 1000) and on Hard; the bot numbers above are the evidence. My bot is naive on Rimeholm (it covers one lane), so I draw no conclusion there.
- Owner: sonnet (tuning + test); opus only if the decision is to add target leading to `projectile`

### F2 [major] Phase 2 delivered no audio; the done criterion says "real art and sound"
- Where: src/audio/ (no file changed in `git diff main...wave/2`), src/audio/events.ts:23, no `assets/audio/`
- Problem: no P2 card covers PLAN §3.5 "S-UI-Audio … SFX/music". Every `projectileFired` plays `pulseShot`, so Scatter rings, missiles and drone darts all sound like the Pulse Turret. Nothing listens to `towerFx`, `abilityUsed`, `bossDamaged`, `towerCash` or statuses, so Rail Sniper, Arc Coil, Laser Lance, Cryo Emitter, every ability, boss hits and deaths, and ore collection are silent. There is no music track; the settings slider drives an empty bus.
- Why it matters: it is half of the Phase 2 done criterion, and the per-shot handler is a pattern the next towers and heroes would copy.
- Fix direction: one card: presets per tower attack (keyed by tower type or behavior kind, not one global shot sound), ability, boss hit/death, freeze, collect; route `towerFx` through the existing throttle (ramp fires every tick, so play a loop or a throttled tick); 2–3 CC0 music tracks or an explicit deferral recorded in a CARRYOVER file.
- Owner: sonnet

### F3 [major] Generated rounds 11–80 all use the same 1.6 s spacing, and rounds 11–40 are not hand-authored
- Where: tools/round-gen.ts:57 and :164 (`MAX_SPACING` clamp), src/data/rounds/standard-11-80.ts
- Problem: `(win × 0.85 − delay) / count` exceeds 1.6 for almost every group, so nearly every group from r13 to r80 is clamped to spacing 1.6 (exceptions are a handful of large late groups at 1.03–1.5). At 1.6 s a Racer file is about 300 px apart and a Swarmer file 335 px. There are no dense rushes and no tight packs; rounds differ by ±1 unit per group (r15–r19 and r22–r23 are the same template). PLAN §1.10 asks for "roughly hand-authored up to round 40"; here only 1–10 are.
- Why it matters: area towers are structurally undervalued: Missile splash is 45 px, Arc jumps 70 px, so against these rounds they only ever catch split children. The balance runner would tune tower numbers against a round shape that will have to change. Milestones are all correct (flying r15, camo r22, Void r24, regen r25, Plated r28, Carrier r40, Dreadnought r60, Titan r80), and spawn windows fit §1.10 (r1–10 11–24 s, r40–60 38–57 s plus travel).
- Fix direction: give each slot a density (tight 0.15–0.4 s, normal, spaced) instead of deriving spacing from the window; add rush rounds and a few themed rounds per decade; hand-edit 11–40. Add a test that the spacing distribution has at least N distinct values per 10 rounds and at least one group under 0.4 s per 5 rounds. Re-run the F1 beatability test afterwards.
- Owner: sonnet

### F4 [major] Ore Extractor has no unlock level and Cryo Emitter T3/T4 have no XP gate
- Where: src/data/towers/ore.ts:18-22 (no `unlockLevel`, schema default 1; PLAN §1.7 says 6), src/data/towers/cryo.ts:61, :72, :129, :153 (no `xpRequired`, default 0; the other seven towers use 300/900)
- Problem: both pass every test because the game runs with `unlockAll` and the tower tests only check their own file. The Ore test asserts no unlock level; no test pins the PLAN §1.7 table.
- Why it matters: Phase 3 turns the gates on. The economy tower would be available from level 1 and Cryo's top tiers from the first purchase.
- Fix direction: set `unlockLevel: 6` on Ore and `xpRequired: 300/900` on the four Cryo tiers. Add one table test over `standardContent.towers`: unlock levels equal PLAN §1.7, every T3 has `xpRequired > 0` and every T4 more than its T3, costs equal PLAN §1.4.
- Owner: sonnet

### F5 [minor] Tower FX: multi-beam Laser draws one beam, the Rail Sniper draws lightning, four abilities have no visual
- Where: src/game/views/TowerFx.ts:240 (`ramp` slot found by tower id only), :145 (every `chain` event drawn with `proj-arc`), src/game/views/fxConfig.ts:47
- Problem: (a) `rampBeam` emits one `ramp` event per locked beam per tick, each with its `unitId`, but the view keeps one slot per tower, so Split Beam and Prism Array show a single beam that takes the last beam's target. (b) The Rail Sniper is a `chain` with 0 jumps, so its shot renders as a cyan jagged arc; its `visualKey: 'proj-sniper'` is unused (G2a-fix suggested task 5 was not carded). (c) `abilities` is keyed by ability id: `bunker`, `maelstrom`, `solar`, `strafe` have no entry, and `shockwave` is dead since Shockwave became a passive tier.
- Why it matters: two of the nine towers look wrong in Sandbox, which is the done criterion.
- Fix direction: key ramp slots by (towerId, unitId) and add a view test with a 2-beam tower; pick the chain style from the behavior's `visualKey` (or behaviorId) so `proj-sniper` draws a straight tracer; add the missing ability entries and delete `shockwave`. Check the 64-slot ring against an Arc A3 (8 segments per shot) next to several Lasers.
- Owner: sonnet

### F6 [minor] Data outliers visible without a balance run
- Where: src/data/towers/sniper.ts:102, src/data/towers/missile.ts:117, :71 and :136
- Problem: (a) Sniper B2 Burst Fire is 3 shots per reload for $400 and multiplies the whole A path: an A4/B2 Deadeye does 54 per reload (108 vs bosses) where B1 at $250 gives ×1.33. It was a rate tweak before P2-40. (b) Bunker Buster is 200 damage every 60 s on a $5,500 tier, about 3 dps; the whole A4 Missile does roughly 5 dps to a boss while a base $750 Laser reaches 40. PLAN §1.3 lists Missile A4 as a boss answer; it is not one (bosses still have Laser, Sniper A4 and Drone B1). (c) Cluster bomblets carry their own blast damage spec, which Fragmentation does not patch, so an A2/B2 Missile's bomblets cannot hurt Void although the tier says "every blast".
- Why it matters: (a) and (b) are a dominant and a useless tier; (c) is a hard-counter description that is false on the most natural cross-path.
- Fix direction: (a) 2 shots or a much higher price; (b) raise the strike by an order of magnitude or scale it (`vsBoss`); (c) express the cross-path with a path-conditional patch if the format allows it, otherwise file it in docs/requests.md. All hard counters otherwise hold with at least two answers: camo (Sniper A2, Arc B1, Arc B4, Laser B3), Plated (Missile, Arc, Laser, Cryo, Pulse B2, Sniper A1, Scatter A3), Void (kinetic/energy, Missile B2), flying (Pulse, Sniper, Arc, Drone, Laser).
- Owner: sonnet

### F7 [minor] No browser test touches a Phase 2 tower or the two new maps; screenshots are stale; no preview URL
- Where: tests/e2e/ (Pulse on Dustfall only), docs/screens/p2-14-*, p2-23-* (3-tower shop, "Round 1/10"), GitHub "Deploy playtest build" workflow (fails: Pages is not enabled on the repo)
- Problem: the done criterion is "work in Sandbox", but browser-level evidence for it existed only after my throwaway smoke. The deploy job has failed on every wave/2 push, so there was no preview URL in the gate inputs and no phone playtest (PLAN §2.9 asks for one before the gate).
- Why it matters: a missing texture key or a view crash on a new tower would pass every current test.
- Fix direction: commit a sandbox smoke e2e (place all 9 towers on each map via `__breachlineTest`, upgrade, skip to a late round, run a few seconds, assert no page errors and no failed `commandResult`); regenerate the p2 screenshots; enable Pages or move the workflow to Cloudflare Pages as PLAN §0 says.
- Owner: sonnet (e2e, screenshots); opus (deploy pipeline)

### F8 [minor] Stale notes
- Where: src/data/towers/drone.ts:9-11, docs/requests.md (three entries still `open`), src/data/standard.ts header
- Problem: the Drone Bay header still says Orbital Strike is `notImplemented` (it works; my smoke fired it). The Orbital Strike, shop-test and sandbox-generator requests are done but open. The standard bundle header still calls itself the "Phase 1 slice" and `partial`.
- Why it matters: builders read these as current.
- Fix direction: delete the TODO, close the three requests, update the header.
- Owner: sonnet

## G2a delta
- F1 closed: `restore()` calls `stepBuffs()`; regression test with an active aura and a pending strike.
- F2 closed: extra children inherit freeze/stun/slow/vulnerable, re-checked per child; post-hit statuses reach spawned children in all six hit paths. Cryo re-check (P2-41) is evidence-based and pinned.
- F3 closed: only layers above 1 HP scale; pop cash through `popCarry`, cash stays integral.
- F4 closed: `splash.onHit`, `onImpact`/`onExpire`, `volley`, hitscan and Fragmentation docs; Missile A2/B4 and Sniper B2 use them.
- F5 closed: one line geometry; `strikeCircle` removed (it had no caller).
- F6, F7, F8 closed as decided. F9 closed (Refractor pinned exactly, two-beams-one-unit case).

## Additivity
No breaking change. Schemas: optional `splash.onHit`, `onImpact`/`onExpire`, `volley`. Commands: `sandboxSpawn`, `sandboxSkipToRound`, sandbox-mode only. `BehaviorContext.roundTime` added; `BehaviorModule` unchanged. No event added or changed since G2a. UI port: `canCollect`/`collectable`, `aiming?`, `boss.segments?`, `result.canContinueFreeplay?`, `useAbility(x?, y?)`, `beginAbilityTarget`, `collect`, `continueFreeplay`; both ports implement all of them. State: `popCarry`, unit column `regrown`, SNAPSHOT_VERSION 4 → 5 (the one format break; no saves ship before Phase 3; carry the note into the src/meta migration card).

## Not verified
- No device playtest and no WebKit run (see F7). Frame time in my smoke was software GL (about 8 ms JS per frame with 18 towers at round 80, sim 0.5–0.7 ms); it says nothing about an iPhone 13.
- Rimeholm beatability: my bot does not cover two lanes, so its losses there are not evidence.
- IP: grep for third-party names found nothing in code, data or assets beyond "BTD5" in design comments.
