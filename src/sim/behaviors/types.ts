/**
 * THE BEHAVIOR MODULE INTERFACE. Frozen at G1. Only opus-engineers change this file.
 *
 * A tower is stats + a list of behaviors (composition, not inheritance). Each entry in a tower's
 * effective `loadout.behaviors` is a `BehaviorDef` (data, from `src/data/schemas.ts`) whose `kind`
 * selects a `BehaviorModule` (code, registered in `./registry.ts`). The module is stateless; all
 * per-instance memory lives in a `BehaviorState` the world stores, snapshots and restores.
 *
 * ── Lifecycle (driven by the world) ──────────────────────────────────────────────────────────
 *   placed          → state = init(def, self)
 *   every tick      → update(def, state, self, ctx)          (towers in ascending id order)
 *   upgraded/buffed → behaviors are matched by `id`:
 *                       same id + same kind → state = onDefChanged?.(prev, next, state) ?? state
 *                       new id              → init(...)
 *                       removed id          → state dropped
 *   round start/end → onRoundStart / onRoundEnd (economy payouts, interest, per-round resets)
 *   signal          → onSignal?(def, state, self, ctx, signal, value): a `signalBehavior` ability
 *                     effect (Solar Lance 'fill-ramp', Central Reserve 'withdraw') or the
 *                     `collectTower` command (signal `SIGNAL_COLLECT`). Runs during command
 *                     application (tick step 1). A module DECLARES the signals it handles in
 *                     `signals`; the world delivers only those (`collectTower` is accepted only
 *                     by towers with a behavior declaring SIGNAL_COLLECT, and `createWorld`
 *                     rejects a `signalBehavior` effect whose target doesn't declare its signal).
 *
 * ── Rules for implementers (Fable checks these at G2a) ───────────────────────────────────────
 *  1. `update` and the round hooks MUST NOT ALLOCATE: no object/array literals, closures,
 *     spread, `map/filter`, string building. Mutate `state`; for unit lists use the world-owned
 *     `ctx.scratch(slot, minLength)` buffers (e.g. `ctx.scratch(0, ctx.units.count)` as the
 *     `out` of `queryRadius`). Never keep a module-level buffer: the world owns, grows and
 *     reuses the scratch, so it is safe with several worlds (tests, the balance runner).
 *  2. Read every number from `def` (the EFFECTIVE def for the tower's tiers; frozen, never
 *     mutate it) or from `self.loadout`. No tuning constants in module code. Buffs (G0-delta D1):
 *     a behavior applies ONLY range and rate itself, through `../buffs.ts` with `self.buffs`
 *     (`buffedRange(...)`, `rateFactor(...)`, see rule 6). DAMAGE and PIERCE buffs are applied by
 *     the WORLD at the ctx boundary: pass the def's `ProjectileSpec` / `DamageSpec` unchanged;
 *     `fireProjectile` samples the buffs at fire time, `damageUnit` at call time and multiplies
 *     its `scale` on top, statuses (burn) use the value at application. Camo buffs are applied
 *     by the ctx queries.
 *  3. `state` must be plain JSON data (numbers, booleans, strings, nested plain objects/arrays).
 *     Refer to units by `unitId` (stable), never by `UnitRef` (an index valid for one tick).
 *  4. Randomness only via `ctx.rng`. Time only via `ctx.tick` / `ctx.dt` (fixed 1/60 s).
 *  5. Affect the world only through `ctx` methods (`ctx.units` is a read-only view). Every ctx
 *     call that fires, damages, applies a status or pays cash marks the tower USED, which ends
 *     its full-refund undo window (G0 F4).
 *  6. Timers (G0-delta D3/D4): scale ELAPSED time by the rate factor and never bank shots:
 *         const f = rateFactor(self.buffs);           // clamped to [0, MAX_RATE_FACTOR]
 *         if (f <= 0) return;                          // stopped: the timer does not run
 *         state.cooldown -= ctx.dt * f;
 *         if (state.cooldown > 0) return;
 *         const t = ctx.findTarget(...);
 *         if (t === NO_UNIT) { state.cooldown = 0; return; }   // idle: clamp, no banked burst
 *         while (state.cooldown <= 0) { fire(...); state.cooldown += def.interval; }
 *     Fire rate is exact at any interval, a buff acts on the current reload at once, and no
 *     Infinity can reach state. `src/sim/behaviors/projectile.ts` is the reference.
 *  7. Phase (D4): `update` runs every tick in EVERY phase (build too). Attack behaviors find
 *     nothing to shoot in the build phase and idle (rule 6). Anything that ACCRUES with time
 *     (income, interest, charge or ramp meters) must check `ctx.inRound` and accrue only while
 *     it is true, or do its accrual in `onRoundEnd`; otherwise idling between rounds pays.
 *
 * ── Damage pipeline (owned by the world; src/sim/world.ts `hitUnit`) ───────────────────────
 *  `ctx.damageUnit` / projectile hits apply, in order:
 *   1. amount = buffedDamage(damage.amount, self.buffs) × scale (projectiles: the amount sampled
 *      at fire time); + the unit's vulnerable bonusDamage (P2-01: once per hit, all sources)
 *   2. per LAYER: immunity check (the layer's immunities minus `bypassImmunity`, minus the
 *      unit's `vulnerable.removeImmunity`): an immune layer takes nothing and stops the hit;
 *      × vsBoss (boss layers) × vsFlying (flying units); × 2 on a fortified layer when
 *      `ignoreFortified` (its HP was doubled at spawn)
 *   3. if the result >= the layer's HP the layer POPS: cash (`rules.cashPerLayer`, aggregated),
 *      `layerPopped`, pop credit to the tower; children spawn and the OVERKILL carries into
 *      EVERY child: the leftover is converted back to raw damage (÷ this layer's multiplier) and
 *      step 2 runs again for each child. One hit can therefore pop several layers.
 *      Otherwise the HP is reduced (`bossDamaged` for bosses) and the hit ends.
 *  Pops transform the unit IN PLACE (the first child keeps id, index and distance); extra
 *  children are appended (spread by up to `rules.childSpread` along the lane) and, for a
 *  projectile, added to its hit list; a destroyed unit is only marked dead. So every `UnitRef`
 *  obtained this tick stays valid (points at the same unit id or at a dead slot) until the world
 *  compacts at the end of the tick, and query-then-damage loops are safe (a query taken BEFORE
 *  damaging never contains the children the damage spawns, which is the AoE pass's hit list):
 *      const buf = ctx.scratch(0, ctx.units.count);       // rule 1: world-owned, reused
 *      const n = ctx.queryRadius(self, x, y, r, dmg, buf);
 *      for (let i = 0; i < n; i++) ctx.damageUnit(self, buf[i]!, dmg, 1);
 */
