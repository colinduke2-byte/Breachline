# Review G2a — 2026-11-27
Verdict: PASS WITH FIXES
Summary: The P2-01/P2-02 primitives are additive against the frozen G1 contracts, allocation-free in the hot paths, well documented and copyable; `npm run check` is green on a clean export of wave/2 @ 09e089f (1061 tests; no sim, schema, example or sim-test file changed between the reviewed 39c50a7 and that head). Four majors need an Opus pass: a restore determinism hole (reproduced), split children escaping freeze/stun, a freeplay HP rounding cliff, and three PLAN §1.4 upgrades that still cannot be expressed. None changes the data shapes Sonnet copies, so the tower data wave can start in parallel under the per-tower notes at the end.

## Findings (most severe first)

### F1 [major] `restore()` leaves tower buffs neutral, so commands applied on the first tick after a restore diverge
- Where: src/sim/world.ts:697 (`restore`), read by `runEffects` `strike` (world.ts:1111), `selectArea` (`strongest` range, `seesCamo`), `applyStatusTo` (burn amount)
- Problem: `TowerRuntime.buffs` is derived state rebuilt in tick step 4, but commands run in step 1. `restore()` recreates towers with `neutralBuffs()` and does not run `stepBuffs()`. A snapshot carries `pending` commands, so a queued ability resolves against neutral buffs in the restored world and against last tick's buffs in the original. Reproduced with a throwaway test (not committed): global `mul.damage 2` aura + queued `orbital` strike (5 dmg), snapshot, restore, one tick: tank HP 990 in the continuous world, 995 in the restored one.
- Why it matters: snapshot/restore equivalence is the determinism contract that saves, replays and the balance runner rest on. Damage buffs, `grantCamo` (Tempest with `requiresCamoDetection`), `strongest` range and burn amounts are all affected. Every aura tower Sonnet adds widens the window.
- Fix direction: call `stepBuffs()` at the end of `restore()` (after towers are rebuilt; it is idempotent and also re-derives `lastActive`). Add a test: active aura + pending `useAbility` strike in the snapshot, restored world equals the continuous one after one tick and after N ticks. Check the same for `variant` (it is serialized, so it should already hold).
- Owner: opus

### F2 [major] Decisions 1+2 together let most split children walk out of a freeze/stun
- Where: src/sim/behaviors/burst.ts:26-40 (damage, then status, on the pre-damage query), src/sim/status.ts header ("extra children start clean"), src/sim/world.ts:1875 (`damageLayers` child spawn)
- Problem: a pulse damages a unit first, the pop spawns the extra children, then the status goes to the original id only. Extra children are neither hit nor frozen by that pulse. Measured on the Cryo example: 5 four-child units in the field, one pulse, 20 units afterwards, 5 frozen. On the real roster every layer from Void upward has 2 children, so half of each split leaves the field moving. The same holds for any damage+stun hit (Stun Charge, Shockwave) and for a frozen unit popped by another tower.
- Why it matters: PLAN §1.4 says the Cryo Emitter "freezes everything in range", and it is a listed counter for Plated via Shatter. As built it is a single-file freeze that leaks exactly on the dense layered rounds it exists for. Sonnet would tune Cryo numbers against this and the numbers would be wrong after any later fix.
- Fix direction: keep decision 1 for burn (per id, no duplicated DoT), but have extra children inherit the parent's movement statuses and vulnerable (freeze, stun, slow, vulnerable) with the remaining time when `damageLayers` spawns them; and make `burst` apply its statuses to the units its own damage spawned (ids >= `ctx.nextUnitId` read before the pulse), or apply status before damage once inheritance exists. Decide whether an inherited freeze respects the child's cryo immunity (suggest: yes, re-check). Update the status.ts header, the status-patterns/cryo example notes and the "extra children start clean" test.
- Owner: opus

