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
 *                     application (tick step 1). Each module documents the signals it handles
 *                     and ignores the rest.
 *
 * ── Rules for implementers (Fable checks these at G2a) ───────────────────────────────────────
 *  1. `update` and the round hooks MUST NOT ALLOCATE: no object/array literals, closures,
 *     spread, `map/filter`, string building. Use `ctx` scratch buffers and mutate `state`.
 *  2. Read every number from `def` (the EFFECTIVE def for the tower's tiers; frozen, never
 *     mutate it) or from `self.loadout`, and pass the generic stats through the buff helpers in
 *     `../buffs.ts` with `self.buffs` (range, rate, damage, pierce; camo is applied by ctx
 *     queries). No tuning constants in module code.
 *  3. `state` must be plain JSON data (numbers, booleans, strings, nested plain objects/arrays).
 *     Refer to units by `unitId` (stable), never by `UnitRef` (an index valid for one tick).
 *  4. Randomness only via `ctx.rng`. Time only via `ctx.tick` / `ctx.dt` (fixed 1/60 s).
 *  5. Affect the world only through `ctx` methods (`ctx.units` is a read-only view). Every ctx
 *     call that fires, damages, applies a status or pays cash marks the tower USED, which ends
 *     its full-refund undo window (G0 F4).
 *  6. Timers: count down in seconds with `state.cooldown -= ctx.dt` and fire while
 *     `state.cooldown <= 0` (`+= interval`), so fire rate is exact at any interval.
 *
 * ── Damage pipeline (owned by the world, Phase 1) ───────────────────────────────────────────
 *  `ctx.damageUnit` / projectile hits apply, in order: immunity check (minus `bypassImmunity`,
 *  minus `vulnerable.removeImmunity`), × scale, + vulnerable bonusDamage, × vsBoss / vsFlying,
 *  fortified handling, then layer popping with overkill carried into children, cash and events.
 *  Pops transform the unit IN PLACE (first child keeps id and index); extra children are
 *  appended; a destroyed unit is only marked dead. So every `UnitRef` obtained this tick stays
 *  valid (points at the same unit id or at a dead slot) until the world compacts at the end of
 *  the tick, and query-then-damage loops are safe:
 *      const n = ctx.queryRadius(self, x, y, r, dmg, scratch);
 *      for (let i = 0; i < n; i++) ctx.damageUnit(self, scratch[i]!, dmg, 1);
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
  readonly tiers: readonly [number, number];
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
   * Read-only unit data (struct-of-arrays). Use `units.count`, `units.x[ref]`, `units.id[ref]`…
   * Skip slots where `units.alive[ref] === 0`.
   */
  readonly units: UnitView;

  /**
   * Best target within `range` of (x, y) by `mode`, or NO_UNIT.
   * first = least distance left to the Core; last = most; strong = most RBE left (tie → first);
   * close = nearest to (x, y). Remaining ties break by lowest unitId. Range is measured to the
   * unit's edge (range + unit size).
   */
  findTarget(
    self: TowerSelf,
    x: number,
    y: number,
    range: number,
    mode: TargetingMode,
    damage: DamageSpec | null,
  ): UnitRef;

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
   * Spawn a pooled projectile (pierce, hit tracking and collision are handled by the world).
   * (dirX, dirY) must be normalized. `homingUnitId` = -1 for none. Emits `projectileFired`.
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
   * Instant hit (hitscan, chain, beam, aoe) through the full damage pipeline. `scale` multiplies
   * `damage.amount` for this hit only (Laser Lance ramp, Prism boost) so the shared def is never
   * mutated; pass 1 otherwise. Returns the number of layers popped (0 if none or immune).
   * The unit was destroyed by this hit iff `!ctx.isAlive(ref)` afterwards (equivalently
   * `ctx.resolveUnit(id) === NO_UNIT`): Refractor's "on kill" check.
   */
  damageUnit(self: TowerSelf, ref: UnitRef, damage: DamageSpec, scale: number): number;

  /** Apply a status (freeze, slow, stun, burn, vulnerable) with the stacking rule. */
  applyStatus(self: TowerSelf, ref: UnitRef, status: StatusApplication): void;

  /** Economy towers: pay cash now (`cashChanged` reason `economy`, `towerId` = self.id). */
  grantCash(self: TowerSelf, amount: number): void;
}

/**
 * A behavior implementation for one `kind`. `S` is the module's own state shape.
 * Only `kind` and `init` are required; a pure aura, for example, needs no `update`.
 */
export interface BehaviorModule<
  K extends BehaviorKind = BehaviorKind,
  S extends BehaviorState = BehaviorState,
> {
  readonly kind: K;
  /** Fresh state when the behavior appears on a tower. May allocate. */
  init(def: BehaviorDefOf<K>, self: TowerSelf): S;
  /** Every tick while the game is running. MUST NOT allocate. */
  update?(def: BehaviorDefOf<K>, state: S, self: TowerSelf, ctx: BehaviorContext): void;
  /** The effective def changed (upgrade or buff). Return the state to keep (may be `state`). */
  onDefChanged?(prev: BehaviorDefOf<K>, next: BehaviorDefOf<K>, state: S, self: TowerSelf): S;
  onRoundStart?(def: BehaviorDefOf<K>, state: S, self: TowerSelf, ctx: BehaviorContext): void;
  onRoundEnd?(def: BehaviorDefOf<K>, state: S, self: TowerSelf, ctx: BehaviorContext): void;
  /**
   * A signal for this behavior (see Lifecycle). Unknown signals must be ignored. Should not
   * allocate. `value` defaults to 0.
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