import type {
  BehaviorDefOf,
  BehaviorKind,
  DamageSpec,
  ProjectileSpec,
  StatusApplication,
  TargetingMode,
  TowerLoadout,
} from '@data/schemas';
import type { TowerBuffs } from '../buffs';
import type { Rng } from '../rng';
import type { UnitView } from '../units';

/** Signal delivered by the `collectTower` command (manual collection on economy towers). */
export const SIGNAL_COLLECT = 'collect';

/** P2-01: `rampBeam` signal (Solar Lance): full ramp now; `value` = seconds of overdrive. */
export const SIGNAL_FILL_RAMP = 'fill-ramp';

/** P2-01: visual kinds of the `towerFx` event (see `BehaviorContext.fx`). P5-00: 'pull', 'cone'. */
export type TowerFxKind = 'burst' | 'chain' | 'beam' | 'ramp' | 'pull' | 'cone';

/**
 * Index of a unit in the unit store. Valid for the WHOLE current tick, even across kills
 * (removal is deferred to the end of the tick; see src/sim/units.ts). It may point at a slot
 * killed this tick: check `ctx.isAlive(ref)`. Never store it across ticks; store `unitId`.
 * -1 = none.
 */
export type UnitRef = number;
export const NO_UNIT: UnitRef = -1;

export type JsonValue =
  number | boolean | string | null | readonly JsonValue[] | { readonly [k: string]: JsonValue };

/** Per-instance behavior memory. Plain JSON so snapshots are trivial. */
export type BehaviorState = { [k: string]: JsonValue };

/** Read-only view of the tower that owns the behavior. */
export interface TowerSelf {
  readonly id: number;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly targeting: TargetingMode;
  /** P6-00: owned tier per upgrade path, length 2 or 3 (was a pair). */
  readonly tiers: readonly number[];
  /** Effective loadout for the tower's tiers (frozen). `range`, `camoDetection`, `targets`. */
  readonly loadout: TowerLoadout;
  /** Combined generic buffs currently applying (src/sim/buffs.ts). Neutral when unbuffed. */
  readonly buffs: Readonly<TowerBuffs>;
}