### F3 [major] Freeplay HP scaling rounds up, so every 1-HP layer doubles at the first freeplay round; pop cash becomes fractional
- Where: src/sim/world.ts:1347 (`layerHp`: `Math.ceil(hp × … × hpMul)`), src/sim/rounds.ts:78-83, src/data/rules.ts (`hpScalePerRound: 0.02`, `popIncomeMul: 0.5`), pinned by tests/sim/p2-02-rounds.test.ts:175 and :195
- Problem: with k = 1, hpMul = 1.02 and `ceil(1 × 1.02) = 2`. Every basic layer (Spark through Prism, all 1 HP) goes from 1 to 2 HP at final round + 1, stays 2 until k = 51, then 3. Bosses scale smoothly (200 → 204). So the swarm's effective HP steps ×2 in one round while single-damage, single-hit-per-unit projectiles (hit lists) lose half their pops, and "Deep Freeze pops 2 layers" pops 1. Separately `popCash` = 0.5 makes `WorldState.cash` fractional (`layerPopped.cash` 0.5), although the economy schema states all cash is whole dollars; the HUD floors it, the sim compares against it.
- Why it matters: this is a cliff, not "scaling HP and speed" (PLAN §1.8), and the test currently asserts the cliff as expected behavior. It also interacts with every damage number Sonnet tunes at amount 1.
- Fix direction: scale only layers with hp > 1 (Bulwark shell and bosses, which is the BTD5 model), or use `Math.round`/`floor` with a minimum of the authored hp so 1-HP layers stay at 1 until the multiplier reaches a real step; pick one and document it on `rules.freeplay`. For pop income keep cash integral: accumulate half-dollars in a carry (`popCarry` in state) and credit whole dollars, or pay on every second pop deterministically. Re-pin the two assertions.
- Owner: opus

### F4 [major] Three PLAN §1.4 upgrades of the six towers cannot be expressed; one common pattern is undocumented
- Where: src/data/schemas.ts:321-331 (`splash` has no `onHit`), src/sim/world.ts:2183-2187 (onHit only on the direct hit), src/data/examples/ (no hitscan example)
- Problem:
  1. Missile B4 **Shockwave** ("stuns everything in radius"): `splash` victims never receive `onHit`, so an impact-area stun cannot be written. Only a `burst` around the tower or an ability approximates it, and neither is at the impact.
  2. Missile A2 **Cluster Payload**: there is no sub-munition primitive (spawn projectiles / secondary blasts at the hit). Only "bigger splash" or `count` + `spreadDeg` approximations exist.
  3. Sniper B2 **Burst Fire**: no volley primitive (N shots with an intra-burst delay). `count` fires N shots on the same tick along the same line.
  4. Rail Sniper base attack: a `projectile` hits whatever it meets first on the line, so Strong/Last targeting at infinite range does not hit the chosen unit. A hitscan works today as `chain` with `jumps: 0, jumpRadius: 0` (verified), but no example or doc says so, and the P1 changelog still tells builders to use "high speed + pierce".
  5. Missile B2 **Fragmentation** works only as `bypassImmunity: ['blast']` on the main damage. A kinetic `splash.damage` alone does not make the tower target or directly hit Voids (`findTarget` filters on the main damage). Not stated anywhere.
- Why it matters: builders will guess, and the guesses will differ per tower. Items 1-3 need a schema decision before the Missile and Sniper cards can be finished.
- Fix direction: (1) add optional `splash.onHit` (additive; statuses applied to each splashed unit that survives) and intern it (the deep status walk already covers it). (2) Either accept Cluster as `count`/splash tuning and say so in PLAN/cards, or add `splash.cluster { count, radius, damage }` now. (3) Either accept Burst Fire as an interval change or add `burst: { shots, gap }` to `projectile`/`chain`. (4) Add a short "hitscan" pattern to an example (e.g. a `sniper-example` using `chain` jumps 0, noting pierce buffs add jumps) and fix the changelog hint. (5) Add the Fragmentation note to projectile-patterns.ts.
- Owner: opus (schema decisions 1-3), sonnet (example/doc text for 4-5 once decided)

### F5 [minor] Three area-strike implementations with different geometry and ordering
- Where: src/sim/behaviors/strike.ts:47-85 (`strikeLine`: unit centres only, store order), src/sim/world.ts `lineQuery` / `ctx.queryLine` (hitbox, ordered along the line), `selectArea` circle (hitbox, linear scan); `strikeCircle` has no caller in src/
- Problem: decision 6 (ability strikes run in the world) is sound, but Strafing Run's line ignores unit size and picks by store order while `beam` and the `line` area add unit size and pick nearest-first. With a `pierce` cap the two pick different units on the same geometry. `strikeCircle` is now test-only, yet drone-bay.ts line 22 still presents both helpers as the way behaviors strike.
- Why it matters: contract drift at the point where Sonnet reads "how do I hit a line"; small now, confusing after six towers.
- Fix direction: reimplement `strikeLine` on `ctx.queryLine` (same hitbox and along-line order, keep the signature), keep `strikeCircle` documented as "behavior-side only; abilities use the `strike` effect", and add one sentence to abilities.ts and strike.ts pointing at each other. Re-pin the affected Drone Bay strafe tests.
- Owner: opus

