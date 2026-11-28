# G2a-fix-opus: G2a findings F1–F8 + F4 primitives + Sandbox commands
- **Tier:** opus-engineer · **Gate:** G2a delta
- **Owns:** src/sim/**, src/data/schemas.ts, src/data/rules.ts, src/data/roundgen.ts, src/data/examples/**, tests/sim/** (except tests/sim/p2-2[5-9]-*, p2-30-*), src/game/ui/sandbox/sandboxBackend.ts + simPort.ts (to wire the sandbox commands)
- **Parallel:** six Sonnet tower builders (src/data/towers/*) and an FX render builder (src/game/views/**). Don't touch their paths.

Fix per docs/reviews/G2a.md:
- **F1:** call `stepBuffs()` at the end of `restore()`, plus a regression test with a pending command and an active aura.
- **F2:** extra children inherit freeze/stun/slow/vulnerable (not burn), and `burst` covers the children it spawned.
- **F3:** freeplay HP scaling must not double 1-HP layers. Use a fractional HP accumulator, or scale only layers above 1 HP, or round-half-up on the aggregate. Your call; document it. Pop cash must stay integer: accumulate fractional income and credit whole dollars. Fix the test that pins the cliff.
- **F5:** one area-strike geometry and order. Route everything through one helper; delete the dead one.
- **F6 (orchestrator decision):** regrown layers pay **no** pop cash. If that needs a unit column and a snapshot bump, do it.
- **F7 (orchestrator decision):** an Ore Extractor placed mid-round is paid pro-rata for the remaining fraction of the round.
- **F8:** the drone hunt re-checks `isTargetable`; restore the reload stagger after idle; `pierceBound` includes drone specs.
- **F4 (orchestrator decisions; all additive):**
  1. **Splash `onHit`:** an optional `splash.onHit` (statuses applied to splash victims) → Missile B4 Shockwave.
  2. **Sub-munitions:** an optional `projectile.onExpire` / `onImpact` `spawn` of N child projectile specs (radial spread, a count; interned at compile) → Missile A2 Cluster Payload.
  3. **Volley:** optional `projectile.volley { shots, spacing }` that fires shots over `spacing` seconds within one interval → Sniper B2 Burst Fire.
  4. **Document hitscan:** a reference example `rail-hitscan.ts` (chain jumps 0) plus a "how to make hitscan" doc block; note that Fragmentation = `bypassImmunity: ['blast']`.
  - Each gets a reference example + doc block + tests.
- **Sandbox commands** (docs/requests.md "Sandbox sim commands"): `sandboxSpawn { unitType, modifiers, lane }` and `sandboxSkipToRound { round }`, valid only when mode is sandbox (reject otherwise). Replace the stub backend in `src/game/ui/sandbox/sandboxBackend.ts` with a real one via the port.

`npm run check` and `npm run build` green; perf unchanged. Changelog with an F#→change→test mapping and an "examples added" list. Commit on `g2a/opus`.

## Contracts touched (all additive; flag for the G2a delta review)
- **schemas.ts**
  - `ProjectileSpec.splash.onHit` (statuses, default `[]`).
  - `ProjectileSpec.onImpact` / `onExpire`: a `Submunition` `{ count, spreadDeg = 360, projectile: SubProjectileSpec }`. New exported `SubProjectileSpecSchema`, `SubmunitionSchema`, `VolleySchema`, and types `SubProjectileSpec`, `Submunition`, `Volley`. A sub-munition is every projectile field except `onImpact`/`onExpire` (one level deep).
  - `volley { shots ≥ 2, spacing }` (optional) on the `projectile` and `chain` behaviors. `validateAll` (src/data/validate.ts `checkLoadout`, 9 lines) rejects (shots − 1) × spacing ≥ interval at any tier.
  - Doc-only: hitscan (`chain` jumps 0), Fragmentation, `rules.freeplay` scaling (F3), economy mid-round (F7).
- **commands.ts**: `sandboxSpawn { unitType, modifiers, lane }` and `sandboxSkipToRound { round }`. No new `RejectReason`: they use `invalidCommand`, `roundInProgress` and `noMoreRounds`.
- **behaviors/types.ts**: `BehaviorContext.roundTime` (readonly, seconds). `BehaviorModule` is unchanged.
- **Events**: none added and no fields changed. Sub-munitions emit no `projectileFired`.
- **World state / snapshot**
  - `WorldState.popCarry` (F3).
  - Unit column `regrown` on `UnitView` / `UnitStoreSnapshot` (F6).
  - Behavior state fields: projectile/chain `shotsLeft` / `shotTimer`, drone `idle[]`, economy `late`.
  - **SNAPSHOT_VERSION 4 → 5** (no saves ship before Phase 3; note it for the src/meta migration).
- **Behavior helpers (src/sim/behaviors)**
  - New: `applyToSpawned` (spawned.ts), `armVolley` / `volleyStep` (volley.ts).
  - **Removed `strikeCircle`** (it had no caller in src; F5 "delete the dead one").
- **StatusStore**: new `inherit(from, to, accept)` method.
- **Port**: `SimUiPort.sandboxSpawn` / `sandboxSkipToRound` (game-layer API, not `UiPort`), and `createSimSandboxBackend` + the `SandboxCommandPort` type.
- **Behavior changes, decided per the card (not shape changes)**
  - F2: extra children inherit freeze/stun/slow/vulnerable. Post-hit statuses reach a hit's spawned children in burst, chain, beam, rampBeam, projectile `onHit` and `splash.onHit`.
  - F3: 1-HP layers never scale with freeplay HP; pop cash is paid in whole dollars.
  - F6: regrown layers pay $0.
  - F7: an economy behavior that joins mid-round is paid pro-rata.
  - F8: the drone hunt lock uses `isTargetable`; the reload stagger restarts after idle.
  - Sandbox mode scales like freeplay past the final round.