/**
 * The world API a behavior may use. One instance is reused for every call (no allocation).
 * Query methods skip dead units and honour the owner's `targets`, `camoDetection` (or a
 * `grantCamo` buff) and, when `damage` is given, unit immunities, so a behavior never "wastes" a
 * shot on a unit it cannot hurt.
 */
export interface BehaviorContext {
  /** Current tick number (0-based). */
  readonly tick: number;
  /** Seconds per tick (fixed 1/60). */
  readonly dt: number;
  /** The sim's seeded RNG. */
  readonly rng: Rng;
  /**
   * True during a round (phase 'round'); false in the build phase. Time-based accrual (income,
   * charge, ramp decay) must happen only while this is true (rule 7).
   */
  readonly inRound: boolean;
  /**
   * Read-only unit data (struct-of-arrays). Use `units.count`, `units.x[ref]`, `units.id[ref]`…
   * Skip slots where `units.alive[ref] === 0`.
   */
  readonly units: UnitView;

  /**
   * Best target within `range` of (x, y) by `mode`, or NO_UNIT.
   * first = least distance left to the Core; last = most; strong = most RBE left (tie → first);
   * close = nearest to (x, y). Remaining ties break by lowest unitId. Range is measured to the
   * unit's edge (range + unit size).
   * P2-01 (optional, additive): units whose id is in `exclude[0 .. excludeCount)` are skipped
   * (multi-beam: the other beams' targets; chain: units already hit), and so is every unit with
   * id >= `idBelow` when it is given (chain: the children the chain itself spawned; read
   * `ctx.nextUnitId` before the first hit).
   */
  findTarget(
    self: TowerSelf,
    x: number,
    y: number,
    range: number,
    mode: TargetingMode,
    damage: DamageSpec | null,
    exclude?: Int32Array | null,
    excludeCount?: number,
    idBelow?: number,
  ): UnitRef;

  // ── P2-01 additions ────────────────────────────────────────────────────────────────────────

  /**
   * The id the next spawned unit will get. Every unit with an id >= the value you read was
   * spawned after you read it (by your own hits, e.g. extra children). Pass it as `idBelow`.
   */
  readonly nextUnitId: number;

  /**
   * True if the unit at `ref` is alive and `findTarget` could pick it: domain, camo, immunity
   * (when `damage` is given) and within `range` of (x, y) measured to its edge. Lock-on behaviors
   * use it to decide whether to keep a lock.
   */
  isTargetable(
    self: TowerSelf,
    ref: UnitRef,
    x: number,
    y: number,
    range: number,
    damage: DamageSpec | null,
  ): boolean;

  /**
   * Every targetable unit whose hitbox the segment from (x, y) along (dirX, dirY) (normalized),
   * `length` px long, touches with half-width `width / 2` (distance to the segment <= width/2 +
   * unit size), written into `out` ORDERED ALONG THE LINE (nearest first; ties: store order).
   * Same filters as `queryRadius` (domain, camo, immunity when `damage` is given). Returns how
   * many were written (truncated to `out.length`).
   */
  queryLine(
    self: TowerSelf,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    length: number,
    width: number,
    damage: DamageSpec | null,
    out: Int32Array,
  ): number;

  /**
   * `pierce` after the tower's pierce buffs (rounded half up, minimum 1). The world owns the
   * pierce buff (rule 2); instant multi-hit behaviors (beam pierce, chain length, burst cap) ask
   * for it here instead of calling `buffedPierce` themselves.
   */
  buffedPierce(self: TowerSelf, pierce: number): number;

  /**
   * Visual-only: emit a `towerFx` event (lightning segment, beam, pulse ring). Never affects
   * the sim and does not mark the tower used. Payload meaning per `fx`:
   *   'burst'  (x0, y0) = centre, value = radius
   *   'chain'  one segment (x0, y0) → (x1, y1) per jump, value = jump index (0 = from the tower),
   *            unitId = the unit hit
   *   'beam'   the line (x0, y0) → (x1, y1), value = width
   *   'ramp'   once per tick per locked beam: tower → unit, value = ramp 0..1, unitId = target
   *   'pull'   P5-00: one gravity pulse, (x0, y0) = centre, value = radius
   *   'cone'   P5-00: one flame arc, (x0, y0) = apex, (x1, y1) = apex + aim × length,
   *            value = arc angle in degrees, unitId = the aimed-at unit
   * Renderers ignore kinds they don't know.
   */
  fx(
    self: TowerSelf,
    behaviorId: string,
    fx: TowerFxKind,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    value: number,
    unitId: number,
  ): void;
  // ── end P2-01 additions ────────────────────────────────────────────────────────────────────