### F6 [minor] Every regrown layer pays pop cash again
- Where: src/sim/world.ts:2255 (`stepRegen`), :1910 (`creditPop` per pop)
- Problem: a regen unit that is popped, left alone for `regenInterval` (1 s) and popped again pays $1 each cycle with no limit. A slowed or frozen regen Prism/Bulwark at the edge of one tower's range is a cash machine from about r25.
- Why it matters: the classic regrow farm; it undermines the Ore Extractor payback table and the G4 balance runs. Fixing it later needs a new unit column and a snapshot bump, which is cheaper now.
- Fix direction: decide explicitly. If not wanted: add a per-unit "lowest layer already paid" watermark (depth or type index) and pay only for pops below it; children inherit it. If wanted as a BTD5 homage, write it down in PLAN §1.3 so the balance runner models it.
- Owner: opus

### F7 [minor] An Ore Extractor placed mid-round is paid the whole round
- Where: src/sim/behaviors/economy.ts:57 (`init` starts `paid: 0`), :75 (`onRoundEnd` pays every payout still owed)
- Problem: `onRoundEnd` makes up all payouts not yet made, which is right for short rounds but also for a tower placed one second before the round ends. Buying during the last seconds of round N yields round N's full income; buying in the following build phase does not.
- Why it matters: a free round of income per extractor skews the P2-21 payback table (8.9 rounds at base) and rewards a timing trick.
- Fix direction: a tower placed (or first initialised) during a round should owe only the payouts whose interval still fits the remaining time, or simply none until its first `onRoundStart` (state flag `armed`, set in `onRoundStart`, default true only when placed in the build phase). Add a test next to "a short round still pays in full".
- Owner: opus

### F8 [minor] Drone and sizing nits
- Where: src/sim/behaviors/drone.ts:162-169 (hunt lock), :254 (idle clamp), src/sim/variants.ts:218 (`pierceBound`)
- Problem: (a) the hunt lock is kept by id and leash distance only; a locked unit that becomes untargetable (regrew into an immune layer, lost camo coverage when a Command Relay is sold) is still chased until it leaves range. `ctx.isTargetable` exists now. (b) Staggered reloads last only until the first idle: every idle drone clamps to `cd = 0`, so after any gap all drones fire on the same tick and stay in lockstep. (c) `pierceBound` takes the largest pierce from `projectile` behaviors only; a drone's projectile spec with the highest pierce is not buff-adjusted, so the hit ring can be undersized for it (fallback forgets the oldest id).
- Why it matters: small visible quirks on the anti-air tower; (c) is the G1 F4 carry-over not fully closed.
- Fix direction: (a) use `ctx.isTargetable(self, tgt, self.x, self.y, leash, def.projectile.damage)` for the lock. (b) clamp idle drones to `interval × k / n` modulo the interval instead of 0, or accept and delete the "staggered" claim from the header. (c) take the max over every interned spec (pass `specs` or scan `drone.projectile` too).
- Owner: opus

### F9 [minor] Test gaps around the findings above
- Where: tests/sim/p2-01-behaviors.test.ts:281, tests/sim/p2-01-buffs.test.ts:211-225, tests/sim/p2-02-rounds.test.ts:175
- Problem: the Refractor test only asserts the carried ramp is `> 0.2` (any retain between 0.2 and 1 passes; it should pin about `retainOnKill × ramp at kill`, and that a beam finding no target next tick drops to 0). No snapshot test has a pending command or an active aura (F1 slipped through). No test covers two beams with one unit in range (intended: one beam fires, cross-boost 0). The freeplay test encodes the F3 cliff.
- Why it matters: the acceptance criteria for deliverable 5 (Refractor = keep X%) and for restore equivalence are not actually proven.
- Fix direction: tighten the Refractor assertion to a computed value, add the two-beams-one-unit case, add the F1 regression test (with the F1 fix), re-pin the freeplay case after F3.
- Owner: sonnet (after the F1 and F3 fixes land)