  /**
   * G2a (additive): seconds of round time of the current round (ticks since `roundStarted` ×
   * dt). In the build phase, and inside `onRoundEnd`, it is the length of the round that just
   * ended; 0 before the first round. Ore Extractor pro-rata (F7) reads it.
   */
  readonly roundTime: number;

  /**
   * All targetable live units within `radius` of (x, y), written into `out` in STORE ORDER
   * (deterministic: survivors in spawn/append order, preserved by snapshot/restore). Returns how
   * many were written; when more units match than `out.length`, the first `out.length` in store
   * order are kept. Use `findTarget` when you need "best by mode".
   */
  queryRadius(
    self: TowerSelf,
    x: number,
    y: number,
    radius: number,
    damage: DamageSpec | null,
    out: Int32Array,
  ): number;

  /** Current-tick index of a LIVE unit by its stable id, or NO_UNIT if it's gone/destroyed. */
  resolveUnit(unitId: number): UnitRef;

  /** False once the unit at `ref` was destroyed this tick (or for NO_UNIT). */
  isAlive(ref: UnitRef): boolean;

  /** Remaining RBE (layers incl. children) of a unit; what it would cost in lives if it leaked. */
  rbeOf(ref: UnitRef): number;

  /**
   * Spawn a pooled projectile at (x, y) travelling along (dirX, dirY), which must be normalized.
   * `spec` must be a ProjectileSpec from the tower's def (the world interns every spec in the
   * content at compile time; any other object throws). The world samples the tower's damage and
   * pierce buffs NOW and stores the result on the projectile; it then moves it at `spec.speed`,
   * collides it (swept, so fast shots can't tunnel), runs each hit through the damage pipeline,
   * tracks hits so pierce never hits a unit twice, and expires it after `spec.lifetime` s or when
   * its pierce is used up. Collision honours immunities (an immune unit is passed through) and
   * the ground/air domain, which is the TOWER's `self.loadout.targets` (no per-behavior or
   * per-spec override), but NOT camo: camo only blocks targeting. Splash skips the unit hit
   * directly and the children that hit spawned.
   * `homingUnitId` (used only when `spec.homing`): the unit id to steer toward each tick. Once
   * the projectile has hit it, or it is gone, the projectile stops steering and flies straight
   * on with its remaining pierce (it never retargets). Emits `projectileFired`. Marks the tower
   * used.
   */
  fireProjectile(
    self: TowerSelf,
    behaviorId: string,
    spec: ProjectileSpec,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    homingUnitId: number,
  ): void;

  /**
   * Instant hit (hitscan, chain, beam, aoe) through the full damage pipeline. The world applies
   * the tower's damage buffs, then `scale` multiplies on top for this hit only (Laser Lance
   * ramp, Prism boost) so the shared def is never mutated; pass 1 otherwise. Returns the number
   * of layers popped, children included (0 if none or immune).
   * The unit was destroyed by this hit iff `!ctx.isAlive(ref)` afterwards (equivalently
   * `ctx.resolveUnit(id) === NO_UNIT`): Refractor's "on kill" check.
   */
  damageUnit(self: TowerSelf, ref: UnitRef, damage: DamageSpec, scale: number): number;

  /**
   * Apply a status (freeze, slow, stun, burn, vulnerable) with the stacking rule
   * (src/sim/status.ts has the full runtime semantics). `status` must be an object from the
   * tower's def (the world interns every status in the content at compile time; any other
   * object throws, like `fireProjectile`). Burn damage takes the tower's damage buffs NOW.
   * No-op on a dead unit or one the status doesn't apply to. Marks the tower used.
   */
  applyStatus(self: TowerSelf, ref: UnitRef, status: StatusApplication): void;

  /**
   * Set the tower's facing for rendering: (dirX, dirY) normalized, toward what it is shooting.
   * Stored on `TowerState.aimX/aimY`; the renderer turns it into an angle with Math.atan2 (the
   * sim never uses trig for facing). Does not mark the tower used.
   */
  aim(self: TowerSelf, dirX: number, dirY: number): void;

  /** Economy towers: pay cash now (`cashChanged` reason `economy`, `towerId` = self.id). */
  grantCash(self: TowerSelf, amount: number): void;

  /**
   * A world-owned scratch buffer of at least `minLength` entries (rule 1), for unit lists such
   * as the `out` of `queryRadius`. There are SCRATCH_SLOTS independent slots (0, 1, ...), so a
   * behavior can hold two lists at once (chain: candidates + already-hit). The contents are
   * unspecified on return and the buffer is valid until the next `scratch` call for the same
   * slot (any behavior, any tower), so fill and use it within one call. It grows (doubling) only
   * when `minLength` exceeds its size, which amortizes to no allocation per tick. Throws on a
   * slot outside [0, SCRATCH_SLOTS).
   */
  scratch(slot: number, minLength: number): Int32Array;

  // ── P5-00 additions (additive) ─────────────────────────────────────────────────────────────

  /**
   * Every targetable unit whose hitbox touches the arc from (x, y) centred on (dirX, dirY)
   * (normalized), `angle` degrees wide in total and `length` px long: its centre is inside the
   * wedge, or within its size of either edge. Written into `out` NEAREST FIRST (ties: store
   * order); same filters as `queryRadius`. Returns how many were written (truncated to
   * `out.length`). Inferno Projector (`cone` behavior).
   */
  queryCone(
    self: TowerSelf,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    angle: number,
    length: number,
    damage: DamageSpec | null,
    out: Int32Array,
  ): number;

  /**
   * Gravity Well: move the unit at `ref` BACK along its lane by `distance` px (× `bossMul` when
   * its current layer is a boss), clamped at the lane start, and make it immune to every pull
   * for `regrabCooldown` seconds of round time. Returns false (and does nothing) if the unit is
   * dead, phased or still immune; true when grabbed (even if the move was clamped to 0). Marks
   * the tower used. Grab-then-damage is safe (the ref stays valid).
   */
  pullUnit(
    self: TowerSelf,
    ref: UnitRef,
    distance: number,
    bossMul: number,
    regrabCooldown: number,
  ): boolean;
  // ── end P5-00 additions ────────────────────────────────────────────────────────────────────
}

/** Number of independent `ctx.scratch` slots. */
export const SCRATCH_SLOTS = 2;

/**
 * A behavior implementation for one `kind`. `S` is the module's own state shape.
 * Only `kind` and `init` are required; a pure aura, for example, needs no `update`.
 */
export interface BehaviorModule<
  K extends BehaviorKind = BehaviorKind,
  S extends BehaviorState = BehaviorState,
> {
  readonly kind: K;
  /**
   * Signals this module handles in `onSignal` (e.g. `[SIGNAL_COLLECT]`, `['fill-ramp']`). The
   * world delivers only these. Omit (or leave empty) for a module without `onSignal`.
   */
  readonly signals?: readonly string[];
  /** Fresh state when the behavior appears on a tower. May allocate. */
  init(def: BehaviorDefOf<K>, self: TowerSelf): S;
  /** Every tick while the game is running. MUST NOT allocate. */
  update?(def: BehaviorDefOf<K>, state: S, self: TowerSelf, ctx: BehaviorContext): void;
  /** The effective def changed (upgrade or buff). Return the state to keep (may be `state`). */
  onDefChanged?(prev: BehaviorDefOf<K>, next: BehaviorDefOf<K>, state: S, self: TowerSelf): S;
  onRoundStart?(def: BehaviorDefOf<K>, state: S, self: TowerSelf, ctx: BehaviorContext): void;
  onRoundEnd?(def: BehaviorDefOf<K>, state: S, self: TowerSelf, ctx: BehaviorContext): void;
  /**
   * A signal for this behavior (see Lifecycle). Called only for signals listed in `signals`.
   * Should not allocate. `value` defaults to 0.
   */
  onSignal?(
    def: BehaviorDefOf<K>,
    state: S,
    self: TowerSelf,
    ctx: BehaviorContext,
    signal: string,
    value: number,
  ): void;
}

/** Type-erased module as stored in the registry. */
export type AnyBehaviorModule = BehaviorModule<BehaviorKind, BehaviorState>;