## Additivity (frozen contracts)
No breaking change found. schemas.ts: seven new behavior kinds appended to the union, `line` area, `laneAlternation` (defaulted), `rules.roundgen` (optional), doc-only edits to `homing`/`onHit`. Patch format, commands and existing events unchanged; `bossDamaged` gained `unitType`/`belowHp`, new events `towerFx`/`towerCash`. `BehaviorContext` gained members and optional `findTarget` parameters; `BehaviorModule` unchanged. World read API gained `statusMask`, `drones`, `droneVisualKeys`. UI port gained `useAbility(x?, y?)`, `beginAbilityTarget`, `collect`, `canCollect`/`collectable`, `aiming?`, and the `'$'|'%'` units. SNAPSHOT_VERSION 3 → 4 (required `regen` column) is the one format break; acceptable because no saves ship before Phase 3, but it needs the `src/meta/` migration note when saves land. The golden hash re-pins are justified (shape/content hash only; pops, leaks, cash and ticks unchanged).

## The 7 P2-01 decisions and the strike-helpers decision
1. Statuses belong to the unit id: confirmed for burn; change for freeze/stun/slow/vulnerable per F2.
2. Freeze pops via `burst` damage, frozen units not immune: confirmed.
3. Aura scope `range` = source loadout range: confirmed.
4. `buffTowers` picks at activation, re-use refreshes to max(left, duration): confirmed. (After an upgrade the buff object differs, so a re-use adds a second entry; the shared stackKey keeps it from stacking. Fine.)
5. Precomputed variants, max 6 mods per tower type: confirmed. `applyPathMods` is lenient on missing paths, so kind swaps are safe; variants are not re-parsed, so integer fields need `add`, never a fractional `mul`.
6. Ability `strike`/`applyStatus` areas run in the world: confirmed, with the geometry clean-up in F5.
7. `trackHazard` still `notImplemented`: accepted as a deferral; Spike Strip needs a card before support drops ship.
- Strike helpers not used by ability strikes: confirmed (same reasoning as 6).

## Notes for the Sonnet tower cards (safe for tower data: yes-with-notes)
- All towers: statuses, projectile specs and buffs must be literal objects in the tower data (interned at compile time). Integer fields (`pierce`, `count`, `jumps`, `beams`) change with `set`/`add` only. An `addBehavior` ability's behavior id must not collide with the tower's own, and tier patches do not reach it. Keep descriptions qualitative.
- Scatter Node: fully expressible. Ring = `projectile` with `count` + `spreadDeg: 360`; Wide Burst `set count`; Plasma Ring `set …damage.type`; Incendiary `append` a burn to `projectile.onHit` (no stackKey); Maelstrom = `addBehavior`.
- Rail Sniper: build the attack as `chain` with `jumps: 0`, `jumpRadius: 0` (hitscan on the chosen target), not as a fast projectile. Full Metal = amount 2 + `bypassImmunity: ['kinetic']`; Deadeye `vsBoss: 2`; Supply Drop `grantCash`; Overwatch = aura `scope: 'global'`, `towerIds: [own id]`, `includeSelf: true`. Leave Burst Fire as a rate change with a TODO until F4.3 is decided.
- Missile Battery: Fragmentation = `bypassImmunity: ['blast']` on the main damage (and on `splash.damage` if set). Stun Charge = `onHit` stun with `appliesTo: 'boss'` (direct hit only). Bunker Buster = `strike` on `strongest`, `bossOnly`; it reaches only bosses inside the tower's range. Do not build Cluster Payload or Shockwave beyond a placeholder tier until F4.1/F4.2 are decided.
- Cryo Emitter: copy the example. Keep freeze `duration` below `interval` at every tier combination (re-application refreshes, so longer means a permanent freeze). Shatter's `vulnerable` duration is a separate number that A1 does not scale: set it to the longest freeze reachable with B4 (A2 cap). Absolute Zero needs `bossSlowFactor` and its own `stackKey`. First-pass numbers only until F2 lands.
- Arc Coil: copy the example. Overcharge Grid aura `priority` = tier and `categories: ['attack']`; Command Relay is a second aura with its own stackKey and `includeSelf: true`; Tempest uses `requiresCamoDetection: true`.
- Laser Lance: copy the example. Beams never share a unit, so Split Beam and Prism Array add nothing against a lone boss (cross-boost needs other locked beams): word the descriptions as multi-target upgrades. Solar Lance needs `overdriveMul` set in the same tier as the ability.
