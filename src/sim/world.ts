/**
 * The simulation world: fixed-step tick, command queue, events, snapshot/restore.
 * Pure TypeScript: no Phaser, no DOM, no Math.random, no Date (enforced by lint + tsconfig.sim).
 *
 * Tick order (frozen at G1; documented so behaviors can rely on it):
 *   0. record previous positions (render interpolation); the spatial grid goes stale
 *   1. apply queued commands (FIFO) → `commandResult` events; ability effects and
 *      `onSignal` hooks run here
 *   2. auto-start the next round if due
 *   3. round phase only:
 *      a. spawn units due this tick
 *      b. match timers: ability cooldowns, timed-effect and buff durations (P2-01); expired
 *         timed effects end here
 *   4. recompute buffs / auras into each tower's `buffs` and switch loadout variants (P2-01
 *      `stepBuffs`; runs in every phase; see src/sim/buffs.ts for the order); P5-00: then
 *      `reveal` behaviors mark units in their radius revealed (and strip camo) (`stepReveal`)
 *   5. tower behaviors `update` (ascending tower id), then the `world.drones` view is rebuilt
 *   6. projectiles, every phase (fire order): homing re-aim, move, swept collision → damage
 *      pipeline, expiry
 *   7. round phase only: status ticks (burn damage, expiry; P2-01 src/sim/status.ts) and regen
 *      growth (P2-02 `stepRegen`), then units move (× the status speed factor × the freeplay
 *      speed scale); leaks cost lives; lives ≤ 0 → `gameLost`. P3-02: a unit crossing a track
 *      hazard takes its hit as it moves; then spent / expired hazards are removed.
 *      P5-00: between regen and movement `stepUnitExt` runs the unit extensions in store order
 *      (pull immunity countdown, shield recharge, phase timers, heal pulses, trail spawns);
 *      after movement `refreshPhased` recomputes the phased flag
 *   8. compact the unit store and the projectile pool (dead removed; survivors keep their order)
 *   9. round phase only: round end check → bonus cash, `roundEnded`, maybe `gameWon`
 *  10. aggregated pop `cashChanged`, `tick++`, flush events
 *
 * Build phase rule (frozen): ALL match timers pause in the build phase (ability cooldowns, buff
 * and timed-effect durations, status durations, regen). Behavior `update` still runs every tick;
 * attack timers idle at 0 with nothing to shoot, and time-based accrual must check
 * `ctx.inRound` (rule 7 in src/sim/behaviors/types.ts).
 *
 * Determinism: same content + config + seed + command stream (by tick) ⇒ identical snapshots.
 * The sim uses only + - * / and Math.sqrt/floor/round/ceil/abs/min/max/imul, which are exact
 * across JS engines. No Math.sin/cos/tan/atan2/pow/exp/log and no `**`: the fan spread uses the
 * arithmetic-only `sim/trig.ts`, and facing is an aim VECTOR (the renderer does atan2).
 *
 * ── Render read API (for src/game; P1-03) ────────────────────────────────────────────────────
 * The renderer reads the world BETWEEN ticks (after `tick()` returns) and never mutates it.
 * Everything below is zero-copy: typed-array columns indexed by slot, valid until the next tick.
 * Between ticks there are no dead slots, so every index in [0, count) is live.
 *
 *   world.units: UnitView            per unit slot i < units.count
 *     id[i]            stable unit id (key your sprite pool by it; never reused in a match)
 *     x[i], y[i]       position now;  prevX[i], prevY[i]  position at the end of the previous
 *                      tick (= spawn position for units spawned this tick).
 *                      Draw at prev + (cur - prev) × alpha, alpha = accumulator / DT ∈ [0, 1).
 *     type[i]          index into world.content.units → `.def` (visualKey, layerColor, size,
 *                      boss); changes IN PLACE when a layer pops (same id)
 *     lane[i]          index into world.content.lanes (`.id`, `.kind`)
 *     mods[i]          modifier bitmask: MOD_CAMO / MOD_REGEN / MOD_FLYING / MOD_FORTIFIED
 *                      (src/sim/masks.ts)
 *     hp[i], maxHp[i]  current layer HP (boss bars)
 *     alive[i]         always 1 between ticks
 *   world.projectiles: ProjectileView  per projectile slot i < projectiles.count
 *     id, x, y, prevX, prevY (same interpolation), dirX/dirY (sprite angle =
 *     Math.atan2(dirY, dirX)), visual[i] → world.projectileVisualKeys[visual[i]], tower[i]
 *   world.drones: DroneView (P2-02)    per drone i < drones.count: key[i] (stable sprite key),
 *     tower, x, y, prevX, prevY (same interpolation), dirX/dirY (heading), visual[i] →
 *     world.droneVisualKeys[visual[i]]. See src/sim/drones.ts.
 *   world.towerList()                  towers in ascending id; `.state` has x, y, type, tiers,
 *     targeting and aimX/aimY: the normalized facing (turret angle = Math.atan2(aimY, aimX);
 *     (0, -1) = never aimed yet). Facing snaps; tween it in the renderer if you like.
 *   world.statusMask[i]                P2-01: STATUS_* bits (src/sim/status.ts) of unit slot i
 *     (frozen / slowed / stunned / burning / vulnerable tints); same indexing as world.units
 *   world.state                        cash, lives, round, phase, speed, ...
 *   world.events                       `on(type, fn)` / `onAny(fn)`; payloads are pooled: copy
 *     what you keep. Visual triggers: unitSpawned, layerPopped (pop fx at x/y), unitRemoved,
 *     unitLeaked, projectileFired (muzzle flash), bossDamaged, towerPlaced/Upgraded/Sold,
 *     towerFx (P2-01: chain segments, beams, ramp beams each tick, pulse rings), ...
 * A unit or projectile that disappears between two ticks was removed: the events say why.
 *
 *   P3-02 additions:
 *   world.state.hazards                live track hazards (Spike Strips): x, y, dirX/dirY (lane
 *     direction: rotate the sprite to it), popsLeft, left; draw with
 *     `world.content.variants.hazards[h.spec].visualKey`. Events hazardPlaced / hazardRemoved.
 *   heroes                             entries of `towerList()` with `state.hero` set ({ level,
 *     xp }); `state.type` is the hero id (`world.content.heroes.get(type)` → visualKey,
 *     portraitKey). `towerPlaced` / `towerSold` fire for them too; `heroLeveled` on level ups.
 *   world.challenge                    the ChallengeDef being played, or null (banner text).
 *   events statusApplied / projectileImpact   audio and FX triggers (see src/sim/events.ts).
 *
 * ── Match config from the meta layer (P3-02; `WorldConfig`, for P3-01) ──────────────────────
 *   unlocks               { unlockAll, playerLevel, towerXp }: player level gates towers
 *                         (`unlockLevel`) and heroes; `towerXp[towerType]` gates upgrade tiers
 *                         (`xpRequired`); `unlockAll` skips both. Omitted = everything unlocked.
 *   research              owned research node ids (`content.research`), any order. Effects:
 *                         towerBuff, startCash, startLives, livesPerRound, roundBonus (see
 *                         `ResearchEffectSchema`). The world does NOT check `requires` or
 *                         points: the meta layer passes a legal set. Unknown id → throws.
 *   supportDropInventory  dropId → how many the player owns. Uses this match = min(owned,
 *                         `maxPerMatch`). `world.state.supportDropsUsed[dropId]` (and the
 *                         `supportDropUsed` events) say how many to take off the profile.
 *   hero                  the hero picked on the loadout screen: an id, null = "No hero",
 *                         omitted = any hero in the content (dev, tests, sandbox).
 *   challenge             a ChallengeDef id: mode becomes 'challenge' (passing another mode
 *                         throws), `difficultyId` must equal the challenge's difficulty (throws
 *                         otherwise), and its rules apply under `rules` (fields in `rules` win).
 *   Per-tower pops for tower XP: `towerList()[i].state.pops` (and `layerPopped.towerId`).
 *
 *   P5-56 live tower XP (src/sim/towerXp.ts): `unlocks.xpRates` (= `progression.towerXp`) turns
 *   on per-TYPE XP this match from pops and economy $ (`state.towerXpPops` / `towerXpCash`).
 *   `world.towerXp(type)` = start XP + `world.towerXpEarned(type)`; the `upgradeTower` gate uses
 *   it, and `towerUpgradeUnlocked` fires once per tier whose `xpRequired` it crosses (never with
 *   `unlockAll`). The meta layer pays `towerXpEarned` into the profile at the award.
 */
import { tierIndex, type Tiers } from '@data/patch';
import {
  RuleModifiersSchema,
  type AbilityDef,
  type BehaviorKind,
  type DamageSpec,
  type Effect,
  type GameContent,
  type ModifierKey,
  type ProjectileSpec,
  type RuleModifiers,
  type RuleModifiersInput,
  RoundDefSchema,
  type RoundDef,
  type StatusApplication,
  type Submunition,
  type TargetingMode,
  type TowerCategory,
  type TowerLoadout,
} from '@data/schemas';
import { createDefaultRegistry } from './behaviors';
// P3-02
import type { ChallengeDef, HeroDef } from '@data/schemas';
import { snapToTrack, type HazardState } from './hazards';
import {
  heroLevelFor,
  heroXpForCash,
  heroXpForRound,
  heroXpPrice,
  heroXpToNext,
  type HeroInstanceState,
} from './heroes';
// end P3-02
import { writeDrones, type DroneState } from './behaviors/drone'; // P2-02
import type { BehaviorRegistry } from './behaviors/registry';
import {
  NO_UNIT,
  SCRATCH_SLOTS,
  SIGNAL_COLLECT,
  type AnyBehaviorModule,
  type BehaviorContext,
  type BehaviorState,
  type TowerSelf,
  type UnitRef,
} from './behaviors/types';
import { OK, reject, type Command, type CommandResult } from './commands';
import {
  buffedDamage,
  buffedPierce,
  buffedRange,
  combineBuffs,
  neutralBuffs,
  type TowerBuffs,
} from './buffs';
import {
  compileContent,
  spawnTick,
  type CompiledContent,
  type CompiledTower,
  type RoundGenerator,
} from './content';
import { DT, GRID_CELL, SNAPSHOT_VERSION, secondsToTicks } from './constants';
import { isUndoSale, priceOf, roundBonus, sellValue } from './economy';
import { EventQueue, type CashReason, type LivesReason } from './events';
import { nextXpGate, towerXpFrom, type TowerXpRates } from './towerXp'; // P5-56
import {
  DAMAGE_BIT,
  INHERITED_MODS,
  MOD_CAMO,
  MOD_FLYING,
  MOD_FORTIFIED,
  MOD_REGEN,
  damageMask,
  modifierMask,
} from './masks';
import { DroneStore, type DroneView } from './drones'; // P2-02
import { buildRegenTable, buildSplitTable, regenParent } from './modifiers'; // P2-02, G5-D1
import { checkPlacement } from './placement';
import {
  HIT_AIR,
  HIT_GROUND,
  ProjectileStore,
  type ProjectileStoreSnapshot,
  type ProjectileView,
} from './projectiles';
import { Rng, type RngState } from './rng';
import { cosDeg, sinDeg } from './trig'; // G2a F4.2
import {
  groundLaneFor,
  lanePhase,
  pressuredCount,
  roundPressureFor,
  neutralScaling,
  roundScaling,
  usesLaneCursor,
  type RoundScaling,
} from './rounds'; // P2-02
import { SpatialGrid, sortIndices } from './spatial';
import type { UnitDef } from '@data/schemas'; // P5-00
import { UnitStore, type UnitStoreSnapshot, type UnitView } from './units';
import { canUpgrade, T5_TIER } from './upgrades'; // G6: T5_TIER
// P2-01
import { SUPPORTED_EFFECTS, pickPointTower, selectTowers } from './abilities';
import {
  buffWins,
  type AuraRecipientPreview,
  type BuffBreakdownEntry,
  type BuffEntryKind,
} from './buffs'; // P8-00: + query types
import { StatusStore, type StatusEntrySnapshot, type StatusHost, type StatusView } from './status';
import type { TowerFxKind } from './behaviors/types';
import type { LanePath } from './lanes';
import type { AreaSelector, Buff, TowerSelector } from '@data/schemas';
// end P2-01

/**
 * Match mode, fixed at creation. Freeplay is not a mode: it is `WorldState.freeplay`, entered
 * from a standard-mode win with `continueFreeplay` (G0 F6).
 */
export type GameMode = 'standard' | 'sandbox' | 'challenge';
export type GamePhase = 'build' | 'round' | 'won' | 'lost';

export interface Unlocks {
  /** Settings toggle "Unlock all": skips player-level and tower-XP gating. */
  unlockAll: boolean;
  playerLevel: number;
  towerXp: Readonly<Record<string, number>>;
  // P5-56
  /**
   * Tower-XP rates (`progression.towerXp`). Set = XP earned this match counts LIVE (upgrade gate,
   * `towerUpgradeUnlocked`). Omitted = no XP is earned in the sim (gates use `towerXp` only).
   */
  xpRates?: TowerXpRates;
  // end P5-56
}

export interface WorldConfig {
  /** Validated content (`validateAll` / `loadContent`). */
  content: GameContent;
  mapId: string;
  difficultyId: string;
  mode?: GameMode;
  /** Challenge / sandbox rule modifiers. */
  rules?: RuleModifiersInput;
  /** Omitted = everything unlocked (dev, tests, sandbox). The meta layer passes real values. */
  unlocks?: Partial<Unlocks>;
  /** Support drops the player owns (bought with Shards). Omitted = none. */
  supportDropInventory?: Readonly<Record<string, number>>;
  /** Behavior modules. Omitted = `createDefaultRegistry()`. */
  behaviors?: BehaviorRegistry;
  /**
   * By default `createWorld` throws if any behavior kind used by the content (any tower tier,
   * `addBehavior` effect or hero) has no module. Tests that don't exercise behaviors may set this
   * to let such kinds be inert.
   */
  allowMissingBehaviors?: boolean;
  /** Freeplay rounds past the authored round set (Phase 3). Omitted = no rounds past the set. */
  roundGenerator?: RoundGenerator;
  /**
   * P2-01: research node ids owned by the player (`content.research`). Their `towerBuff` effects
   * become permanent buffs (source -1) and `startCash` adds to the starting cash. A node with
   * P3-02: every effect kind runs (see the "Match config" section of the header).
   */
  research?: readonly string[];
  /**
   * P3-02: the hero picked for this match (loadout screen). An id = only that hero may be placed;
   * null = no hero; omitted = any hero in the content.
   */
  hero?: string | null;
  /**
   * P3-02: a `content.challenges` id. Sets mode 'challenge' and layers the challenge's rules
   * under `rules`. `difficultyId` must be the challenge's difficulty.
   */
  challenge?: string;
}

/**
 * P2-01: a timed ability effect on one tower (src/sim/abilities.ts). `buff` indexes
 * `content.variants.buffs` (-1 for `addBehavior`); `mod` is the loadout-variant mod index in the
 * target's type (-1 = none). `left` = seconds of round time left.
 */
export interface TimedEntry {
  target: number;
  source: number;
  buff: number;
  mod: number;
  left: number;
}

/** Recursive readonly, for the views the outside world gets of sim state. */
export type DeepReadonly<T> = T extends BehaviorState
  ? Readonly<T>
  : T extends (infer E)[]
    ? readonly DeepReadonly<E>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

/** Serialized behavior slot (parallel to the tower's effective `loadout.behaviors`). */
export interface BehaviorSlot {
  id: string;
  kind: BehaviorKind;
  state: BehaviorState;
}

/** Serializable tower instance. */
export interface TowerState {
  id: number;
  type: string;
  x: number;
  y: number;
  /**
   * P6-00: owned tier per upgrade path; length = the tower's path count (2 or 3), so 2-path
   * towers serialize exactly as before. Heroes keep [0, 0]. `restore` pads short arrays with 0.
   */
  tiers: number[];
  targeting: TargetingMode;
  /** Total cash paid (base + upgrades), for refunds. */
  spent: number;
  /** `epoch` when placed. Undo refund needs this epoch, the build phase and `!used`. */
  placedEpoch: number;
  /** Set on first shot, damage, status, cash generated or ability use; ends the undo window. */
  used: boolean;
  /** Layers popped by this tower (projectiles and instant hits; children of overkill count). */
  pops: number;
  /** Facing for rendering (normalized; see `ctx.aim`). (0, -1) until the tower first aims. */
  aimX: number;
  aimY: number;
  /** Seconds left, parallel to `loadout.abilities`. */
  abilityCooldowns: number[];
  behaviors: BehaviorSlot[];
  /**
   * P2-01: active loadout-variant mask (src/sim/variants.ts); the loadout is
   * `variants.towers[type].table[tierIndex][variant]`. Absent (old snapshots) = 0.
   */
  variant?: number;
  /**
   * P3-02: set only on a hero (`type` = the hero id; its loadout is
   * `variants.heroes[type].table[level - 1][variant]`, `tiers` stay [0, 0]). src/sim/heroes.ts.
   */
  hero?: HeroInstanceState;
}

/** All serializable match state except units and RNG (stored alongside in the snapshot). */
export interface WorldState {
  tick: number;
  phase: GamePhase;
  /** Last started round (0 before the first). */
  round: number;
  /** Increments on every round start and end (and on `continueFreeplay`); drives the sell undo. */
  epoch: number;
  /** Past the final round after `continueFreeplay`: no win, rounds may be generated. */
  freeplay: boolean;
  cash: number;
  lives: number;
  speed: number;
  autoStart: boolean;
  /** Tick at which the next round auto-starts, -1 if none scheduled. */
  autoStartTick: number;
  nextTowerId: number;
  nextUnitId: number;
  nextProjectileId: number;
  nextCommandSeq: number;
  /** Ticks since the current round started. */
  roundTick: number;
  /** Units spawned so far per group of the current round. */
  groupSpawned: number[];
  /**
   * G5-D1: round ticks this round's spawn schedule has been held by the live-unit soft cap
   * (`rules.liveUnitSoftCap`): group spawns run on `roundTick - spawnHold`. ABSENT while 0 (so
   * snapshots of a round that never hit the cap keep their exact shape); removed at round start.
   */
  spawnHold?: number;
  /** Round-robin cursor for `lane: 'auto'` ground spawns. */
  laneCursor: number;
  /** Ascending id order. */
  towers: TowerState[];
  supportDropsUsed: Record<string, number>;
  /** Towers placeable this match (challenge rules), null = all. */
  allowedTowers: string[] | null;
  heroPlaced: boolean;
  /** P2-01: timed buffs / added behaviors in application order. Absent in old snapshots = []. */
  timed: TimedEntry[];
  /**
   * G2a F3: fractional pop income not yet paid (freeplay `popIncomeMul` 0.5 = half a dollar per
   * pop). Pop cash accumulates here and only whole dollars reach `cash`, so cash stays integral.
   * Always in [0, 1).
   */
  popCarry: number;
  /** P3-02: live track hazards in laying order (src/sim/hazards.ts). Absent in old snapshots. */
  hazards: HazardState[];
  /** P3-02: next hazard id (never reused in a match). */
  nextHazardId: number;
  // P5-56
  /**
   * Layers popped this match per tower TYPE (heroes excluded; sold towers keep theirs). Tower-XP
   * source with `towerXpCash`. Absent in old snapshots (restore seeds it from the towers).
   */
  towerXpPops: Record<string, number>;
  /** Economy $ paid out this match per tower type (`towerCash` amounts > 0). */
  towerXpCash: Record<string, number>;
  // end P5-56
}

export interface QueuedCommand {
  seq: number;
  cmd: Command;
}

/** JSON-safe. `JSON.parse(JSON.stringify(s))` restores to an identical world. */
export interface WorldSnapshot {
  v: number;
  /** `CompiledContent.contentHash`: restore refuses a snapshot taken against other content. */
  contentHash: string;
  seed: number;
  mapId: string;
  difficultyId: string;
  mode: GameMode;
  state: WorldState;
  rng: RngState;
  units: UnitStoreSnapshot;
  projectiles: ProjectileStoreSnapshot;
  pending: QueuedCommand[];
  /** P2-01: unit statuses (absent in old snapshots = none). */
  statuses?: StatusEntrySnapshot[];
}

/** P2-01: one reusable entry of a tower's active-buff list. */
interface BuffSlot {
  sourceId: number;
  buff: Buff;
}

/** G8 F5: one 32-bit mixing step of `World.buffKeyOf` (murmur-style finaliser). */
function keyMix(h: number, v: number): number {
  let x = Math.imul(h ^ (v | 0), 0x9e3779b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  return (x ^ (x >>> 13)) | 0;
}

/** Mixes a buff stat (micro-units; absent = `none`) into `h`. */
const statMix = (h: number, v: number | undefined, none: number): number =>
  keyMix(h, Math.round((v ?? none) * 1e6));

/** G8 F5: allocation-free hash of a buff's content (identity across object swaps). */
function buffContentHash(b: Buff): number {
  let h = 0x1b873593;
  const s = b.stackKey;
  for (let i = 0; i < s.length; i++) h = keyMix(h, s.charCodeAt(i));
  h = keyMix(h, b.priority);
  const { add, mul } = b;
  h = statMix(h, add.range, 0);
  h = statMix(h, add.rate, 0);
  h = statMix(h, add.damage, 0);
  h = statMix(h, add.pierce, 0);
  h = statMix(h, mul.range, 1);
  h = statMix(h, mul.rate, 1);
  h = statMix(h, mul.damage, 1);
  h = statMix(h, mul.pierce, 1);
  h = keyMix(h, b.grantCamo ? 1 : 0);
  return keyMix(h, b.pathMods ? 1 : 0);
}

/** Key for `internals(world)` in src/sim/testing.ts. */
export const WORLD_INTERNALS: unique symbol = Symbol('breachline.world.internals');

/**
 * Mutable access for tests, the sandbox tooling and the Phase 1 damage pipeline's tests. The
 * render layer must never use it (CLAUDE.md golden rule 3).
 */
export interface WorldInternals {
  readonly state: WorldState;
  readonly units: UnitStore;
  readonly projectiles: ProjectileStore;
  /** Pay pop cash (aggregated into one `cashChanged` per tick). Used by the damage pipeline. */
  creditPop(amount: number): void;
  /**
   * The mutable buff block of a tower (tests and sandbox). Tick step 4 (P2-01) rewrites it only
   * while the buff runtime has, or had last tick, at least one buff on that tower; otherwise
   * values written here persist.
   */
  buffs(towerId: number): TowerBuffs;
  /**
   * Spawn a unit as a round would (`unitSpawned`, parentId -1) at `distance` along a lane:
   * `lane` = index into `content.lanes`, default the first ground lane (air lane if flying).
   * Returns its unit id. Tests, perf benchmarks and sandbox tooling only.
   */
  spawn(
    unitType: string,
    distance: number,
    modifiers?: readonly ModifierKey[],
    lane?: number,
  ): number;
  /**
   * Run a hit through the damage pipeline as tower `towerId` would (-1 = no tower). `amount`
   * is final (buffs/scale already applied). Returns layers popped.
   */
  hit(ref: number, damage: DamageSpec, amount: number, towerId: number): number;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// P5-56
const bumpRec = (rec: Record<string, number>, key: string, n: number): void => {
  if (n > 0) rec[key] = (rec[key] ?? 0) + n;
};
// end P5-56

/** Live tower = serializable state + compiled def + effective loadout. Implements `TowerSelf`. */
class TowerRuntime implements TowerSelf {
  /** Recomputed by the buff step (P2-01 `stepBuffs`); not serialized (derived). */
  readonly buffs: TowerBuffs = neutralBuffs();
  // P2-01: reusable active-buff list (step 4), its length, and last tick's length
  readonly active: BuffSlot[] = [];
  /** Mod index per active entry (-1 none): pathMods buffs switch variants only if they win. */
  readonly activeMod: number[] = [];
  /** P8-00: kind per active entry (read-only queries; not used by the sim itself). */
  readonly activeKind: BuffEntryKind[] = [];
  /** P8-00: the timed entry behind each active entry (null for research / auras). */
  readonly activeTimed: (TimedEntry | null)[] = [];
  activeCount = 0;
  lastActive = 0;
  // end P2-01
  constructor(
    public state: TowerState,
    /** The tower type; null for a hero (P3-02: see `hero`). */
    public compiled: CompiledTower | null,
    public loadout: TowerLoadout,
    /** P3-02: the hero def when this instance is a hero, else null. */
    public readonly hero: HeroDef | null = null,
  ) {}
  get id(): number {
    return this.state.id;
  }
  get type(): string {
    return this.state.type;
  }
  get x(): number {
    return this.state.x;
  }
  get y(): number {
    return this.state.y;
  }
  get targeting(): TargetingMode {
    return this.state.targeting;
  }
  get tiers(): readonly number[] {
    return this.state.tiers; // P6-00: length 2 or 3
  }
  get footprint(): number {
    return this.hero ? this.hero.footprint : (this.compiled as CompiledTower).def.footprint;
  }
  get category(): TowerCategory | null {
    return this.hero ? null : (this.compiled as CompiledTower).def.category; // P3-02 heroes: none
  }
  /** P3-02: allowed targeting modes (tower or hero def). */
  get targetingModes(): readonly TargetingMode[] {
    return this.hero
      ? this.hero.targetingModes
      : (this.compiled as CompiledTower).def.targetingModes;
  }
}

export class World {
  readonly content: CompiledContent;
  readonly mode: GameMode;
  readonly ruleMods: RuleModifiers;
  readonly unlocks: Unlocks;
  /** P3-02: the challenge being played (`WorldConfig.challenge`), or null. */
  readonly challenge: ChallengeDef | null;
  readonly seed: number;
  readonly events = new EventQueue();

  /**
   * Truly private (G0-delta D6, an ES `#` field, not reachable even with a cast): only behaviors
   * (through `ctx.rng`) and the world itself draw from it. Snapshots carry its state.
   */
  readonly #rng: Rng;
  private s: WorldState;
  private readonly store = new UnitStore();
  /** Hit-list ring sized from the content (G1 F4). */
  private readonly proj: ProjectileStore;
  private readonly grid: SpatialGrid;
  /** Spatial candidates (grid cells + tail), then filtered in place. Sized to the unit store. */
  private near = new Int32Array(2048);
  /** Projectile collision candidates and their parameter along the travel segment. */
  private cand = new Int32Array(256);
  private candT = new Float64Array(256);
  /** `ctx.scratch` buffers (rule 1), one per slot; grown by doubling, never shrunk. */
  private readonly scratchBufs: Int32Array[] = [];
  private readonly registry: BehaviorRegistry;
  private readonly roundGenerator: RoundGenerator | null;
  /** RoundDef of the current/last started round (authored or generated). */
  private roundDef: RoundDef | null = null;
  /** Pop cash paid this tick, emitted as one `cashChanged` at the end of the tick. */
  private popCash = 0;
  /** Id created by the command being executed (for `commandResult.entityId`). */
  private createdId = -1;
  private readonly inventory: Readonly<Record<string, number>>;
  private towers: TowerRuntime[] = [];
  private pending: QueuedCommand[] = [];
  private readonly ctx: BehaviorContext;
  // P2-01
  private readonly status: StatusStore;
  private readonly statusHost: StatusHost;
  /** Permanent research buffs (source -1), in node order. */
  private readonly research: { selector: TowerSelector; buff: Buff }[] = [];
  // P3-02: summed research effects
  private researchLivesPerRound = 0;
  /** P4-03: lives regen (`livesPerRound`) never lifts lives above this (`rules.livesRegenCap`). */
  private livesRegenCeiling = Infinity;
  private researchRoundBonus = 0;
  // P5-58: Command research multipliers (products of every owned node)
  private researchHeroXpMul = 1;
  private researchCooldownMul = 1;
  private researchDropPowerMul = 1;
  // end P5-58
  /** Hero ids `placeHero` accepts this match (before `heroPlaced`, unlocks and rules). */
  private readonly heroPick: readonly string[];
  // end P3-02
  /** Units picked by an ability area (command time). */
  private areaBuf = new Int32Array(256);
  // end P2-01
  // P8-00: scratch for the read-only buff queries (a hypothetical tower and a reusable list)
  private readonly qGhost: {
    id: number;
    type: string;
    x: number;
    y: number;
    category: TowerCategory | null;
  } = { id: 0, type: '', x: 0, y: 0, category: null };
  private readonly qList: BuffSlot[] = [];
  private readonly qKind: BuffEntryKind[] = [];
  private qCount = 0;
  // end P8-00
  /** G2a F4.2: buffs for sub-munitions of a sold tower. */
  private readonly noBuffs: TowerBuffs = neutralBuffs();
  // G2a F2: status inheritance (one filter function, created once; reads the two fields)
  private inheritChild = 0;
  private inheritRemoved = 0;
  private readonly inheritAccept = (si: number): boolean => {
    const spec = this.content.variants.status.specs[si] as StatusApplication;
    return (
      spec.status !== 'burn' && this.statusApplies(spec, this.inheritChild, this.inheritRemoved)
    );
  };
  // ── P2-02 ──
  /** Freeplay scaling of the current round (derived from state; recomputed on round start/restore). */
  private readonly scaling: RoundScaling;
  /** `buildRegenTable(content.units)` (src/sim/modifiers.ts). */
  private readonly regenTable: Int32Array;
  // G5-D1
  /** `buildSplitTable(content.units)`: 1 = popping this type splits (heal can't grow into it). */
  private readonly splitTable: Uint8Array;
  /** `rules.liveUnitSoftCap`, 0 = no cap (see `overSoftCap`). */
  private readonly softCap: number;
  // end G5-D1
  /** Per unit type: full HP of every boss layer inside it (bossDamaged.belowHp). Per round. */
  private bossBelow: Float64Array;
  private readonly droneStore = new DroneStore();
  /** Drone visual keys (first-seen order over the content) and their indices. */
  private readonly droneKeys: string[] = [];
  private readonly droneKeyIndex = new Map<string, number>();
  // ── end P2-02 ──
  // P4-04: per-match lane phase ('unit' alternation) and the map's round pressure (rounds.ts)
  private readonly lanePhase: number;
  private readonly roundPressure: number;
  // end P4-04
  // ── P5-00: which extension features the content uses (fast paths skip the rest) ──
  private readonly hasShield: boolean;
  private readonly hasPhase: boolean;
  private readonly hasHeal: boolean;
  private readonly hasTrail: boolean;
  /** Any of the four unit features above. */
  private readonly extUnits: boolean;
  private readonly hasPull: boolean;
  private readonly hasReveal: boolean;
  /** Per unit type: the `spawnTrail.unit` type index, -1 none. */
  private readonly trailType: Int32Array;
  // ── end P5-00 ──

  constructor(config: WorldConfig, seed: number) {
    this.seed = seed >>> 0;
    // P3-02: challenge = mode 'challenge' + its rules under config.rules
    // (P5-58: resolved first, its match-level overrides shape the compiled difficulty)
    this.challenge = null;
    if (config.challenge !== undefined) {
      const ch = config.content.challenges.find((c) => c.id === config.challenge);
      if (!ch) throw new Error(`unknown challenge "${config.challenge}"`);
      if (ch.difficulty !== config.difficultyId) {
        throw new Error(
          `challenge "${ch.id}" is played on "${ch.difficulty}", not "${config.difficultyId}"`,
        );
      }
      if (config.mode !== undefined && config.mode !== 'challenge') {
        throw new Error(`challenge "${ch.id}" needs mode 'challenge', got '${config.mode}'`);
      }
      this.challenge = ch;
    }
    this.content = compileContent(
      config.content,
      config.mapId,
      config.difficultyId,
      this.challenge, // P5-58
    );
    // P4-04 (P5-58: a challenge with its own round set has no map round pressure)
    this.lanePhase = lanePhase(this.seed, this.content.groundLanes.length);
    this.roundPressure =
      this.challenge?.roundSet !== undefined
        ? 1
        : roundPressureFor(this.content.map, this.content.difficulty.id);
    // end P4-04
    this.mode = config.mode ?? (this.challenge ? 'challenge' : 'standard');
    this.ruleMods = RuleModifiersSchema.parse({
      ...this.content.difficulty.rules, // P5-58: difficulty rules (Breach) under the challenge's
      ...this.challenge?.rules,
      ...config.rules,
    });
    this.heroPick =
      config.hero === undefined
        ? [...this.content.heroes.keys()]
        : config.hero === null
          ? []
          : [config.hero];
    if (typeof config.hero === 'string' && !this.content.heroes.has(config.hero)) {
      throw new Error(`unknown hero "${config.hero}"`);
    }
    this.unlocks = {
      unlockAll: config.unlocks?.unlockAll ?? config.unlocks === undefined,
      playerLevel: config.unlocks?.playerLevel ?? 1,
      towerXp: config.unlocks?.towerXp ?? {},
      // P5-56
      ...(config.unlocks?.xpRates ? { xpRates: { ...config.unlocks.xpRates } } : {}),
    };
    this.inventory = config.supportDropInventory ?? {};
    this.registry = config.behaviors ?? createDefaultRegistry();
    this.roundGenerator = config.roundGenerator ?? null;
    if (!config.allowMissingBehaviors) this.checkModules();
    this.#rng = new Rng(this.seed);
    this.grid = new SpatialGrid(this.content.map.size.w, this.content.map.size.h, GRID_CELL);
    this.proj = new ProjectileStore(512, this.content.hitListCap);
    this.ctx = this.makeContext();
    // P2-01
    this.status = new StatusStore(this.content.variants.status);
    this.statusHost = {
      isAlive: (i) => this.store.isAlive(i),
      burn: (i, spec, amount, src) => {
        const credit = this.towerById(src);
        this.hitUnit(i, amount, spec.damage, credit ? src : -1, credit, -1);
      },
    };
    let researchCash = 0;
    let researchLives = 0;
    for (const id of config.research ?? []) {
      const node = config.content.research.find((r) => r.id === id);
      if (!node) throw new Error(`unknown research node "${id}"`);
      for (const e of node.effects) {
        switch (e.effect) {
          case 'towerBuff':
            this.research.push({ selector: e.selector, buff: e.buff });
            break;
          case 'startCash':
            researchCash += e.add;
            break;
          // P3-02
          case 'startLives':
            researchLives += e.add;
            break;
          case 'livesPerRound':
            this.researchLivesPerRound += e.add;
            break;
          case 'roundBonus':
            this.researchRoundBonus += e.add;
            break;
          // P5-58
          case 'heroXpMul':
            this.researchHeroXpMul *= e.mul;
            break;
          case 'abilityCooldownMul':
            this.researchCooldownMul *= e.mul;
            break;
          case 'supportDropPowerMul':
            this.researchDropPowerMul *= e.mul;
            break;
          // end P5-58
        }
      }
    }
    if (this.ruleMods.noLifeGain) {
      researchLives = 0;
      this.researchLivesPerRound = 0;
    }
    // end P2-01
    // P2-02
    this.scaling = neutralScaling(this.content.rules);
    this.regenTable = buildRegenTable(this.content.units);
    this.splitTable = buildSplitTable(this.content.units); // G5-D1
    this.softCap = this.content.rules.liveUnitSoftCap ?? 0; // G5-D1
    this.bossBelow = this.computeBossBelow();
    this.internDroneKeys();
    // P5-00
    const defs = this.content.units.map((u) => u.def);
    this.hasShield = defs.some((u) => u.shield !== undefined);
    this.hasPhase = defs.some((u) => u.phase !== undefined);
    this.hasHeal = defs.some((u) => u.healAura !== undefined);
    this.hasTrail = defs.some((u) => u.spawnTrail !== undefined);
    this.extUnits = this.hasShield || this.hasPhase || this.hasHeal || this.hasTrail;
    this.hasPull = this.usesKind('pull');
    this.hasReveal = this.usesKind('reveal');
    this.trailType = new Int32Array(defs.length).fill(-1);
    defs.forEach((u, t) => {
      if (u.spawnTrail) this.trailType[t] = this.content.unitIndex.get(u.spawnTrail.unit) ?? -1;
    });
    // end P5-00

    const d = this.content.difficulty;
    // P4-03: regen ceiling = the match's starting lives (same expression as `lives` below)
    if (this.content.rules.livesRegenCap === 'startLives')
      this.livesRegenCeiling = this.ruleMods.livesOverride ?? d.lives + researchLives;
    // end P4-03
    this.s = {
      tick: 0,
      phase: 'build',
      round: 0,
      epoch: 0,
      freeplay: false,
      cash: d.startCash + researchCash,
      lives: this.ruleMods.livesOverride ?? d.lives + researchLives, // P3-02 startLives
      speed: this.content.rules.speeds[0] ?? 1,
      autoStart: this.ruleMods.forceAutoStart,
      autoStartTick: -1,
      nextTowerId: 1,
      nextUnitId: 1,
      nextProjectileId: 1,
      nextCommandSeq: 1,
      roundTick: 0,
      groupSpawned: [],
      laneCursor: 0,
      towers: [],
      supportDropsUsed: {},
      allowedTowers: this.pickAllowedTowers(),
      heroPlaced: false,
      timed: [],
      popCarry: 0, // G2a F3
      hazards: [], // P3-02
      nextHazardId: 1,
      towerXpPops: {}, // P5-56
      towerXpCash: {},
    };
    this.refreshXpGates(); // P5-56
  }

  // P5-56 ── live tower XP ─────────────────────────────────────────────────────────────────

  /** Tower XP of `type` right now: the profile's start XP + XP earned this match. */
  towerXp(type: string): number {
    return (this.unlocks.towerXp[type] ?? 0) + this.towerXpEarned(type);
  }

  /** Tower XP `type` earned this match (0 without `unlocks.xpRates`). What the profile gains. */
  towerXpEarned(type: string): number {
    const r = this.unlocks.xpRates;
    if (!r) return 0;
    return towerXpFrom(this.s.towerXpPops[type] ?? 0, this.s.towerXpCash[type] ?? 0, r);
  }

  /** Next `xpRequired` above the live XP per type (derived; rebuilt on restore). */
  private readonly xpGate = new Map<string, number>();

  private refreshXpGates(): void {
    this.xpGate.clear();
    if (this.unlocks.unlockAll || !this.unlocks.xpRates) return; // no events, no checks
    for (const [type, ct] of this.content.towers)
      this.xpGate.set(type, nextXpGate(ct.def, this.towerXp(type)));
  }

  /** One pop / some economy $ by tower `t`. Heroes earn no tower XP. Hot path: no allocations. */
  private addTowerXp(t: TowerRuntime, pops: number, cash: number): void {
    if (!t.compiled) return;
    const type = t.state.type;
    if (pops > 0) this.s.towerXpPops[type] = (this.s.towerXpPops[type] ?? 0) + pops;
    if (cash > 0) this.s.towerXpCash[type] = (this.s.towerXpCash[type] ?? 0) + cash;
    const gate = this.xpGate.get(type);
    if (gate === undefined || gate === Infinity) return;
    const xp = this.towerXp(type);
    if (xp < gate) return;
    // crossed one or more gates: one event per (path, tier) in (previous gate, xp]
    const before = gate;
    const paths = t.compiled.def.paths;
    for (let p = 0; p < paths.length; p++) {
      const tiers = paths[p]!.tiers;
      for (let k = 0; k < tiers.length; k++) {
        const req = tiers[k]!.xpRequired;
        if (req < before || req > xp) continue;
        const e = this.events.push('towerUpgradeUnlocked');
        e.towerType = type;
        e.path = p as 0 | 1 | 2;
        e.tier = k + 1;
        e.name = tiers[k]!.name;
        e.xp = xp;
        e.xpRequired = req;
      }
    }
    this.xpGate.set(type, nextXpGate(t.compiled.def, xp));
  }
  // end P5-56

  // ── public API ───────────────────────────────────────────────────────────────────────────

  /** Read-only view of the match state. Mutate only through commands. */
  get state(): DeepReadonly<WorldState> {
    return this.s;
  }

  /** Read-only view of the units (render layer interpolates from it; see the header). */
  get units(): UnitView {
    return this.store;
  }

  /** Read-only view of the projectiles in flight (see the header). */
  get projectiles(): ProjectileView {
    return this.proj;
  }

  /** P2-01: STATUS_* bits per unit slot (src/sim/status.ts); index like `world.units`. */
  get statusMask(): StatusView['mask'] {
    return this.status.mask;
  }

  /** P2-02. Read-only view of every drone (render layer; see src/sim/drones.ts). */
  get drones(): DroneView {
    return this.droneStore;
  }

  /** P2-02. `DroneView.visual` → visual key (atlas frame). */
  get droneVisualKeys(): readonly string[] {
    return this.droneKeys;
  }

  /** `ProjectileView.visual` → visual key (atlas frame). */
  get projectileVisualKeys(): readonly string[] {
    return this.content.projectileVisualKeys;
  }

  /** P3-02: the Support Drops the player brought (`WorldConfig.supportDropInventory`). */
  get supportDropInventory(): Readonly<Record<string, number>> {
    return this.inventory;
  }

  /**
   * P3-02: hero ids this match may place (the `WorldConfig.hero` pick; empty with rule
   * `heroesDisabled`). Player-level locks and `state.heroPlaced` still apply (`check` it).
   */
  get heroChoices(): readonly string[] {
    return this.ruleMods.heroesDisabled ? [] : this.heroPick;
  }

  /**
   * P3-02: price of `buyHeroXp` for hero `towerId` now (the XP to its next level), or null (not
   * a hero, max level, no `rules.hero`). UI preview; the command re-checks it.
   */
  heroXpPrice(towerId: number): number | null {
    const t = this.findTower(towerId);
    if (!t?.hero || !t.state.hero) return null;
    const c = this.content;
    return heroXpPrice(t.hero, t.state.hero, c.rules, c.difficulty.priceMultiplier);
  }

  /** See `internals()` in src/sim/testing.ts. */
  [WORLD_INTERNALS](): WorldInternals {
    return {
      state: this.s,
      units: this.store,
      projectiles: this.proj,
      creditPop: (n) => this.creditPop(n),
      buffs: (id) => {
        const t = this.findTower(id);
        if (!t) throw new Error(`no tower ${id}`);
        return t.buffs;
      },
      spawn: (unitType, distance, modifiers = [], lane) => {
        const type = this.content.unitIndex.get(unitType);
        if (type === undefined) throw new Error(`unknown unit "${unitType}"`);
        const mods = modifierMask(modifiers);
        const c = this.content;
        const laneIdx = lane ?? (mods & MOD_FLYING ? c.airLane : (c.groundLanes[0] as number));
        const i = this.spawnUnit(
          type,
          type,
          laneIdx,
          distance,
          this.layerHp(type, mods),
          mods,
          -1,
          0,
        );
        return this.store.id[i] as number;
      },
      hit: (ref, damage, amount, towerId) =>
        this.hitUnit(ref, amount, damage, towerId, this.findTower(towerId) ?? null, -1),
    };
  }

  get time(): number {
    return this.s.tick * DT;
  }

  get isOver(): boolean {
    return this.s.phase === 'won' || this.s.phase === 'lost';
  }

  /** Hotfix 1.0.1: true while commands wait for the next tick (lets the game step once after
   *  a win so a queued `continueFreeplay` is applied even though the loop pauses on `isOver`). */
  get hasPendingCommands(): boolean {
    return this.pending.length > 0;
  }

  /** Queue a command for the start of the next tick. Returns its sequence number. */
  enqueue(cmd: Command): number {
    const seq = this.s.nextCommandSeq++;
    this.pending.push({ seq, cmd: clone(cmd) });
    return seq;
  }

  /** Validate a command against the current state without applying it. Pure. */
  check(cmd: Command): CommandResult {
    return this.validate(cmd);
  }

  /** Advance one fixed step (1/60 s). See the tick order in the header. */
  tick(): void {
    const s = this.s;
    this.store.savePrev(); // 0
    this.grid.invalidate();
    this.applyPending(); // 1
    if (!this.isOver) {
      if (s.phase === 'build' && s.autoStart && s.autoStartTick >= 0 && s.tick >= s.autoStartTick) {
        if (this.validate({ type: 'startRound' }).ok)
          this.startRound(); // 2
        else s.autoStartTick = -1;
      }
      if (s.phase === 'round') {
        this.stepSpawns(); // 3a
        this.stepTimers(); // 3b
      }
      this.stepBuffs(); // 4 (P2-01)
      if (this.hasReveal) this.stepReveal(); // 4 (P5-00: camo reveal / strip)
      this.stepBehaviors(); // 5
      this.refreshDrones(); // 5 (P2-02: render view of the drones)
      this.stepProjectiles(); // 6
      if (s.phase === 'round' && !this.isOver) {
        // 7. status ticks (P2-01) + regen (P2-02), then movement
        this.status.tick(DT, this.store.count, this.statusHost); // P2-01
        this.stepRegen(); // P2-02
        if (this.extUnits || this.hasPull) this.stepUnitExt(); // P5-00
        this.stepUnits();
        if (this.hasPhase && !this.isOver) this.refreshPhased(); // P5-00
        if (s.hazards.length > 0 && !this.isOver) this.sweepHazards(DT); // P3-02
        this.grid.invalidate();
      }
    }
    if (this.store.deadCount > 0) this.status.compact(this.store.alive, this.store.count); // P2-01
    this.store.compact(); // 8
    // P2-01: slots appended this tick start clean (G2a F2: inherited entries were written at
    // the pop, which synced those slots already)
    this.status.sync(this.store.count);
    this.proj.compact();
    this.grid.invalidate();
    if (s.phase === 'round') this.checkRoundEnd(); // 9
    this.flushPopCash(); // 10
    s.tick++;
    this.events.flush();
  }

  /** Read-only tower view by id (UI selection panel). */
  getTower(id: number): (TowerSelf & { readonly state: DeepReadonly<TowerState> }) | undefined {
    return this.towers.find((t) => t.state.id === id);
  }

  towerList(): readonly (TowerSelf & { readonly state: DeepReadonly<TowerState> })[] {
    return this.towers;
  }

  // ── P8-00: read-only buff queries (UI buff visibility; never mutate, golden hash unaffected) ─

  /**
   * The buffs APPLYING to tower `towerId` right now, with their sources. Reads the active list
   * tick step 4 (`stepBuffs`) built this tick and keeps exactly the entries that win their
   * stackKey contest (`buffWins`, the rule `combineBuffs` uses), so `combineBuffs(entries)` equals
   * the tower's `buffs`. Order: research, auras (by source id, then behavior order), timed (in
   * application order). Empty for an unknown id, and for a tower placed since the last tick
   * (its list is built on the next tick). `out` is cleared and reused when given.
   */
  buffBreakdown(towerId: number, out: BuffBreakdownEntry[] = []): BuffBreakdownEntry[] {
    out.length = 0;
    const t = this.findTower(towerId);
    if (!t) return out;
    const n = t.activeCount;
    for (let k = 0; k < n; k++) {
      if (!buffWins(t.active, n, k)) continue;
      const slot = t.active[k] as BuffSlot;
      const e = t.activeTimed[k] ?? null;
      out.push({
        sourceId: slot.sourceId,
        kind: t.activeKind[k] as BuffEntryKind,
        buff: slot.buff,
        remaining: e ? Math.max(0, e.left) : 0,
      });
    }
    return out;
  }

  /**
   * G8 F5: allocation-free change key of what `buffBreakdown(towerId)` returns, for the UI's
   * per-frame "did the selected tower's buffs change?" check. Mixes, per applied entry in order:
   * the source id, the kind, the buff's identity by content (stackKey characters, priority, every
   * add / mul value, grantCamo: a hero level-up or a pathMods variant that swaps the buff object
   * changes it; `pathMods` count only as present / absent) and the whole seconds left of timed entries (the HUD countdown), plus the count.
   * 32-bit multiplicative mixing, so unequal breakdowns collide only by hash chance (~2^-32).
   * Unknown tower → 0. Read-only; the sim never calls it.
   */
  buffKeyOf(towerId: number): number {
    const t = this.findTower(towerId);
    if (!t) return 0;
    const n = t.activeCount;
    let h = 0x2545f491;
    let applied = 0;
    for (let k = 0; k < n; k++) {
      if (!buffWins(t.active, n, k)) continue;
      applied++;
      const slot = t.active[k] as BuffSlot;
      const kind = t.activeKind[k] as BuffEntryKind;
      h = keyMix(h, slot.sourceId);
      h = keyMix(h, kind === 'research' ? 1 : kind === 'aura' ? 2 : 3);
      h = keyMix(h, buffContentHash(slot.buff));
      const e = t.activeTimed[k] ?? null;
      h = keyMix(h, e ? Math.ceil(Math.max(0, e.left)) : -1);
    }
    return keyMix(h, applied);
  }

  /**
   * Ids of the towers (and heroes) that tower `towerId`'s AURAS buff right now: at least one of
   * its aura buffs wins on them (a buff beaten by a stronger same-key aura is not counted). The
   * source itself is left out. Ascending id. `out` is cleared and reused when given.
   */
  auraRecipients(towerId: number, out: number[] = []): number[] {
    out.length = 0;
    const ts = this.towers;
    for (let i = 0; i < ts.length; i++) {
      const t = ts[i] as TowerRuntime;
      if (t.state.id === towerId) continue;
      const n = t.activeCount;
      for (let k = 0; k < n; k++) {
        if (
          t.activeKind[k] === 'aura' &&
          (t.active[k] as BuffSlot).sourceId === towerId &&
          buffWins(t.active, n, k)
        ) {
          out.push(t.state.id);
          break;
        }
      }
    }
    return out;
  }

  /**
   * The buffs a NEW tower (or hero) of `type` placed at (x, y) now, at T0 (hero: level 1), would
   * get: research, the auras of every tower whose selector would pick it, and its own `self` /
   * `includeSelf` auras, combined with the same stacking rule (`buffWins`; it would get the next
   * tower id, which decides same-priority ties). Timed buffs are left out: they never reach a
   * tower placed after they were cast. Doesn't check placement legality. Unknown type → empty.
   * O(research + towers × auras); scratch lists are reused, only `out` entries are allocated.
   */
  previewBuffsAt(
    type: string,
    x: number,
    y: number,
    out: BuffBreakdownEntry[] = [],
  ): BuffBreakdownEntry[] {
    out.length = 0;
    const gl = this.setGhost(type, x, y);
    if (!gl) return out;
    const g = this.qGhost;
    this.qCount = 0;
    for (let r = 0; r < this.research.length; r++) {
      const rb = this.research[r] as { selector: TowerSelector; buff: Buff };
      if (selectTowers(rb.selector, null, 0, g)) this.qPush(-1, rb.buff, 'research');
    }
    const ts = this.towers;
    for (let a = 0; a < ts.length; a++) {
      const src = ts[a] as TowerRuntime;
      const defs = src.loadout.behaviors;
      for (let b = 0; b < defs.length; b++) {
        const def = defs[b] as (typeof defs)[number];
        if (def.kind === 'aura' && selectTowers(def.selector, src, src.loadout.range, g))
          this.qPush(src.state.id, def.buff, 'aura');
      }
    }
    const own = gl.behaviors;
    for (let b = 0; b < own.length; b++) {
      const def = own[b] as (typeof own)[number];
      if (def.kind === 'aura' && selectTowers(def.selector, g, gl.range, g))
        this.qPush(g.id, def.buff, 'aura');
    }
    const n = this.qCount;
    for (let k = 0; k < n; k++) {
      if (!buffWins(this.qList, n, k)) continue;
      const slot = this.qList[k] as BuffSlot;
      out.push({
        sourceId: slot.sourceId,
        kind: this.qKind[k] as BuffEntryKind,
        buff: slot.buff,
        remaining: 0,
      });
    }
    return out;
  }

  /**
   * The towers a NEW support tower (or hero) of `type` at (x, y) would buff with its T0 auras
   * (hero: level 1), and the buffs that would apply on each: its aura buffs are added to each
   * tower's current list and kept only where they would win (`buffWins`). Towers it would cover
   * only with beaten buffs are left out. Ascending id; empty for a type without auras.
   */
  previewAuraRecipients(
    type: string,
    x: number,
    y: number,
    out: AuraRecipientPreview[] = [],
  ): AuraRecipientPreview[] {
    out.length = 0;
    const gl = this.setGhost(type, x, y);
    if (!gl) return out;
    const g = this.qGhost;
    const own = gl.behaviors;
    let hasAura = false;
    for (let b = 0; b < own.length && !hasAura; b++)
      hasAura = (own[b] as (typeof own)[number]).kind === 'aura';
    if (!hasAura) return out;
    const ts = this.towers;
    for (let i = 0; i < ts.length; i++) {
      const tgt = ts[i] as TowerRuntime;
      const n0 = tgt.activeCount;
      this.qCount = 0;
      for (let k = 0; k < n0; k++) {
        const slot = tgt.active[k] as BuffSlot;
        this.qPush(slot.sourceId, slot.buff, tgt.activeKind[k] as BuffEntryKind);
      }
      for (let b = 0; b < own.length; b++) {
        const def = own[b] as (typeof own)[number];
        if (def.kind === 'aura' && selectTowers(def.selector, g, gl.range, tgt))
          this.qPush(g.id, def.buff, 'aura');
      }
      const n = this.qCount;
      let rec: AuraRecipientPreview | null = null;
      for (let k = n0; k < n; k++) {
        if (!buffWins(this.qList, n, k)) continue;
        rec ??= { towerId: tgt.state.id, x: tgt.state.x, y: tgt.state.y, buffs: [] };
        rec.buffs.push({
          sourceId: g.id,
          kind: 'aura',
          buff: (this.qList[k] as BuffSlot).buff,
          remaining: 0,
        });
      }
      if (rec) out.push(rec);
    }
    return out;
  }

  /** P8-00: point the reusable ghost at a hypothetical new `type` at (x, y); its T0 loadout. */
  private setGhost(type: string, x: number, y: number): TowerLoadout | null {
    const g = this.qGhost;
    const compiled = this.towerDef(type);
    let l: TowerLoadout | null | undefined;
    if (compiled) {
      l = compiled.loadouts[0]; // all tiers 0 (tierIndex of zeros)
      g.category = compiled.def.category;
    } else {
      l = this.content.variants.heroes.get(type)?.table[0]?.[0];
      g.category = null; // heroes match no `categories` filter
    }
    if (!l) return null;
    g.id = this.s.nextTowerId; // the id it would get (same-priority tie-break)
    g.type = type;
    g.x = x;
    g.y = y;
    return l;
  }

  private qPush(sourceId: number, buff: Buff, kind: BuffEntryKind): void {
    const k = this.qCount++;
    const slot = this.qList[k];
    if (slot) {
      slot.sourceId = sourceId;
      slot.buff = buff;
    } else this.qList.push({ sourceId, buff });
    this.qKind[k] = kind;
  }

  snapshot(): WorldSnapshot {
    return {
      v: SNAPSHOT_VERSION,
      contentHash: this.content.contentHash,
      seed: this.seed,
      mapId: this.content.map.id,
      difficultyId: this.content.difficulty.id,
      mode: this.mode,
      state: clone(this.s),
      rng: this.#rng.getState(),
      units: this.store.snapshot(),
      projectiles: this.proj.snapshot(),
      pending: clone(this.pending),
      statuses: this.status.snapshot(this.store.id, this.store.count), // P2-01
    };
  }

  /** Replace this world's state with a snapshot taken from a world with the same config. */
  restore(snap: WorldSnapshot): void {
    if (snap.v !== SNAPSHOT_VERSION)
      throw new Error(`snapshot v${snap.v}, expected v${SNAPSHOT_VERSION}`);
    if (snap.mapId !== this.content.map.id || snap.difficultyId !== this.content.difficulty.id) {
      throw new Error('snapshot is for a different map/difficulty');
    }
    if (snap.mode !== this.mode) throw new Error('snapshot is for a different mode');
    if (snap.contentHash !== this.content.contentHash) {
      throw new Error('snapshot was taken with different game content');
    }
    this.s = clone(snap.state);
    this.s.timed ??= []; // P2-01: older snapshots
    this.s.popCarry ??= 0; // G2a F3
    this.#rng.setState(snap.rng);
    this.store.restore(snap.units);
    this.status.restore(snap.statuses ?? [], this.store.count, (id) => this.store.indexOf(id));
    this.proj.restore(snap.projectiles);
    this.grid.invalidate();
    this.pending = clone(snap.pending);
    this.events.clear();
    this.popCash = 0;
    this.s.hazards ??= []; // P3-02: older snapshots
    this.s.nextHazardId ??= 1;
    this.towers = this.s.towers.map((ts) => this.runtimeFor(ts)); // P3-02: heroes too
    // P5-56: pre-P5-56 snapshots have no per-type XP counters: seed pops from the standing
    // towers (sold towers' pops and economy $ before the save are not recoverable).
    if (!this.s.towerXpPops) {
      this.s.towerXpPops = {};
      for (const t of this.towers)
        if (t.compiled) bumpRec(this.s.towerXpPops, t.state.type, t.state.pops);
    }
    this.s.towerXpCash ??= {};
    this.refreshXpGates();
    // end P5-56
    this.roundDef = this.s.round > 0 ? this.roundFor(this.s.round) : null;
    this.updateScaling(); // P2-02
    // G2a F1: `TowerRuntime.buffs` is derived state (tick step 4), but the snapshot's pending
    // commands run in step 1 of the next tick, BEFORE step 4. Rebuild the buffs now so a queued
    // ability (strike damage, `strongest` range, grantCamo, burn amounts) sees the same buffs as
    // in the continuous world. Idempotent; the variant mask is serialized, so no loadout swaps.
    this.stepBuffs();
    this.refreshDrones(); // P2-02
  }

  // ── commands ─────────────────────────────────────────────────────────────────────────────

  private applyPending(): void {
    if (this.pending.length === 0) return;
    const batch = this.pending;
    this.pending = [];
    for (const { seq, cmd } of batch) {
      const r = this.validate(cmd);
      this.createdId = -1;
      if (r.ok) this.execute(cmd);
      const e = this.events.push('commandResult');
      e.seq = seq;
      e.command = cmd.type;
      e.ok = r.ok;
      e.reason = r.ok ? null : r.reason;
      e.entityId = this.createdId;
    }
  }

  private towerDef(type: string): CompiledTower | undefined {
    return this.content.towers.get(type);
  }

  private findTower(id: number): TowerRuntime | undefined {
    return this.towers.find((t) => t.state.id === id);
  }

  /**
   * P3-02: the loadout of a placed instance (tower: its tiers; hero: its level) with variant
   * `mask` active.
   */
  private instanceLoadout(ts: TowerState, mask: number): TowerLoadout {
    if (ts.hero) {
      const l = this.content.variants.heroes.get(ts.type)?.table[ts.hero.level - 1]?.[mask];
      if (!l) throw new Error(`illegal level ${ts.hero.level}/${mask} for hero ${ts.type}`);
      return l;
    }
    const compiled = this.towerDef(ts.type);
    if (!compiled) throw new Error(`unknown tower "${ts.type}"`);
    return this.loadoutFor(compiled, ts.tiers, mask);
  }

  /** P3-02: a runtime for a tower or hero state (restore, placement). */
  private runtimeFor(ts: TowerState): TowerRuntime {
    const mask = ts.variant ?? 0;
    if (ts.hero) {
      const hero = this.content.heroes.get(ts.type);
      if (!hero) throw new Error(`snapshot references unknown hero "${ts.type}"`);
      return new TowerRuntime(ts, null, this.instanceLoadout(ts, mask), hero);
    }
    const compiled = this.towerDef(ts.type);
    if (!compiled) throw new Error(`snapshot references unknown tower "${ts.type}"`);
    migrateTiers(ts, compiled.shape.length); // P6-00
    return new TowerRuntime(ts, compiled, this.loadoutFor(compiled, ts.tiers, mask));
  }

  /** Loadout for `tiers` with loadout-variant `mask` active (P2-01; 0 = plain tier loadout). */
  private loadoutFor(compiled: CompiledTower, tiers: Tiers, mask = 0): TowerLoadout {
    const l =
      mask === 0
        ? compiled.loadouts[tierIndex(tiers, compiled.tierBase)] // P6-00: per-tower radix
        : this.content.variants.towers.get(compiled.def.id)?.table[
            tierIndex(tiers, compiled.tierBase)
          ]?.[mask];
    if (!l) throw new Error(`illegal tiers [${tiers.join(',')}]/${mask} for ${compiled.def.id}`);
    return l;
  }

  private price(cost: number): number {
    return priceOf(cost, this.content.difficulty.priceMultiplier, this.content.rules);
  }

  private canAfford(price: number): boolean {
    return this.ruleMods.infiniteCash || this.s.cash >= price;
  }

  private effectsSupported(effects: readonly Effect[]): boolean {
    return effects.every((e) => SUPPORTED_EFFECTS.has(e.effect));
  }

  /** P3-02: a `trackHazard` effect needs its point on a ground lane (`offTrack`). */
  private hazardPointCheck(effects: readonly Effect[], x?: number, y?: number): CommandResult {
    if (!effects.some((e) => e.effect === 'trackHazard')) return OK;
    const c = this.content;
    if (!(Number.isFinite(x) && Number.isFinite(y))) return reject('targetRequired');
    return snapToTrack(c.lanes, c.groundLanes, x as number, y as number)
      ? OK
      : reject('invalidPlacement', 'offTrack');
  }

  /** P5-58: every `buffTowers` effect with scope `point` finds a tower near (x, y). */
  private pointTowersOk(
    effects: readonly Effect[],
    src: TowerRuntime | null,
    x?: number,
    y?: number,
  ): boolean {
    for (const e of effects) {
      if (e.effect !== 'buffTowers' || e.selector.scope !== 'point') continue;
      if (!pickPointTower(e.selector, src, this.towers, x ?? NaN, y ?? NaN)) return false;
    }
    return true;
  }

  // G6 begin
  /**
   * G6-fix-t5: true when `rules.maxT5PerType` OTHER towers of `t`'s type already own a Tier 5
   * (any path), so `t` may not buy one. Always false in sandbox mode or without the rule.
   * Command validation only (not a hot path); no allocation.
   */
  private t5LimitReached(t: TowerRuntime): boolean {
    const cap = this.content.rules.maxT5PerType;
    if (cap === undefined || this.mode === 'sandbox') return false;
    let n = 0;
    for (const o of this.towers) {
      if (o === t || o.state.hero || o.state.type !== t.state.type) continue;
      const tiers = o.state.tiers;
      for (let p = 0; p < tiers.length; p++)
        if ((tiers[p] ?? 0) >= T5_TIER) {
          n++;
          break;
        }
    }
    return n >= cap;
  }
  // G6 end

  private validate(cmd: Command): CommandResult {
    if (cmd.type === 'continueFreeplay') {
      return this.s.phase === 'won' && this.mode === 'standard' && !this.s.freeplay
        ? OK
        : reject('freeplayUnavailable');
    }
    if (this.isOver) return reject('gameOver');
    switch (cmd.type) {
      case 'placeTower': {
        const t = this.towerDef(cmd.towerType);
        if (!t) return reject('unknownTower');
        const def = t.def;
        if (!this.unlocks.unlockAll && def.unlockLevel > this.unlocks.playerLevel)
          return reject('towerLocked');
        if (this.s.allowedTowers && !this.s.allowedTowers.includes(def.id))
          return reject('towerLocked');
        if (this.ruleMods.bannedCategories.includes(def.category)) return reject('towerLocked');
        const issue = checkPlacement(
          this.content.map,
          this.content.lanes,
          this.towers,
          cmd.x,
          cmd.y,
          def.footprint,
          def.allowPadZones,
        );
        if (issue) return reject('invalidPlacement', issue);
        if (!this.canAfford(this.price(def.cost))) return reject('insufficientCash');
        return OK;
      }
      case 'upgradeTower': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        if (!t.compiled) return reject('invalidCommand'); // P3-02: heroes level up instead
        // P6-00: any path of this tower's shape (0..paths-1), crosspath rule
        if (!Number.isInteger(cmd.path) || cmd.path < 0 || cmd.path >= t.compiled.shape.length)
          return reject('invalidCommand');
        const c = canUpgrade(t.state.tiers, cmd.path, t.compiled.shape);
        if (!c.ok) return reject(c.reason);
        const up = t.compiled.def.paths[cmd.path]?.tiers[t.state.tiers[cmd.path] ?? 0]; // P6-00
        if (!up) return reject('maxTier');
        const xp = this.towerXp(t.state.type); // P5-56: live XP
        if (!this.unlocks.unlockAll && up.xpRequired > xp) return reject('upgradeLocked');
        // G6 begin: one T5 per tower type (rules.maxT5PerType; sandbox ignores it)
        if ((t.state.tiers[cmd.path] ?? 0) + 1 >= T5_TIER && this.t5LimitReached(t))
          return reject('tierLimit');
        // G6 end
        if (!this.canAfford(this.price(up.cost))) return reject('insufficientCash');
        return OK;
      }
      case 'sellTower': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        if (this.ruleMods.sellingDisabled) return reject('sellingDisabled');
        if (t.hero && !t.hero.sellable) return reject('sellingDisabled'); // P3-02
        return OK;
      }
      case 'setTargeting': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        if (!t.targetingModes.includes(cmd.mode))
          // P3-02: tower or hero
          return reject('invalidTargetingMode');
        return OK;
      }
      case 'useAbility': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        const i = t.loadout.abilities.findIndex((a) => a.id === cmd.abilityId);
        const ability = t.loadout.abilities[i];
        if (!ability) return reject('abilityNotFound');
        if ((t.state.abilityCooldowns[i] ?? 0) > 0) return reject('abilityOnCooldown');
        if (ability.targeting === 'point' && !(Number.isFinite(cmd.x) && Number.isFinite(cmd.y))) {
          return reject('targetRequired');
        }
        if (!this.effectsSupported(ability.effects)) return reject('notImplemented');
        // P5-58: a point-scope buff needs a tower near the point
        if (!this.pointTowersOk(ability.effects, t, cmd.x, cmd.y)) return reject('targetRequired');
        return this.hazardPointCheck(ability.effects, cmd.x, cmd.y); // P3-02
      }
      case 'startRound': {
        if (this.s.phase === 'round') return reject('roundInProgress');
        const next = this.s.round + 1;
        if (next > this.content.rounds.length && !this.roundGenerator)
          return reject('noMoreRounds');
        if (this.capped && next > this.content.difficulty.finalRound) return reject('noMoreRounds');
        return OK;
      }
      case 'setSpeed':
        return this.content.rules.speeds.includes(cmd.speed) ? OK : reject('invalidSpeed');
      case 'setAutoStart':
        if (typeof cmd.enabled !== 'boolean') return reject('invalidCommand');
        return this.ruleMods.forceAutoStart && !cmd.enabled ? reject('forcedByRules') : OK;
      case 'useSupportDrop': {
        const d = this.content.supportDrops.get(cmd.dropId);
        if (!d || this.ruleMods.supportDropsDisabled) return reject('supportDropUnavailable');
        if (this.mode === 'challenge' && !d.allowedInChallenges)
          return reject('supportDropUnavailable');
        const used = this.s.supportDropsUsed[d.id] ?? 0;
        if (used >= Math.min(d.maxPerMatch, this.inventory[d.id] ?? 0))
          return reject('supportDropUnavailable');
        if (d.targeting === 'point' && !(Number.isFinite(cmd.x) && Number.isFinite(cmd.y))) {
          return reject('targetRequired');
        }
        if (!this.effectsSupported(d.effects)) return reject('notImplemented');
        // P3-02: Zero Tolerance (noLifeGain) makes life drops useless, so they are unavailable
        if (this.ruleMods.noLifeGain && d.effects.some((e) => e.effect === 'grantLives'))
          return reject('supportDropUnavailable');
        if (!this.pointTowersOk(d.effects, null, cmd.x, cmd.y)) return reject('targetRequired'); // P5-58
        return this.hazardPointCheck(d.effects, cmd.x, cmd.y);
      }
      // P3-02
      case 'placeHero': {
        if (this.s.heroPlaced) return reject('heroAlreadyPlaced');
        const h = this.content.heroes.get(cmd.heroType);
        if (!h) return reject('unknownTower');
        if (!this.heroChoices.includes(h.id)) return reject('towerLocked');
        if (!this.unlocks.unlockAll && h.unlockLevel > this.unlocks.playerLevel)
          return reject('towerLocked');
        const issue = checkPlacement(
          this.content.map,
          this.content.lanes,
          this.towers,
          cmd.x,
          cmd.y,
          h.footprint,
          false,
        );
        if (issue) return reject('invalidPlacement', issue);
        if (!this.canAfford(this.price(h.cost))) return reject('insufficientCash');
        return OK;
      }
      case 'buyHeroXp': {
        const t = this.findTower(cmd.towerId);
        if (!t?.hero || !t.state.hero) return reject('towerNotFound');
        if (!this.content.rules.hero) return reject('invalidCommand');
        const price = this.heroXpPrice(t.state.id);
        if (price === null) return reject('maxTier');
        if (!this.canAfford(price)) return reject('insufficientCash');
        return OK;
      }
      // end P3-02
      case 'collectTower': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        const any = t.loadout.behaviors.some((b) => this.handles(b.kind, SIGNAL_COLLECT));
        return any ? OK : reject('notInteractive');
      }
      // G2a: sandbox commands
      case 'sandboxSpawn':
        if (this.mode !== 'sandbox') return reject('invalidCommand');
        return this.sandboxSpawnValid(cmd.unitType, cmd.modifiers, cmd.lane)
          ? OK
          : reject('invalidCommand');
      case 'sandboxSkipToRound': {
        if (this.mode !== 'sandbox') return reject('invalidCommand');
        const r = cmd.round;
        if (typeof r !== 'number' || !Number.isInteger(r) || r < 1) return reject('invalidCommand');
        if (this.s.phase !== 'build') return reject('roundInProgress');
        if (r > this.content.rounds.length && !this.roundGenerator) return reject('noMoreRounds');
        return OK;
      }
      default:
        return reject('invalidCommand');
    }
  }

  /** Apply an already-validated command. */
  private execute(cmd: Command): void {
    const s = this.s;
    switch (cmd.type) {
      case 'placeTower': {
        const compiled = this.towerDef(cmd.towerType) as CompiledTower;
        const price = this.price(compiled.def.cost);
        const zero = new Array<number>(compiled.shape.length).fill(0); // P6-00: 2 or 3 paths
        const loadout = this.loadoutFor(compiled, zero);
        const ts: TowerState = {
          id: s.nextTowerId++,
          type: compiled.def.id,
          x: cmd.x,
          y: cmd.y,
          tiers: zero,
          targeting: compiled.def.defaultTargeting,
          spent: price,
          placedEpoch: s.epoch,
          used: false,
          pops: 0,
          aimX: 0,
          aimY: -1,
          abilityCooldowns: loadout.abilities.map((a) => a.initialCooldown),
          behaviors: [],
        };
        const rt = new TowerRuntime(ts, compiled, loadout);
        ts.behaviors = loadout.behaviors.map((b) => ({
          id: b.id,
          kind: b.kind,
          state: this.module(b.kind)?.init(b, rt) ?? {},
        }));
        s.towers.push(ts);
        this.towers.push(rt);
        this.createdId = ts.id;
        this.spendCash(price, 'towerBought', ts.id);
        const e = this.events.push('towerPlaced');
        e.towerId = ts.id;
        e.towerType = ts.type;
        e.x = ts.x;
        e.y = ts.y;
        e.cost = price;
        return;
      }
      case 'upgradeTower': {
        const t = this.findTower(cmd.towerId) as TowerRuntime;
        const compiled = t.compiled as CompiledTower; // validate() rejects heroes
        const up = compiled.def.paths[cmd.path]?.tiers[t.state.tiers[cmd.path] ?? 0]; // P6-00
        if (!up) return;
        const price = this.price(up.cost);
        const tiers = t.state.tiers.slice(); // P6-00: 2 or 3 paths
        tiers[cmd.path] = (tiers[cmd.path] ?? 0) + 1;
        const next = this.loadoutFor(compiled, tiers, t.state.variant ?? 0);
        this.swapLoadout(t, next);
        t.state.tiers = tiers;
        t.state.spent += price;
        this.spendCash(price, 'upgradeBought', t.state.id);
        const e = this.events.push('towerUpgraded');
        e.towerId = t.state.id;
        e.towerType = t.state.type;
        e.path = cmd.path;
        e.tier = tiers[cmd.path] as number;
        e.cost = price;
        return;
      }
      case 'sellTower': {
        const i = this.towers.findIndex((x) => x.state.id === cmd.towerId);
        const t = this.towers[i] as TowerRuntime;
        // P2-02: selling collects pickups / the vault first (economy behaviors)
        for (let b = 0; b < t.loadout.behaviors.length; b++) this.signal(t, b, SIGNAL_COLLECT, 0);
        const undo = isUndoSale(t.state.used, t.state.placedEpoch, s.epoch, s.phase === 'build');
        const refund = sellValue(t.state.spent, undo, this.content.rules);
        this.towers.splice(i, 1);
        s.towers.splice(i, 1);
        s.timed = s.timed.filter((e) => e.target !== t.state.id); // P2-01
        this.changeCash(refund, 'towerSold', t.state.id);
        const e = this.events.push('towerSold');
        e.towerId = t.state.id;
        e.towerType = t.state.type;
        e.refund = refund;
        return;
      }
      case 'setTargeting':
        (this.findTower(cmd.towerId) as TowerRuntime).state.targeting = cmd.mode;
        return;
      case 'useAbility': {
        const t = this.findTower(cmd.towerId) as TowerRuntime;
        const i = t.loadout.abilities.findIndex((a) => a.id === cmd.abilityId);
        const ability = t.loadout.abilities[i] as AbilityDef;
        t.state.abilityCooldowns[i] = ability.cooldown * this.researchCooldownMul; // P5-58
        t.state.used = true;
        this.runEffects(ability.effects, 'ability', t, cmd.x ?? NaN, cmd.y ?? NaN);
        const hasPoint = ability.targeting === 'point';
        const e = this.events.push('abilityUsed');
        e.towerId = t.state.id;
        e.abilityId = ability.id;
        e.hasPoint = hasPoint;
        e.x = hasPoint ? (cmd.x as number) : t.state.x;
        e.y = hasPoint ? (cmd.y as number) : t.state.y;
        return;
      }
      case 'startRound':
        this.startRound();
        return;
      case 'setSpeed': {
        s.speed = cmd.speed;
        const e = this.events.push('speedChanged');
        e.speed = cmd.speed;
        return;
      }
      case 'setAutoStart':
        s.autoStart = cmd.enabled;
        if (!cmd.enabled) s.autoStartTick = -1;
        return;
      case 'useSupportDrop': {
        const d = this.content.supportDrops.get(cmd.dropId);
        if (!d) return;
        s.supportDropsUsed[d.id] = (s.supportDropsUsed[d.id] ?? 0) + 1;
        this.runEffects(d.effects, 'supportDrop', null, cmd.x ?? NaN, cmd.y ?? NaN);
        const hasPoint = d.targeting === 'point';
        const e = this.events.push('supportDropUsed');
        e.dropId = d.id;
        e.hasPoint = hasPoint;
        e.x = hasPoint ? (cmd.x as number) : 0;
        e.y = hasPoint ? (cmd.y as number) : 0;
        return;
      }
      // P3-02
      case 'placeHero': {
        const h = this.content.heroes.get(cmd.heroType) as HeroDef;
        const price = this.price(h.cost);
        const ts: TowerState = {
          id: s.nextTowerId++,
          type: h.id,
          x: cmd.x,
          y: cmd.y,
          tiers: [0, 0],
          targeting: h.defaultTargeting,
          spent: price,
          placedEpoch: s.epoch,
          used: false,
          pops: 0,
          aimX: 0,
          aimY: -1,
          abilityCooldowns: [],
          behaviors: [],
          hero: { level: 1, xp: 0 },
        };
        const rt = this.runtimeFor(ts);
        ts.abilityCooldowns = rt.loadout.abilities.map((a) => a.initialCooldown);
        ts.behaviors = rt.loadout.behaviors.map((b) => ({
          id: b.id,
          kind: b.kind,
          state: this.module(b.kind)?.init(b, rt) ?? {},
        }));
        s.towers.push(ts);
        this.towers.push(rt);
        s.heroPlaced = true;
        this.createdId = ts.id;
        if (!this.ruleMods.infiniteCash) this.changeCash(-price, 'heroBought', ts.id);
        const e = this.events.push('towerPlaced');
        e.towerId = ts.id;
        e.towerType = ts.type;
        e.x = ts.x;
        e.y = ts.y;
        e.cost = price;
        return;
      }
      case 'buyHeroXp': {
        const t = this.findTower(cmd.towerId) as TowerRuntime;
        const price = this.heroXpPrice(t.state.id) as number;
        const xp = heroXpToNext(t.hero as HeroDef, t.state.hero as HeroInstanceState);
        if (!this.ruleMods.infiniteCash) this.changeCash(-price, 'heroXpBought', t.state.id);
        this.grantHeroXp(t, xp);
        return;
      }
      // end P3-02
      case 'collectTower': {
        const t = this.findTower(cmd.towerId) as TowerRuntime;
        for (let b = 0; b < t.loadout.behaviors.length; b++) this.signal(t, b, SIGNAL_COLLECT, 0);
        return;
      }
      // G2a: sandbox commands (validated above)
      case 'sandboxSpawn': {
        const c = this.content;
        const type = c.unitIndex.get(cmd.unitType) as number;
        let mods = modifierMask(cmd.modifiers);
        const boss = (c.units[type] as (typeof c.units)[number]).def.boss;
        if (boss && this.ruleMods.forceFortifiedBosses) mods |= MOD_FORTIFIED;
        const i = this.spawnUnit(type, type, cmd.lane, 0, this.layerHp(type, mods), mods, -1, 0);
        this.createdId = this.store.id[i] as number;
        return;
      }
      case 'sandboxSkipToRound':
        s.round = cmd.round - 1;
        this.updateScaling();
        return;
      case 'continueFreeplay': {
        s.freeplay = true;
        s.phase = 'build';
        s.epoch++;
        if (s.autoStart)
          s.autoStartTick = s.tick + secondsToTicks(this.content.rules.autoStartDelay);
        const e = this.events.push('freeplayStarted');
        e.round = s.round;
        return;
      }
    }
  }

  /** G2a: `sandboxSpawn` legality (the spawn-group rules of validateAll, for one unit). */
  private sandboxSpawnValid(unitType: unknown, modifiers: unknown, lane: unknown): boolean {
    const c = this.content;
    const type = typeof unitType === 'string' ? c.unitIndex.get(unitType) : undefined;
    if (type === undefined || !Array.isArray(modifiers)) return false;
    if (typeof lane !== 'number' || !Number.isInteger(lane) || lane < 0 || lane >= c.lanes.length)
      return false;
    const def = (c.units[type] as (typeof c.units)[number]).def;
    let flying = false;
    for (const m of modifiers as unknown[]) {
      if (m !== 'camo' && m !== 'regen' && m !== 'flying' && m !== 'fortified') return false;
      if (m === 'fortified' ? !def.fortifiable : def.boss) return false;
      if (m === 'flying') flying = true;
    }
    return flying === ((c.lanes[lane] as (typeof c.lanes)[number]).kind === 'air');
  }

  /** True if the module for `kind` declares `signal` in its `signals` list (D4). */
  private handles(kind: BehaviorKind, signal: string): boolean {
    const m = this.module(kind);
    return m?.onSignal !== undefined && (m.signals?.includes(signal) ?? false);
  }

  /** Deliver a signal to behavior slot `b` of tower `t` if its module declares it (D4). */
  private signal(t: TowerRuntime, b: number, signal: string, value: number): void {
    const def = t.loadout.behaviors[b];
    const slot = t.state.behaviors[b];
    if (!def || !slot || !this.handles(def.kind, signal)) return;
    this.module(def.kind)?.onSignal?.(def, slot.state, t, this.ctx, signal, value);
  }

  /** Swap a tower's loadout, carrying behavior states and ability cooldowns over by id. */
  private swapLoadout(t: TowerRuntime, next: TowerLoadout): void {
    const prev = t.loadout;
    const oldSlots = t.state.behaviors;
    const oldCds = t.state.abilityCooldowns;
    t.loadout = next;
    t.state.behaviors = next.behaviors.map((b) => {
      const oldIdx = prev.behaviors.findIndex((p) => p.id === b.id && p.kind === b.kind);
      const old = oldSlots.find((x) => x.id === b.id && x.kind === b.kind);
      const mod = this.module(b.kind);
      if (oldIdx >= 0 && old) {
        const kept =
          mod?.onDefChanged?.(prev.behaviors[oldIdx] as never, b as never, old.state, t) ??
          old.state;
        return { id: b.id, kind: b.kind, state: kept };
      }
      return { id: b.id, kind: b.kind, state: mod?.init(b, t) ?? {} };
    });
    t.state.abilityCooldowns = next.abilities.map((a) => {
      const i = prev.abilities.findIndex((p) => p.id === a.id);
      return i >= 0 ? (oldCds[i] ?? 0) : a.initialCooldown;
    });
  }

  private module(kind: BehaviorKind): AnyBehaviorModule | undefined {
    return this.registry.get(kind);
  }

  /** Run effects in order (src/sim/abilities.ts has the rules). (px, py): the point or NaN. */
  private runEffects(
    effects: readonly Effect[],
    source: 'ability' | 'supportDrop',
    tower: TowerRuntime | null,
    px: number,
    py: number,
  ): void {
    for (const fx of effects) {
      switch (fx.effect) {
        case 'grantCash':
          this.changeCash(fx.amount, source, tower ? tower.state.id : -1);
          break;
        case 'signalBehavior': {
          // validateAll guarantees the id exists on the owning tower's loadout
          if (!tower) break;
          const b = tower.loadout.behaviors.findIndex((x) => x.id === fx.behaviorId);
          if (b >= 0) this.signal(tower, b, fx.signal, fx.value);
          break;
        }
        case 'grantLives':
          this.changeLives(fx.amount, source);
          break;
        // P2-01
        case 'buffTowers': {
          const v = this.content.variants;
          const bi = v.buffIndex.get(fx.buff) ?? -1;
          const mod = v.effectMod.get(fx) ?? -1;
          const range = tower ? tower.loadout.range : 0;
          // P5-58: scope `point` buffs exactly one tower (validate() checked there is one)
          if (fx.selector.scope === 'point') {
            const t = pickPointTower(fx.selector, tower, this.towers, px, py);
            if (t) this.addTimed(t.state.id, tower ? tower.state.id : -1, bi, mod, fx.duration);
            break;
          }
          for (const t of this.towers) {
            if (selectTowers(fx.selector, tower, range, t))
              this.addTimed(t.state.id, tower ? tower.state.id : -1, bi, mod, fx.duration);
          }
          break;
        }
        case 'addBehavior': {
          const mod = this.content.variants.effectMod.get(fx) ?? -1;
          if (tower && mod >= 0)
            this.addTimed(tower.state.id, tower.state.id, -1, mod, fx.duration);
          break;
        }
        case 'strike': {
          const buf = this.selectArea(fx.area, tower, px, py, fx.damage, fx.requiresCamoDetection);
          const cap = fx.pierce ?? buf.n;
          const amount = tower
            ? buffedDamage(fx.damage.amount, tower.buffs)
            : fx.damage.amount * this.researchDropPowerMul; // P5-58: drops only
          const id = tower ? tower.state.id : -1;
          for (let q = 0; q < buf.n && q < cap; q++)
            this.hitUnit(buf.out[q] as number, amount, fx.damage, id, tower, -1);
          break;
        }
        case 'applyStatus': {
          const buf = this.selectArea(fx.area, tower, px, py, null, false);
          for (let q = 0; q < buf.n; q++)
            this.applyStatusTo(tower, buf.out[q] as number, fx.status);
          break;
        }
        // end P2-01
        case 'trackHazard': // P3-02 (validate() checked the point is on the track)
          this.layHazard(fx, tower, px, py);
          break;
        default:
          // Unreachable: validate() rejects unsupported effects with `notImplemented`.
          break;
      }
    }
  }

  /**
   * Restricted Arsenal (`randomTowerCount`): a seeded shuffle of the pool (`allowedTowers`, else
   * every tower), keeping only towers the player could place (P3-02: unlocked by level, category
   * not banned), then the first n. P3-02: if none of the n is an `attack` tower and the pool has
   * one, the last pick is swapped for the first attack tower in shuffle order (a match is always
   * winnable on damage).
   */
  private pickAllowedTowers(): string[] | null {
    const base = this.ruleMods.allowedTowers ?? null;
    const n = this.ruleMods.randomTowerCount;
    if (n === undefined) return base ? [...base] : null;
    const pool = base ? [...base] : [...this.content.towers.keys()];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = this.#rng.int(0, i + 1);
      [pool[i], pool[j]] = [pool[j] as string, pool[i] as string];
    }
    const def = (id: string) => this.content.towers.get(id)?.def;
    const usable = pool.filter((id) => {
      const d = def(id);
      if (!d || this.ruleMods.bannedCategories.includes(d.category)) return false;
      return this.unlocks.unlockAll || d.unlockLevel <= this.unlocks.playerLevel;
    });
    const picks = usable.slice(0, n);
    const isAttack = (id: string): boolean => def(id)?.category === 'attack';
    if (picks.length > 0 && !picks.some(isAttack)) {
      const attack = usable.find(isAttack);
      if (attack) picks[picks.length - 1] = attack;
    }
    return picks;
  }

  // ── economy helpers ──────────────────────────────────────────────────────────────────────

  private spendCash(amount: number, reason: CashReason, towerId: number): void {
    if (this.ruleMods.infiniteCash) return;
    this.changeCash(-amount, reason, towerId);
    // P3-02: cash spent on towers / upgrades trains the hero
    if (reason === 'towerBought' || reason === 'upgradeBought') {
      const hero = this.heroRuntime();
      if (hero)
        this.grantHeroXp(
          hero,
          heroXpForCash(this.content.rules, amount) * this.researchHeroXpMul, // P5-58
        );
    }
  }

  // ── P3-02: heroes and hazards ────────────────────────────────────────────────────────────

  /** The hero on the map, or null. */
  private heroRuntime(): TowerRuntime | null {
    const ts = this.towers;
    for (let t = 0; t < ts.length; t++)
      if ((ts[t] as TowerRuntime).hero) return ts[t] as TowerRuntime;
    return null;
  }

  /**
   * Add XP to a hero and apply every level it reaches (src/sim/heroes.ts): loadout swap (states
   * carry over by id, new abilities start at `initialCooldown`) and one `heroLeveled` per level.
   */
  private grantHeroXp(t: TowerRuntime, xp: number): void {
    const h = t.state.hero;
    const def = t.hero;
    if (!h || !def || !(xp > 0)) return;
    h.xp += xp;
    const level = heroLevelFor(def, h.xp);
    while (h.level < level) {
      h.level++;
      this.swapLoadout(t, this.instanceLoadout(t.state, t.state.variant ?? 0));
      const e = this.events.push('heroLeveled');
      e.towerId = t.state.id;
      e.heroType = def.id;
      e.level = h.level;
      e.xp = h.xp;
    }
  }

  /** Lay a `trackHazard` at (px, py) snapped to the track (src/sim/hazards.ts). */
  private layHazard(
    fx: Extract<Effect, { effect: 'trackHazard' }>,
    tower: TowerRuntime | null,
    px: number,
    py: number,
  ): void {
    const c = this.content;
    const snap = snapToTrack(c.lanes, c.groundLanes, px, py);
    const spec = c.variants.hazardIndex.get(fx);
    if (!snap || spec === undefined) return;
    const h: HazardState = {
      id: this.s.nextHazardId++,
      spec,
      towerId: tower ? tower.state.id : -1,
      lane: snap.lane,
      distance: snap.distance,
      x: snap.x,
      y: snap.y,
      dirX: snap.dirX,
      dirY: snap.dirY,
      // P5-58: Support Drop power (research) scales a drop's pops
      popsLeft: tower ? fx.pops : Math.max(1, Math.round(fx.pops * this.researchDropPowerMul)),
      left: fx.duration ?? -1,
    };
    this.s.hazards.push(h);
    const e = this.events.push('hazardPlaced');
    e.hazardId = h.id;
    e.towerId = h.towerId;
    e.x = h.x;
    e.y = h.y;
    e.dirX = h.dirX;
    e.dirY = h.dirY;
    e.lane = (c.lanes[h.lane] as LanePath).id;
    e.visualKey = fx.visualKey;
    e.pops = h.popsLeft;
  }

  /**
   * Unit slot i moved from `d0` to `d1` on its lane this tick: every hazard on that lane it
   * crossed (d0 < distance <= d1) hits it once. Returns false if the unit died. No allocation.
   */
  private crossHazards(i: number, lane: number, d0: number, d1: number): boolean {
    const hz = this.s.hazards;
    const specs = this.content.variants.hazards;
    for (let k = 0; k < hz.length; k++) {
      const h = hz[k] as HazardState;
      if (h.lane !== lane || h.popsLeft <= 0 || !(d0 < h.distance && h.distance <= d1)) continue;
      const fx = specs[h.spec] as (typeof specs)[number];
      const credit = this.towerById(h.towerId);
      h.popsLeft -= this.hitUnit(
        i,
        fx.damage.amount,
        fx.damage,
        credit ? h.towerId : -1,
        credit,
        -1,
      );
      if (this.store.alive[i] !== 1) return false;
    }
    return true;
  }

  /**
   * Remove spent hazards and (round phase, `dt` > 0) count down timed ones, in place, keeping
   * the laying order. `hazardRemoved` for each.
   */
  private sweepHazards(dt: number): void {
    const hz = this.s.hazards;
    let w = 0;
    for (let r = 0; r < hz.length; r++) {
      const h = hz[r] as HazardState;
      if (h.left > 0 && dt > 0) {
        h.left -= dt;
        if (h.left <= 1e-9) h.left = 0;
      }
      const spent = h.popsLeft <= 0;
      if (spent || h.left === 0) {
        const e = this.events.push('hazardRemoved');
        e.hazardId = h.id;
        e.reason = spent ? 'spent' : 'expired';
        continue;
      }
      hz[w++] = h;
    }
    hz.length = w;
  }
  // ── end P3-02 ──

  private changeCash(delta: number, reason: CashReason, towerId = -1): void {
    if (delta === 0) return;
    this.s.cash += delta;
    const e = this.events.push('cashChanged');
    e.cash = this.s.cash;
    e.delta = delta;
    e.reason = reason;
    e.towerId = towerId;
  }

  /** Pop income: paid now, announced once per tick by `flushPopCash`. */
  private creditPop(amount: number): void {
    this.s.cash += amount;
    this.popCash += amount;
  }

  /**
   * G2a F3: pay one layer pop at the round's `popCash` rate through the carry. Returns the whole
   * dollars paid now (0 or more), which is what `layerPopped.cash` reports. With popCash 0.5
   * every second pop pays $1, deterministically.
   */
  private payPop(): number {
    const rate = this.scaling.popCash;
    if (rate === Math.floor(rate)) {
      this.creditPop(rate);
      return rate;
    }
    const carry = this.s.popCarry + rate;
    const whole = Math.floor(carry + 1e-9);
    this.s.popCarry = whole > carry ? 0 : carry - whole;
    if (whole > 0) this.creditPop(whole);
    return whole;
  }

  private flushPopCash(): void {
    if (this.popCash === 0) return;
    const e = this.events.push('cashChanged');
    e.cash = this.s.cash;
    e.delta = this.popCash;
    e.reason = 'pop';
    e.towerId = -1;
    this.popCash = 0;
  }

  /** End the tower's undo window (see `TowerState.used`). */
  private markUsed(self: TowerSelf): void {
    (self as TowerRuntime).state.used = true;
  }

  private changeLives(delta: number, reason: LivesReason): void {
    if (delta === 0) return;
    if (delta < 0 && this.ruleMods.infiniteLives) return;
    if (delta > 0 && this.ruleMods.noLifeGain) return; // P3-02 Zero Tolerance
    const before = this.s.lives;
    this.s.lives = Math.max(0, before + delta);
    const e = this.events.push('livesChanged');
    e.lives = this.s.lives;
    e.delta = this.s.lives - before;
    e.reason = reason;
    if (this.s.lives <= 0) this.lose();
  }

  // ── rounds ───────────────────────────────────────────────────────────────────────────────

  /** Standard/challenge matches end at `finalRound` unless the player continued into freeplay. */
  private get capped(): boolean {
    return (this.mode === 'standard' || this.mode === 'challenge') && !this.s.freeplay;
  }

  /** Round source seam (G0 F6): the authored round if any, else the freeplay generator. */
  private roundFor(n: number): RoundDef | null {
    const authored = this.content.rounds[n - 1];
    if (authored) return authored;
    if (!this.roundGenerator) return null;
    const r = RoundDefSchema.parse(this.roundGenerator(n, this.content.rules, this.seed));
    for (const g of r.groups) {
      if (!this.content.unitIndex.has(g.unit)) {
        throw new Error(`round generator: round ${n} uses unknown unit "${g.unit}"`);
      }
    }
    return r;
  }

  private startRound(): void {
    const s = this.s;
    s.round++;
    s.epoch++;
    s.phase = 'round';
    s.roundTick = 0;
    s.autoStartTick = -1;
    this.roundDef = this.roundFor(s.round);
    this.updateScaling(); // P2-02
    s.groupSpawned = this.roundDef ? this.roundDef.groups.map(() => 0) : [];
    delete s.spawnHold; // G5-D1
    const e = this.events.push('roundStarted');
    e.round = s.round;
    this.forEachBehavior('onRoundStart');
  }

  /**
   * Tick step 9. A round ends when every group has spawned and no unit is left. P3-02 Nonstop
   * (`rules.nonstop`): it ends as soon as every group has SPAWNED, and the next round starts in
   * the same tick (phase stays 'round'), except the final round of a capped match, which must be
   * cleared to win. At each end: bonus (+ research `roundBonus`), `roundEnded`, economy
   * `onRoundEnd`, research `livesPerRound`, hero XP.
   */
  private checkRoundEnd(): void {
    const s = this.s;
    const r = this.roundDef;
    const nonstop = this.ruleMods.nonstop;
    if ((this.store.count > 0 && !nonstop) || !r) return;
    for (let g = 0; g < r.groups.length; g++) {
      const count = (r.groups[g] as { count: number }).count;
      if ((s.groupSpawned[g] ?? 0) < pressuredCount(count, this.roundPressure)) return; // P4-04
    }
    const last = this.capped && s.round >= this.content.difficulty.finalRound;
    const chain = nonstop && !last && this.hasRoundAfter(s.round);
    if (!chain && this.store.count > 0) return;
    const bonus =
      roundBonus(s.round, this.content.rules, r.bonusOverride) + this.researchRoundBonus;
    s.epoch++;
    s.phase = 'build';
    this.changeCash(bonus, 'roundBonus');
    const e = this.events.push('roundEnded');
    e.round = s.round;
    e.bonus = bonus;
    this.forEachBehavior('onRoundEnd');
    // P3-02: research Core regen and hero XP for the round survived
    // P4-03: Core regen stops at `livesRegenCeiling`; never takes lives away above it
    const regenRoom = this.livesRegenCeiling - s.lives;
    this.changeLives(
      regenRoom <= 0 ? 0 : Math.min(this.researchLivesPerRound, regenRoom),
      'research',
    );
    // end P4-03
    if (this.isOver) return;
    const hero = this.heroRuntime();
    if (hero)
      this.grantHeroXp(hero, heroXpForRound(this.content.rules, s.round) * this.researchHeroXpMul); // P5-58
    if (chain) {
      this.startRound(); // Nonstop: straight into the next round
      return;
    }
    if (this.capped && s.round >= this.content.difficulty.finalRound) {
      s.phase = 'won';
      const w = this.events.push('gameWon');
      w.round = s.round;
      return;
    }
    if (s.autoStart) s.autoStartTick = s.tick + secondsToTicks(this.content.rules.autoStartDelay);
  }

  /** P3-02: is there a round `n + 1` to start (authored, generated, and within the cap)? */
  private hasRoundAfter(n: number): boolean {
    if (n + 1 > this.content.rounds.length && !this.roundGenerator) return false;
    return !(this.capped && n + 1 > this.content.difficulty.finalRound);
  }

  private lose(): void {
    if (this.isOver) return;
    this.s.phase = 'lost';
    const e = this.events.push('gameLost');
    e.round = this.s.round;
  }

  /**
   * Throw if a behavior kind the content can produce has no registered module (G0 F12), or if a
   * `signalBehavior` effect targets a behavior whose module doesn't declare that signal (D4).
   */
  private checkModules(): void {
    const missing = new Set<string>();
    const deaf: string[] = [];
    const need = (kind: BehaviorKind, where: string): void => {
      if (!this.registry.has(kind)) missing.add(`"${kind}" (${where})`);
    };
    const scan = (l: TowerLoadout, where: string): void => {
      for (const b of l.behaviors) need(b.kind, where);
      for (const a of l.abilities)
        for (const fx of a.effects) {
          if (fx.effect === 'addBehavior') need(fx.behavior.kind, where);
          if (fx.effect === 'signalBehavior') {
            const b = l.behaviors.find((x) => x.id === fx.behaviorId);
            if (b && this.registry.has(b.kind) && !this.handles(b.kind, fx.signal)) {
              deaf.push(
                `${where}: ability "${a.id}" signals "${fx.signal}" to "${b.id}" (${b.kind})`,
              );
            }
          }
        }
    };
    for (const [id, t] of this.content.towers) for (const l of t.loadouts) if (l) scan(l, id);
    // P3-02: every hero level and variant (level `addBehavior`s, ability effects)
    for (const [id, v] of this.content.variants.heroes)
      for (const row of v.table) if (row) for (const l of row) scan(l, id);
    if (missing.size > 0) {
      throw new Error(`no behavior module registered for ${[...missing].join(', ')}`);
    }
    if (deaf.length > 0) {
      throw new Error(`signal not declared by the target module: ${[...new Set(deaf)].join('; ')}`);
    }
  }

  // ── per-tick steps (allocation-free) ─────────────────────────────────────────────────────

  private stepSpawns(): void {
    const s = this.s;
    const r = this.roundDef;
    // G5-D1: at or above the live-unit soft cap the whole schedule waits (nothing is skipped)
    if (r && this.overSoftCap()) {
      s.spawnHold = (s.spawnHold ?? 0) + 1;
      s.roundTick++;
      return;
    }
    const at = s.roundTick - (s.spawnHold ?? 0); // G5-D1: schedule clock
    if (r) {
      for (let g = 0; g < r.groups.length; g++) {
        const grp = r.groups[g] as (typeof r.groups)[number];
        let n = s.groupSpawned[g] as number;
        const count = pressuredCount(grp.count, this.roundPressure); // P4-04
        while (n < count && at >= spawnTick(grp.delay, grp.spacing, n)) {
          this.spawnFromGroup(grp.unit, grp.modifiers, grp.lane, g, n); // P4-04: n = unit index
          n++;
        }
        s.groupSpawned[g] = n;
      }
    }
    s.roundTick++;
  }

  // G5-D1
  /**
   * True when the live units (`store.count - store.deadCount`) are at or above
   * `rules.liveUnitSoftCap` (never with no cap). A SOFT cap on NEW spawns only: while it holds,
   * round group spawns wait (`WorldState.spawnHold`) and trail spawns wait (their timer stays
   * due), and both resume in order once the swarm drops below it. Pops always yield their
   * children, so RBE, pop cash and leak accounting are exact; the live count can pass the cap by
   * at most the children of what is already alive (bounded: heal and regen never undo a split,
   * src/sim/modifiers.ts). Deterministic (a pure function of the store).
   */
  private overSoftCap(): boolean {
    const cap = this.softCap;
    return cap > 0 && this.store.count - this.store.deadCount >= cap;
  }
  // end G5-D1

  private spawnFromGroup(
    unitId: string,
    modifiers: readonly ModifierKey[],
    lane: string,
    group: number,
    index: number, // P4-04
  ): void {
    const c = this.content;
    const type = c.unitIndex.get(unitId) as number;
    const cu = c.units[type] as (typeof c.units)[number];
    let mods = modifierMask(modifiers);
    if (cu.def.boss && this.ruleMods.forceFortifiedBosses) mods |= MOD_FORTIFIED;
    // P2-02: lane rules in src/sim/rounds.ts
    let laneIdx: number;
    if (mods & MOD_FLYING) laneIdx = c.airLane;
    else {
      const alt = c.map.laneAlternation;
      // P4-04: fair 'unit' alternation (the cursor is still advanced but no longer read)
      const ph = this.lanePhase;
      laneIdx = groundLaneFor(lane, c.groundLanes, alt, this.s.round, group, index, ph);
      if (usesLaneCursor(lane, alt)) this.s.laneCursor++;
    }
    this.spawnUnit(type, type, laneIdx, 0, this.layerHp(type, mods), mods, -1, 0);
  }

  /**
   * Full HP of one layer of `type` with modifiers `mods`. The single place layer HP is computed
   * (round spawns, pops, regen growth, sandbox spawns).
   *   base = ceil(authored hp × 2 if fortified × rules `unitHpMul`)
   *   hp   = base                                    if base <= 1
   *          max(base, round(base × freeplay hpMul))  otherwise (G2a F3)
   * Freeplay HP scaling (src/sim/rounds.ts) only applies to layers with more than 1 HP (shells
   * and bosses), by design: a 1-HP basic layer stays 1 HP at every round, so the swarm
   * never doubles in one step; multi-HP layers grow smoothly (Bulwark 10 → 11 at k = 3, a
   * 200-HP boss → 204 at k = 1). Rounding is half up and never below the authored base.
   */
  private layerHp(type: number, mods: number): number {
    const def = (this.content.units[type] as (typeof this.content.units)[number]).def;
    return this.scaledHp(def.hp * (mods & MOD_FORTIFIED ? 2 : 1));
  }

  /** P5-00: `layerHp`'s scaling of an authored HP (also used for shield HP). */
  private scaledHp(authored: number): number {
    const base = Math.ceil(authored * this.ruleMods.unitHpMul);
    if (base <= 1 || this.scaling.hpMul === 1) return base;
    const scaled = Math.round(base * this.scaling.hpMul);
    return scaled > base ? scaled : base;
  }

  /** Append a unit at full HP (`hp` includes every multiplier; it is also the layer's maxHp). */
  private spawnUnit(
    type: number,
    origin: number,
    laneIdx: number,
    distance: number,
    hp: number,
    mods: number,
    parentId: number,
    segHint: number,
  ): number {
    const id = this.s.nextUnitId++;
    const u = this.store;
    const i = u.add(id, type, origin, laneIdx, distance, hp, hp, mods);
    const lane = this.content.lanes[laneIdx] as (typeof this.content.lanes)[number];
    const seg = lane.locate(distance, segHint);
    u.seg[i] = seg;
    u.regen[i] = this.content.rules.regenInterval; // P2-02
    const x = lane.xAt(distance, seg);
    const y = lane.yAt(distance, seg);
    u.x[i] = x;
    u.y[i] = y;
    u.prevX[i] = x;
    u.prevY[i] = y;
    if (this.extUnits) this.initLayerExt(i, type); // P5-00
    const e = this.events.push('unitSpawned');
    e.unitId = id;
    e.unitType = (this.content.units[type] as (typeof this.content.units)[number]).def.id;
    e.lane = lane.id;
    e.modifiers = mods;
    e.parentId = parentId;
    e.x = x;
    e.y = y;
    return i;
  }

  /** Match timers (round phase only): ability cooldowns, timed effects (P2-01). */
  private stepTimers(): void {
    for (let t = 0; t < this.towers.length; t++) {
      const cds = (this.towers[t] as TowerRuntime).state.abilityCooldowns;
      for (let i = 0; i < cds.length; i++) {
        const v = (cds[i] as number) - DT;
        cds[i] = v > 0 ? v : 0;
      }
    }
    // P2-01: timed buffs / added behaviors count down; expired ones end (stable, in place)
    const timed = this.s.timed;
    let w = 0;
    for (let r = 0; r < timed.length; r++) {
      const e = timed[r] as TimedEntry;
      e.left -= DT;
      if (e.left > 1e-9) timed[w++] = e;
    }
    timed.length = w;
  }

  // ── P2-01: buff runtime (tick step 4) ────────────────────────────────────────────────────

  /** Start (or refresh to max(left, duration)) a timed effect on tower `target`. */
  private addTimed(target: number, source: number, buff: number, mod: number, d: number): void {
    for (const e of this.s.timed) {
      if (e.target === target && e.source === source && e.buff === buff && e.mod === mod) {
        if (d > e.left) e.left = d;
        return;
      }
    }
    this.s.timed.push({ target, source, buff, mod, left: d });
  }

  private pushBuff(
    t: TowerRuntime,
    sourceId: number,
    buff: Buff,
    mod: number,
    kind: BuffEntryKind,
    timed: TimedEntry | null,
  ): void {
    const k = t.activeCount++;
    const slot = t.active[k];
    if (slot) {
      slot.sourceId = sourceId;
      slot.buff = buff;
    } else t.active.push({ sourceId, buff }); // grows once per tower, then reused
    t.activeMod[k] = mod;
    t.activeKind[k] = kind; // P8-00 (queries only)
    t.activeTimed[k] = timed;
  }

  /**
   * Tick step 4 (every phase): rebuild every tower's active-buff list (research, then auras by
   * source id and behavior order, then timed buffs in application order), combine it into
   * `buffs`, and switch the loadout variant when the set of active mods changed. A tower with no
   * buff this tick and none last tick is left untouched (no work; sandbox writes persist).
   */
  private stepBuffs(): void {
    const ts = this.towers;
    const n = ts.length;
    for (let t = 0; t < n; t++) (ts[t] as TowerRuntime).activeCount = 0;
    for (let r = 0; r < this.research.length; r++) {
      const rb = this.research[r] as { selector: TowerSelector; buff: Buff };
      for (let t = 0; t < n; t++) {
        const tgt = ts[t] as TowerRuntime;
        if (selectTowers(rb.selector, null, 0, tgt))
          this.pushBuff(tgt, -1, rb.buff, -1, 'research', null);
      }
    }
    for (let a = 0; a < n; a++) {
      const src = ts[a] as TowerRuntime;
      const defs = src.loadout.behaviors;
      for (let b = 0; b < defs.length; b++) {
        const def = defs[b] as (typeof defs)[number];
        if (def.kind !== 'aura') continue;
        for (let t = 0; t < n; t++) {
          const tgt = ts[t] as TowerRuntime;
          if (selectTowers(def.selector, src, src.loadout.range, tgt))
            this.pushBuff(tgt, src.state.id, def.buff, -1, 'aura', null);
        }
      }
    }
    const timed = this.s.timed;
    const buffs = this.content.variants.buffs;
    for (let i = 0; i < timed.length; i++) {
      const e = timed[i] as TimedEntry;
      if (e.buff < 0) continue;
      const tgt = this.towerById(e.target);
      if (tgt) this.pushBuff(tgt, e.source, buffs[e.buff] as Buff, e.mod, 'timed', e);
    }
    for (let t = 0; t < n; t++) {
      const tgt = ts[t] as TowerRuntime;
      const count = tgt.activeCount;
      if (count > 0 || tgt.lastActive > 0) combineBuffs(tgt.active, tgt.buffs, count);
      tgt.lastActive = count;
      let mask = 0;
      for (let k = 0; k < count; k++) {
        const m = tgt.activeMod[k] as number;
        if (m >= 0 && buffWins(tgt.active, count, k)) mask |= 1 << m;
      }
      for (let i = 0; i < timed.length; i++) {
        const e = timed[i] as TimedEntry;
        if (e.buff < 0 && e.mod >= 0 && e.target === tgt.state.id) mask |= 1 << e.mod;
      }
      if (mask !== (tgt.state.variant ?? 0)) {
        tgt.state.variant = mask;
        this.swapLoadout(tgt, this.instanceLoadout(tgt.state, mask)); // P3-02: heroes too
      }
    }
  }

  // ── P2-01: ability areas ─────────────────────────────────────────────────────────────────

  /**
   * Can an ability with domain `targets` (HIT_* mask) and camo sight `seesCamo` affect unit
   * slot i? `bit`/`bypass`: damage filter (0 = none). Vulnerable statuses remove immunities.
   */
  private affects(i: number, targets: number, seesCamo: boolean, bit: number, bypass: number) {
    const u = this.store;
    if (u.alive[i] !== 1) return false;
    if (u.phased[i] === 1) return false; // P5-00
    const mods = u.mods[i] as number;
    if ((targets & (mods & MOD_FLYING ? HIT_AIR : HIT_GROUND)) === 0) return false;
    if (mods & MOD_CAMO && !seesCamo && u.revealed[i] !== 1) return false; // P5-00 reveal
    if (bit !== 0) {
      const cu = this.content.units[u.type[i] as number] as (typeof this.content.units)[number];
      if (cu.immunityMask & bit & ~bypass & ~this.removedImmunities(i)) return false;
    }
    return true;
  }

  /**
   * Units an effect `area` picks (src/sim/abilities.ts "Areas"), into `this.areaBuf`. `damage`
   * filters immune units (null = no filter); camo is picked unless `requiresCamo` and the source
   * can't see camo. Allocates only when the buffer grows (command time, not per tick).
   */
  private selectArea(
    area: AreaSelector,
    src: TowerRuntime | null,
    px: number,
    py: number,
    damage: DamageSpec | null,
    requiresCamo: boolean,
  ): { out: Int32Array; n: number } {
    const u = this.store;
    if (this.areaBuf.length < u.count) {
      let cap = this.areaBuf.length;
      while (cap < u.count) cap *= 2;
      this.areaBuf = new Int32Array(cap);
    }
    const out = this.areaBuf;
    const tg = src ? src.loadout.targets : 'both';
    const targets = tg === 'both' ? HIT_GROUND | HIT_AIR : tg === 'air' ? HIT_AIR : HIT_GROUND;
    const seesCamo =
      !requiresCamo || (src !== null && (src.loadout.camoDetection || src.buffs.grantCamo));
    const bit = damage ? DAMAGE_BIT[damage.type] : 0;
    const bypass = damage ? damageMask(damage.bypassImmunity) : 0;
    const c = this.content;
    let n = 0;
    const circle = (cx: number, cy: number, r: number): void => {
      for (let i = 0; i < u.count; i++) {
        if (!this.affects(i, targets, seesCamo, bit, bypass)) continue;
        const reach = r + (c.units[u.type[i] as number] as (typeof c.units)[number]).def.size;
        const dx = (u.x[i] as number) - cx;
        const dy = (u.y[i] as number) - cy;
        if (dx * dx + dy * dy <= reach * reach) out[n++] = i;
      }
    };
    switch (area.area) {
      case 'screen':
        for (let i = 0; i < u.count; i++)
          if (this.affects(i, targets, seesCamo, bit, bypass)) out[n++] = i;
        break;
      case 'point':
        if (Number.isFinite(px) && Number.isFinite(py)) circle(px, py, area.radius);
        break;
      case 'self':
        if (src) circle(src.state.x, src.state.y, area.radius);
        break;
      case 'strongest': {
        if (!src) break;
        circle(src.state.x, src.state.y, buffedRange(src.loadout.range, src.buffs));
        let m = 0;
        for (let q = 0; q < n; q++) {
          const i = out[q] as number;
          if (!area.bossOnly || (c.units[u.type[i] as number] as (typeof c.units)[number]).def.boss)
            out[m++] = i;
        }
        // selection sort by (RBE desc, distance left asc, id asc): count is small
        const k = m < area.count ? m : area.count;
        for (let a = 0; a < k; a++) {
          let best = a;
          for (let b = a + 1; b < m; b++)
            if (this.stronger(out[b] as number, out[best] as number)) best = b;
          const tmp = out[a] as number;
          out[a] = out[best] as number;
          out[best] = tmp;
        }
        n = k;
        break;
      }
      case 'line': {
        if (!src) break;
        let dx: number;
        let dy: number;
        if (Number.isFinite(px) && Number.isFinite(py)) {
          dx = px - src.state.x;
          dy = py - src.state.y;
        } else {
          dx = src.state.aimX;
          dy = src.state.aimY;
        }
        const len = Math.sqrt(dx * dx + dy * dy);
        if (!(len > 0)) break;
        n = this.lineQuery(
          src.state.x,
          src.state.y,
          dx / len,
          dy / len,
          area.length,
          area.width,
          null,
          targets,
          seesCamo,
          bit,
          bypass,
          out,
        );
        break;
      }
      // P5-00: aimed like 'line'
      case 'cone': {
        if (!src) break;
        let dx: number;
        let dy: number;
        if (Number.isFinite(px) && Number.isFinite(py)) {
          dx = px - src.state.x;
          dy = py - src.state.y;
        } else {
          dx = src.state.aimX;
          dy = src.state.aimY;
        }
        const len = Math.sqrt(dx * dx + dy * dy);
        if (!(len > 0)) break;
        n = this.coneQuery(
          src.state.x,
          src.state.y,
          dx / len,
          dy / len,
          area.angle,
          area.length,
          null,
          targets,
          seesCamo,
          bit,
          bypass,
          out,
        );
        break;
      }
    }
    return { out, n };
  }

  /** `strong` ordering: more RBE left, then less distance left, then lower id. */
  private stronger(a: number, b: number): boolean {
    const ra = this.rbeAt(a);
    const rb = this.rbeAt(b);
    if (ra !== rb) return ra > rb;
    const u = this.store;
    const la =
      (this.content.lanes[u.lane[a] as number] as LanePath).length - (u.distance[a] as number);
    const lb =
      (this.content.lanes[u.lane[b] as number] as LanePath).length - (u.distance[b] as number);
    if (la !== lb) return la < lb;
    return (u.id[a] as number) < (u.id[b] as number);
  }

  /**
   * Units touched by the segment (x, y) + (dx, dy) × [0, length] with half-width width / 2,
   * ordered along it (ties: store order), into `out`; returns the count (truncated to
   * `out.length`). Filter: `self` → `targetable`, else `affects(targets, seesCamo, ...)`.
   */
  private lineQuery(
    x: number,
    y: number,
    dx: number,
    dy: number,
    length: number,
    width: number,
    self: TowerSelf | null,
    targets: number,
    seesCamo: boolean,
    bit: number,
    bypass: number,
    out: Int32Array,
  ): number {
    const u = this.store;
    const c = this.content;
    const x1 = x + dx * length;
    const y1 = y + dy * length;
    const slack = width / 2 + c.maxUnitSize;
    const n = this.nearby(
      (x < x1 ? x : x1) - slack,
      (y < y1 ? y : y1) - slack,
      (x > x1 ? x : x1) + slack,
      (y > y1 ? y : y1) + slack,
    );
    if (this.cand.length < n) {
      let cap = this.cand.length;
      while (cap < n) cap *= 2;
      this.cand = new Int32Array(cap);
      this.candT = new Float64Array(cap);
    }
    const cand = this.cand;
    const candT = this.candT;
    let m = 0;
    for (let q = 0; q < n; q++) {
      const k = this.near[q] as number;
      if (
        self
          ? !this.targetable(k, self, bit, bypass)
          : !this.affects(k, targets, seesCamo, bit, bypass)
      )
        continue;
      const ux = (u.x[k] as number) - x;
      const uy = (u.y[k] as number) - y;
      let t = ux * dx + uy * dy;
      t = t < 0 ? 0 : t > length ? length : t;
      const ex = ux - dx * t;
      const ey = uy - dy * t;
      const reach = width / 2 + (c.units[u.type[k] as number] as (typeof c.units)[number]).def.size;
      if (ex * ex + ey * ey > reach * reach) continue;
      let j = m++;
      while (
        j > 0 &&
        ((candT[j - 1] as number) > t ||
          ((candT[j - 1] as number) === t && (cand[j - 1] as number) > k))
      ) {
        cand[j] = cand[j - 1] as number;
        candT[j] = candT[j - 1] as number;
        j--;
      }
      cand[j] = k;
      candT[j] = t;
    }
    const k = m < out.length ? m : out.length;
    for (let q = 0; q < k; q++) out[q] = cand[q] as number;
    return k;
  }

  /** Immunities removed from unit slot i by vulnerable statuses (0 fast path). */
  private removedImmunities(i: number): number {
    return this.status.active === 0 ? 0 : this.status.removedImmunities(i);
  }

  /** Movement factor of unit slot i from its statuses (1 fast path). */
  private speedOf(i: number, boss: boolean): number {
    return this.status.active === 0 ? 1 : this.status.speedFactor(i, boss);
  }
  // ── end P2-01 ────────────────────────────────────────────────────────────────────────────

  private stepBehaviors(): void {
    for (let t = 0; t < this.towers.length; t++) {
      const rt = this.towers[t] as TowerRuntime;
      const defs = rt.loadout.behaviors;
      const slots = rt.state.behaviors;
      for (let b = 0; b < defs.length; b++) {
        const def = defs[b] as (typeof defs)[number];
        const mod = this.module(def.kind);
        if (mod?.update) mod.update(def, (slots[b] as BehaviorSlot).state, rt, this.ctx);
      }
    }
  }

  private forEachBehavior(hook: 'onRoundStart' | 'onRoundEnd'): void {
    for (let t = 0; t < this.towers.length; t++) {
      const rt = this.towers[t] as TowerRuntime;
      const defs = rt.loadout.behaviors;
      for (let b = 0; b < defs.length; b++) {
        const def = defs[b] as (typeof defs)[number];
        const fn = this.module(def.kind)?.[hook];
        if (fn) fn(def, (rt.state.behaviors[b] as BehaviorSlot).state, rt, this.ctx);
      }
    }
  }

  private stepUnits(): void {
    const u = this.store;
    const c = this.content;
    const hazards = this.s.hazards.length > 0; // P3-02
    for (let i = 0; i < u.count; i++) {
      if (u.alive[i] !== 1) continue;
      const cu = c.units[u.type[i] as number] as (typeof c.units)[number];
      const lane = c.lanes[u.lane[i] as number] as (typeof c.lanes)[number];
      // P2-01 status speed factor × P2-02 freeplay speed scale
      const d0 = u.distance[i] as number;
      const d = d0 + cu.speedPx * this.scaling.speedMul * DT * this.speedOf(i, cu.def.boss);
      u.distance[i] = d;
      if (d >= lane.length) {
        this.leak(i);
        if (this.isOver) return;
        continue;
      }
      // P3-02: track hazards the unit crossed this step (it may pop or die here)
      if (hazards && d > d0 && !this.crossHazards(i, u.lane[i] as number, d0, d)) continue;
      const seg = lane.locate(d, u.seg[i] as number);
      u.seg[i] = seg;
      u.x[i] = lane.xAt(d, seg);
      u.y[i] = lane.yAt(d, seg);
    }
  }

  /**
   * Remaining RBE = layers left (G0 F8). P5-00: plus the shield's RBE × the shield left. HP multipliers (rules `unitHpMul`, freeplay scaling)
   * make layers tougher but never add layers, so the current layer counts as its authored RBE
   * (hp × 2 if fortified) scaled by its remaining HP fraction, rounded up; children count their
   * authored RBE. Used for leak cost and `strong` targeting.
   */
  private rbeAt(i: number): number {
    const u = this.store;
    const cu = this.content.units[u.type[i] as number] as (typeof this.content.units)[number];
    const layer = cu.def.hp * ((u.mods[i] as number) & MOD_FORTIFIED ? 2 : 1);
    const max = u.maxHp[i] as number;
    const own = max > 0 ? Math.ceil((layer * (u.hp[i] as number)) / max) : 0;
    // P5-00: the shield's RBE (src/data/rbe.ts) scaled by the shield left, rounded up
    if (cu.shieldRbe > 0) {
      const smax = this.shieldMax(u.type[i] as number);
      const sh = u.shield[i] as number;
      if (smax > 0 && sh > 0) return own + Math.ceil((cu.shieldRbe * sh) / smax) + cu.childRbe;
    }
    return own + cu.childRbe;
  }

  private leak(i: number): void {
    const u = this.store;
    const id = u.id[i] as number;
    const lost = this.rbeAt(i);
    const e = this.events.push('unitLeaked');
    e.unitId = id;
    e.unitType = (
      this.content.units[u.type[i] as number] as (typeof this.content.units)[number]
    ).def.id;
    e.livesLost = lost;
    const lane = this.content.lanes[u.lane[i] as number] as (typeof this.content.lanes)[number];
    e.x = lane.xs[lane.segments] as number;
    e.y = lane.ys[lane.segments] as number;
    e.lane = lane.id;
    const r = this.events.push('unitRemoved');
    r.unitId = id;
    r.reason = 'leaked';
    u.kill(i);
    this.changeLives(-lost, 'leak');
  }

  // ── spatial queries (allocation-free) ───────────────────────────────────────────────────

  /** Rebuild the spatial grid if positions/indices changed since it was built. */
  private ensureGrid(): void {
    if (!this.grid.valid) {
      const u = this.store;
      this.grid.rebuild(u.x, u.y, u.alive, u.count);
    }
  }

  /**
   * Write into `this.near` the index of every live unit whose grid cell overlaps the box (plus
   * every live unit appended since the grid was built). A superset: callers apply the exact test.
   * Returns the count. `this.near` is world-owned scratch; consume it before the next call.
   */
  private nearby(minX: number, minY: number, maxX: number, maxY: number): number {
    this.ensureGrid();
    const u = this.store;
    if (this.near.length < u.count) {
      let cap = this.near.length;
      while (cap < u.count) cap *= 2;
      this.near = new Int32Array(cap);
    }
    const g = this.grid;
    const near = this.near;
    const c0 = g.col(minX);
    const c1 = g.col(maxX);
    const r0 = g.row(minY);
    const r1 = g.row(maxY);
    let n = 0;
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const cell = r * g.cols + c;
        const end = g.start[cell + 1] as number;
        for (let k = g.start[cell] as number; k < end; k++) {
          const i = g.items[k] as number;
          if (u.alive[i] === 1) near[n++] = i;
        }
      }
    }
    for (let i = g.builtCount; i < u.count; i++) if (u.alive[i] === 1) near[n++] = i;
    return n;
  }

  // ── damage pipeline ──────────────────────────────────────────────────────────────────────

  private towerById(id: number): TowerRuntime | null {
    const ts = this.towers;
    for (let t = 0; t < ts.length; t++)
      if ((ts[t] as TowerRuntime).state.id === id) return ts[t] as TowerRuntime;
    return null;
  }

  /**
   * One hit through the damage pipeline (src/sim/behaviors/types.ts "Damage pipeline").
   * `amount` is final for the hit (buffs and scale already applied). `towerId` / `credit` get the
   * pop credit (-1 / null for none). `proj` >= 0: the projectile whose hit list receives the extra
   * children this hit spawns. Returns layers popped, children included.
   */
  private hitUnit(
    i: number,
    amount: number,
    dmg: DamageSpec,
    towerId: number,
    credit: TowerRuntime | null,
    proj: number,
  ): number {
    if (!this.store.isAlive(i) || !(amount > 0)) return 0;
    if (this.hasPhase && this.store.phased[i] === 1) return 0; // P5-00: phased = undamageable
    if (credit) credit.state.used = true;
    if (this.status.active > 0) amount += this.status.bonusDamage(i); // P2-01 vulnerable
    const bit = DAMAGE_BIT[dmg.type];
    const bypass = damageMask(dmg.bypassImmunity);
    return this.damageLayers(i, amount, bit, bypass, dmg, towerId, credit, proj);
  }

  /**
   * Apply `raw` damage to unit slot i, popping layers and carrying overkill into every child
   * (recursing into extra children). `raw` is before per-layer multipliers.
   */
  private damageLayers(
    i: number,
    raw: number,
    bit: number,
    bypass: number,
    dmg: DamageSpec,
    towerId: number,
    credit: TowerRuntime | null,
    proj: number,
  ): number {
    const u = this.store;
    const c = this.content;
    let popped = 0;
    for (;;) {
      const cu = c.units[u.type[i] as number] as (typeof c.units)[number];
      if (cu.immunityMask & bit & ~bypass & ~this.removedImmunities(i)) return popped; // P2-01
      const mods = u.mods[i] as number;
      let mult = 1;
      if (cu.def.boss) mult *= dmg.vsBoss;
      if (mods & MOD_FLYING) mult *= dmg.vsFlying;
      if (mods & MOD_FORTIFIED && dmg.ignoreFortified) mult *= 2;
      let eff = raw * mult;
      if (!(eff > 0)) return popped;
      // P5-00: the layer's shield absorbs first; any damage restarts its recharge delay
      if (this.hasShield && cu.def.shield) {
        u.shieldWait[i] = cu.def.shield.rechargeDelay;
        const sh = u.shield[i] as number;
        if (sh > 0) {
          if (eff < sh) {
            u.shield[i] = sh - eff;
            return popped;
          }
          u.shield[i] = 0;
          eff -= sh;
          const b = this.events.push('unitShieldBreak');
          b.unitId = u.id[i] as number;
          b.unitType = cu.def.id;
          b.x = u.x[i] as number;
          b.y = u.y[i] as number;
          b.towerId = towerId;
          if (!(eff > 0)) return popped;
        }
      }
      // end P5-00
      const hp = u.hp[i] as number;
      if (eff < hp) {
        u.hp[i] = hp - eff;
        if (cu.def.boss) this.emitBossDamaged(i);
        return popped;
      }
      // the layer pops; the leftover goes on as raw damage
      raw = (eff - hp) / mult;
      popped++;
      u.hp[i] = 0;
      if (cu.def.boss) this.emitBossDamaged(i);
      // G2a F6: a regrown layer (or any layer of a unit made by popping one) pays nothing
      const rg = u.regrown[i] as number;
      const cash = rg === 0 ? this.payPop() : 0; // F3: whole dollars via the carry
      if (credit) {
        credit.state.pops++;
        this.addTowerXp(credit, 1, 0); // P5-56
      }
      const kids = cu.children;
      const first = kids[0];
      const pe = this.events.push('layerPopped');
      pe.unitId = u.id[i] as number;
      pe.unitType = cu.def.id;
      pe.towerId = towerId;
      pe.x = u.x[i] as number;
      pe.y = u.y[i] as number;
      pe.cash = cash;
      pe.childType = first ? (c.units[first.type] as (typeof c.units)[number]).def.id : '';
      if (!first) {
        u.kill(i);
        const r = this.events.push('unitRemoved');
        r.unitId = u.id[i] as number;
        r.reason = 'destroyed';
        return popped;
      }
      const childMods = mods & INHERITED_MODS;
      const extraFrom = u.count;
      this.spawnExtraChildren(i, kids, childMods);
      const extraTo = u.count;
      // G2a F6: extra children of a regrown layer are new RBE (pay nothing); the in-place child
      // keeps the rest of the watermark
      if (rg !== 0) for (let e = extraFrom; e < extraTo; e++) u.regrown[e] = -1;
      u.regrown[i] = rg > 0 ? rg - 1 : rg;
      // P4-03: regen never undoes a split. The in-place child's regen ceiling drops to its own
      // type (the extras got theirs in spawnExtraChildren), so a spawn tree never holds more RBE
      // than its round spawn (src/sim/modifiers.ts header).
      if (extraTo > extraFrom && childMods & MOD_REGEN) u.origin[i] = first.type;
      // end P4-03
      // G2a F2: extra children inherit the parent's movement statuses and vulnerable
      if (extraTo > extraFrom && this.status.active > 0)
        this.inheritStatuses(i, extraFrom, extraTo);
      // the first child replaces the parent in place: same id, index and distance
      u.type[i] = first.type;
      const chp = this.layerHp(first.type, childMods);
      u.hp[i] = chp;
      u.maxHp[i] = chp;
      u.mods[i] = childMods;
      u.regen[i] = c.rules.regenInterval; // P2-02: a pop restarts the regen countdown
      // P5-00: the new layer gets its own shield / timers; extras keep the parent's reveal
      if (this.extUnits) this.initLayerExt(i, first.type);
      if (this.hasReveal && u.revealed[i] === 1)
        for (let e = extraFrom; e < extraTo; e++) u.revealed[e] = 1;
      // end P5-00
      if (proj >= 0)
        for (let e = extraFrom; e < extraTo; e++) this.proj.addHit(proj, u.id[e] as number);
      if (!(raw > 0)) return popped;
      for (let e = extraFrom; e < extraTo; e++) {
        popped += this.damageLayers(e, raw, bit, bypass, dmg, towerId, credit, proj);
      }
    }
  }

  /**
   * Append every child of the unit at slot i except the first (which replaces it in place).
   * Extra child j of n (j = 1..n-1) is placed along the lane at offset
   * ±rules.childSpread × ceil(j/2) / ceil((n-1)/2): odd j behind, even j ahead, clamped to the
   * lane. Deterministic (no RNG).
   */
  private spawnExtraChildren(
    i: number,
    kids: readonly { readonly type: number; readonly count: number }[],
    childMods: number,
  ): void {
    const u = this.store;
    let total = 0;
    for (let k = 0; k < kids.length; k++) total += (kids[k] as { count: number }).count;
    if (total < 2) return;
    const laneIdx = u.lane[i] as number;
    const lane = this.content.lanes[laneIdx] as (typeof this.content.lanes)[number];
    const parentId = u.id[i] as number;
    const origin = u.origin[i] as number;
    const d0 = u.distance[i] as number;
    const seg = u.seg[i] as number;
    const spread = this.content.rules.childSpread;
    const half = Math.ceil((total - 1) / 2);
    let j = 0;
    for (let k = 0; k < kids.length; k++) {
      const kid = kids[k] as { type: number; count: number };
      for (let m = 0; m < kid.count; m++, j++) {
        if (j === 0) continue;
        const off = (spread * Math.ceil(j / 2)) / half;
        let d = j % 2 === 1 ? d0 - off : d0 + off;
        d = d < 0 ? 0 : d > lane.length ? lane.length : d;
        this.spawnUnit(
          kid.type,
          childMods & MOD_REGEN ? kid.type : origin, // P4-03: an extra's regen ceiling is its own type
          laneIdx,
          d,
          this.layerHp(kid.type, childMods),
          childMods,
          parentId,
          seg,
        );
      }
    }
  }

  private emitBossDamaged(i: number): void {
    const u = this.store;
    const e = this.events.push('bossDamaged');
    e.unitId = u.id[i] as number;
    e.hp = u.hp[i] as number;
    e.maxHp = u.maxHp[i] as number;
    const type = u.type[i] as number;
    e.unitType = (this.content.units[type] as (typeof this.content.units)[number]).def.id; // P2-02
    e.belowHp = this.bossBelow[type] as number; // P2-02
  }

  /**
   * Status application (P2-01): `ctx.applyStatus`, every `onHit` / `statuses` list and the
   * `applyStatus` effect come through here. Applicability rules (appliesTo, boss freeze, cryo
   * immunity, burn immunity) then the stacking rule: src/sim/status.ts header.
   */
  private applyStatusTo(credit: TowerRuntime | null, ref: number, status: StatusApplication): void {
    const si = this.content.variants.status.index.get(status);
    if (si === undefined) {
      throw new Error('applyStatus: the status is not from the content (pass the def object)');
    }
    if (!this.store.isAlive(ref)) return;
    if (this.hasPhase && this.store.phased[ref] === 1) return; // P5-00: phased = no statuses
    if (!this.statusApplies(status, ref, this.removedImmunities(ref))) return;
    let amount = 0;
    if (status.status === 'burn') {
      amount = credit ? buffedDamage(status.damage.amount, credit.buffs) : status.damage.amount;
    }
    if (!this.status.apply(ref, si, credit ? credit.state.id : -1, amount)) return;
    // P3-02: new or stronger only (a refresh returns false above)
    const u = this.store;
    const e = this.events.push('statusApplied');
    e.unitId = u.id[ref] as number;
    e.status = status.status;
    e.x = u.x[ref] as number;
    e.y = u.y[ref] as number;
    e.towerId = credit ? credit.state.id : -1;
  }

  /** P3-02: `projectileImpact` for projectile i's spec when it detonates (splash/sub-munitions). */
  private impact(i: number, spec: ProjectileSpec, x: number, y: number, expired: boolean): void {
    if (!spec.splash && !spec.onImpact && !spec.onExpire) return;
    const e = this.events.push('projectileImpact');
    e.towerId = this.proj.tower[i] as number;
    e.x = x;
    e.y = y;
    e.visual = spec.visualKey;
    e.expired = expired;
  }

  /**
   * The applicability rules of a status on unit slot `ref` (src/sim/status.ts header):
   * appliesTo, boss freeze (needs `bossSlowFactor`), cryo immunity for freeze, damage immunity
   * for burn. `removed` = immunities removed by vulnerable statuses (the unit's own, or the
   * parent's for an inherited status).
   */
  private statusApplies(status: StatusApplication, ref: number, removed: number): boolean {
    const cu = this.content.units[
      this.store.type[ref] as number
    ] as (typeof this.content.units)[number];
    const boss = cu.def.boss;
    if ((status.appliesTo === 'boss' && !boss) || (status.appliesTo === 'nonBoss' && boss))
      return false;
    if (status.status === 'freeze') {
      if (boss && status.bossSlowFactor === undefined) return false;
      if (cu.immunityMask & DAMAGE_BIT.cryo & ~removed && !status.bypassImmunity) return false;
    } else if (status.status === 'burn') {
      const d = status.damage;
      if (cu.immunityMask & DAMAGE_BIT[d.type] & ~damageMask(d.bypassImmunity) & ~removed)
        return false;
    }
    return true;
  }

  /**
   * G2a F2: extra children [from, to) of the unit at slot `parent` (just appended by a pop)
   * inherit its freeze / stun / slow / vulnerable entries (not burn), re-checked per child.
   */
  private inheritStatuses(parent: number, from: number, to: number): void {
    this.inheritRemoved = this.removedImmunities(parent);
    for (let e = from; e < to; e++) {
      this.inheritChild = e;
      this.status.inherit(parent, e, this.inheritAccept);
    }
  }

  // ── projectiles (tick step 6) ────────────────────────────────────────────────────────────

  private stepProjectiles(): void {
    const p = this.proj;
    if (p.count === 0) return;
    const specs = this.content.projectileSpecs;
    const w = this.content.map.size.w;
    const h = this.content.map.size.h;
    for (let i = 0; i < p.count; i++) {
      if (p.alive[i] !== 1) continue;
      const spec = specs[p.spec[i] as number] as ProjectileSpec;
      if (spec.homing && (p.homing[i] as number) >= 0) {
        const r = this.store.indexOf(p.homing[i] as number);
        if (r < 0) p.homing[i] = -1;
        // G1-delta D1 (P2-01): a target this shot can no longer hit (popped into an immune
        // layer, out of domain) is let go at once, so the shot flies straight on
        else if (
          !this.projectileCanHit(
            i,
            r,
            DAMAGE_BIT[spec.damage.type],
            damageMask(spec.damage.bypassImmunity),
          )
        )
          p.homing[i] = -1;
        else {
          const dx = (this.store.x[r] as number) - (p.x[i] as number);
          const dy = (this.store.y[r] as number) - (p.y[i] as number);
          const len = Math.sqrt(dx * dx + dy * dy);
          if (len > 0) {
            p.dirX[i] = dx / len;
            p.dirY[i] = dy / len;
          }
        }
      }
      const x0 = p.x[i] as number;
      const y0 = p.y[i] as number;
      const step = spec.speed * DT;
      const x1 = x0 + (p.dirX[i] as number) * step;
      const y1 = y0 + (p.dirY[i] as number) * step;
      p.prevX[i] = x0;
      p.prevY[i] = y0;
      p.x[i] = x1;
      p.y[i] = y1;
      this.collide(i, spec, x0, y0, x1, y1);
      if (p.alive[i] !== 1) continue;
      const life = (p.life[i] as number) - DT;
      p.life[i] = life;
      const m = this.content.maxUnitSize + spec.radius;
      const out = x1 < -m || y1 < -m || x1 > w + m || y1 > h + m;
      if (life <= 1e-9 || out) {
        p.kill(i);
        if (!out) this.impact(i, spec, x1, y1, true); // P3-02
        // G2a F4.2: airburst where the lifetime ran out (not off the map)
        if (!out && life <= 1e-9 && spec.onExpire) this.spawnSubmunitions(i, spec.onExpire, x1, y1);
      }
    }
  }

  /** Can projectile i collide with unit slot k? Domain, immunity, and not already hit. */
  private projectileCanHit(i: number, k: number, bit: number, bypass: number): boolean {
    const u = this.store;
    if (u.alive[k] !== 1) return false;
    if (this.hasPhase && u.phased[k] === 1) return false; // P5-00: shots pass through
    const p = this.proj;
    const domain = (u.mods[k] as number) & MOD_FLYING ? HIT_AIR : HIT_GROUND;
    if (((p.targets[i] as number) & domain) === 0) return false;
    const immune = (this.content.units[u.type[k] as number] as (typeof this.content.units)[number])
      .immunityMask;
    if (immune & bit & ~bypass & ~this.removedImmunities(k)) return false; // P2-01
    return !p.hasHit(i, u.id[k] as number);
  }

  /**
   * Swept collision of projectile i over (x0,y0)→(x1,y1): every unit whose hitbox (size + spec
   * radius) the segment touches, hit in order along the segment (ties: store order), until
   * pierce runs out.
   */
  private collide(
    i: number,
    spec: ProjectileSpec,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): void {
    const p = this.proj;
    const u = this.store;
    const c = this.content;
    const bit = DAMAGE_BIT[spec.damage.type];
    const bypass = damageMask(spec.damage.bypassImmunity);
    const slack = spec.radius + c.maxUnitSize;
    const n = this.nearby(
      (x0 < x1 ? x0 : x1) - slack,
      (y0 < y1 ? y0 : y1) - slack,
      (x0 > x1 ? x0 : x1) + slack,
      (y0 > y1 ? y0 : y1) + slack,
    );
    if (n === 0) return;
    const sx = x1 - x0;
    const sy = y1 - y0;
    const len2 = sx * sx + sy * sy;
    if (this.cand.length < n) {
      let cap = this.cand.length;
      while (cap < n) cap *= 2;
      this.cand = new Int32Array(cap);
      this.candT = new Float64Array(cap);
    }
    const cand = this.cand;
    const candT = this.candT;
    let m = 0;
    for (let q = 0; q < n; q++) {
      const k = this.near[q] as number;
      if (!this.projectileCanHit(i, k, bit, bypass)) continue;
      const ux = (u.x[k] as number) - x0;
      const uy = (u.y[k] as number) - y0;
      let t = len2 > 0 ? (ux * sx + uy * sy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = ux - sx * t;
      const ey = uy - sy * t;
      const reach =
        spec.radius + (c.units[u.type[k] as number] as (typeof c.units)[number]).def.size;
      if (ex * ex + ey * ey > reach * reach) continue;
      // insertion by (t, index)
      let j = m++;
      while (
        j > 0 &&
        ((candT[j - 1] as number) > t ||
          ((candT[j - 1] as number) === t && (cand[j - 1] as number) > k))
      ) {
        cand[j] = cand[j - 1] as number;
        candT[j] = candT[j - 1] as number;
        j--;
      }
      cand[j] = k;
      candT[j] = t;
    }
    if (m === 0) return;
    const towerId = p.tower[i] as number;
    const credit = this.towerById(towerId);
    for (let q = 0; q < m && (p.pierce[i] as number) > 0; q++) {
      const k = cand[q] as number;
      // an earlier hit's splash may have changed or destroyed this unit
      if (!this.projectileCanHit(i, k, bit, bypass)) continue;
      p.addHit(i, u.id[k] as number);
      p.pierce[i] = (p.pierce[i] as number) - 1;
      const hx = u.x[k] as number;
      const hy = u.y[k] as number;
      const hitId = u.id[k] as number;
      // F3: a homing shot stops steering once it has hit its target (the unit keeps its id
      // through pops, and a unit in the hit list can't be hit again): it flies straight on
      if ((p.homing[i] as number) === hitId) p.homing[i] = -1;
      // F2: every unit spawned from here on is a child of this hit; splash must skip them
      const firstNewId = this.s.nextUnitId;
      const from = u.count; // G2a F2: slots of the children this hit spawns
      this.hitUnit(k, p.damage[i] as number, spec.damage, towerId, credit, i);
      if (spec.onHit.length > 0) {
        for (let s = 0; s < spec.onHit.length; s++) {
          if (u.alive[k] === 1) this.applyStatusTo(credit, k, spec.onHit[s] as StatusApplication);
        }
        this.statusesToSpawned(credit, from, spec.onHit);
      }
      this.impact(i, spec, hx, hy, false); // P3-02 (before splash, so audio leads the pops)
      if (spec.splash) this.splash(i, spec, hx, hy, hitId, firstNewId, towerId, credit);
      // G2a F4.2: cluster sub-munitions at the impact point, after damage/statuses/splash
      if (spec.onImpact) this.spawnSubmunitions(i, spec.onImpact, hx, hy);
    }
    if ((p.pierce[i] as number) <= 0) p.kill(i);
  }

  /**
   * Splash from projectile i's hit at (x, y): up to `splashPierce` OTHER live units within
   * `splash.radius` (+ unit size) take the splash damage, picked in store order. "Other" means
   * neither the unit hit directly (`exceptId`, which keeps its id through pops) nor any unit the
   * direct hit spawned (id >= `firstNewId`, the world's next unit id before the direct hit; G1
   * F2), so the blast sees the stack as it was when the shot landed. Same domain rule as the
   * projectile; immune units are skipped. Children the splash spawns are not added to the
   * projectile's hit list (the splash pass is query-then-damage, so it never hits them either).
   */
  private splash(
    i: number,
    spec: ProjectileSpec,
    x: number,
    y: number,
    exceptId: number,
    firstNewId: number,
    towerId: number,
    credit: TowerRuntime | null,
  ): void {
    const sp = spec.splash;
    if (!sp) return;
    const dmg = sp.damage ?? spec.damage;
    const amount = this.proj.splashDamage[i] as number;
    const limit = this.proj.splashPierce[i] as number;
    if (!(amount > 0) || limit <= 0) return;
    const u = this.store;
    const c = this.content;
    const bit = DAMAGE_BIT[dmg.type];
    const bypass = damageMask(dmg.bypassImmunity);
    const targets = this.proj.targets[i] as number;
    const slack = sp.radius + c.maxUnitSize;
    const n = this.nearby(x - slack, y - slack, x + slack, y + slack);
    const near = this.near;
    let m = 0;
    for (let q = 0; q < n; q++) {
      const k = near[q] as number;
      const uid = u.id[k] as number;
      if (uid === exceptId || uid >= firstNewId) continue;
      if (this.hasPhase && u.phased[k] === 1) continue; // P5-00
      const domain = (u.mods[k] as number) & MOD_FLYING ? HIT_AIR : HIT_GROUND;
      if ((targets & domain) === 0) continue;
      const cu = c.units[u.type[k] as number] as (typeof c.units)[number];
      if (cu.immunityMask & bit & ~bypass & ~this.removedImmunities(k)) continue; // P2-01
      const dx = (u.x[k] as number) - x;
      const dy = (u.y[k] as number) - y;
      const reach = sp.radius + cu.def.size;
      if (dx * dx + dy * dy > reach * reach) continue;
      near[m++] = k;
    }
    sortIndices(near, m);
    const hits = m < limit ? m : limit;
    const onHit = sp.onHit; // G2a F4.1
    // `near` is reused by nobody inside hitUnit / applyStatusTo (no queries), so it is safe to
    // read while hitting
    for (let q = 0; q < hits; q++) {
      const k = near[q] as number;
      const from = u.count;
      this.hitUnit(k, amount, dmg, towerId, credit, -1);
      if (onHit.length === 0) continue;
      for (let s = 0; s < onHit.length; s++) {
        if (u.alive[k] === 1) this.applyStatusTo(credit, k, onHit[s] as StatusApplication);
      }
      this.statusesToSpawned(credit, from, onHit);
    }
  }

  /** G2a F2: apply `statuses` to every live unit appended since slot `from` (a hit's children). */
  private statusesToSpawned(
    credit: TowerRuntime | null,
    from: number,
    statuses: readonly StatusApplication[],
  ): void {
    const u = this.store;
    for (let r = from; r < u.count; r++) {
      for (let s = 0; s < statuses.length; s++) {
        if (u.alive[r] === 1) this.applyStatusTo(credit, r, statuses[s] as StatusApplication);
      }
    }
  }

  /**
   * G2a F4.2: spawn `sub.count` sub-munitions of projectile i at (x, y), fanned over
   * `sub.spreadDeg` around i's direction (360 = ring, first straight ahead), as projectiles of
   * the same tower (current buffs, neutral if sold), same domain, each starting with a copy of
   * i's hit list. Appended to the pool, so they move and collide later in this same tick step.
   * No `projectileFired` (no muzzle): the renderer sees them in `world.projectiles`.
   */
  private spawnSubmunitions(i: number, sub: Submunition, x: number, y: number): void {
    const p = this.proj;
    const spec = sub.projectile as ProjectileSpec;
    const si = this.content.specIndex.get(spec) as number;
    const towerId = p.tower[i] as number;
    const t = this.towerById(towerId);
    const b = t ? t.buffs : this.noBuffs;
    const dx = p.dirX[i] as number;
    const dy = p.dirY[i] as number;
    const targets = p.targets[i] as number;
    const n = sub.count;
    const full = sub.spreadDeg >= 360;
    const step = n === 1 ? 0 : full ? 360 / n : sub.spreadDeg / (n - 1);
    const first = n === 1 || full ? 0 : -sub.spreadDeg / 2;
    for (let k = 0; k < n; k++) {
      const a = first + step * k;
      const c = a === 0 ? 1 : cosDeg(a);
      const s = a === 0 ? 0 : sinDeg(a);
      const j = p.add(this.s.nextProjectileId++);
      this.initProjectile(j, towerId, si, spec, x, y, dx * c - dy * s, dx * s + dy * c, b, targets);
      p.copyHits(i, j);
    }
  }

  // ── P2-02: modifiers, freeplay scaling, drones ──────────────────────────────────────────

  /**
   * Regen (tick step 7, round phase, before movement; src/sim/modifiers.ts). A live MOD_REGEN unit
   * below its origin counts down `regen[i]`; at 0 it grows one layer (`regenParent`) at full HP,
   * keeps its id, position and modifiers, and restarts the countdown. Emits `unitRegrew`.
   * Allocation-free.
   */
  private stepRegen(): void {
    const u = this.store;
    const c = this.content;
    const n = c.units.length;
    const interval = c.rules.regenInterval;
    for (let i = 0; i < u.count; i++) {
      if (u.alive[i] !== 1 || ((u.mods[i] as number) & MOD_REGEN) === 0) continue;
      const type = u.type[i] as number;
      const up = regenParent(this.regenTable, n, u.origin[i] as number, type);
      if (up < 0) continue;
      const left = (u.regen[i] as number) - DT;
      if (left > 1e-9) {
        u.regen[i] = left;
        continue;
      }
      u.type[i] = up;
      const hp = this.layerHp(up, u.mods[i] as number);
      u.hp[i] = hp;
      u.maxHp[i] = hp;
      u.regen[i] = interval;
      if (this.extUnits) this.initLayerExt(i, up); // P5-00: the new layer's shield / timers
      const rg = u.regrown[i] as number; // G2a F6: the grown layer pays no pop cash
      if (rg >= 0) u.regrown[i] = rg + 1;
      const e = this.events.push('unitRegrew');
      e.unitId = u.id[i] as number;
      e.unitType = (c.units[up] as (typeof c.units)[number]).def.id;
    }
  }

  /** Recompute the round's scaling (freeplay + difficulty late scaling) from the state. */
  private updateScaling(): void {
    const s = this.s;
    const c = this.content;
    const before = this.scaling.hpMul;
    // G2a: sandbox scales like freeplay past the final round (sandboxSkipToRound)
    const fp = s.freeplay || this.mode === 'sandbox';
    roundScaling(
      c.rules,
      s.round,
      c.difficulty.finalRound,
      fp,
      this.scaling,
      c.difficulty.lateScaling, // G4-fix-balance-2
    );
    this.scaling.speedMul *= this.ruleMods.unitSpeedMul; // P5-58 (Daily "Fast units")
    this.scaling.popCash *= this.ruleMods.popCashMul; // P5-58 (Deflation, Half Cash)
    if (this.scaling.hpMul !== before) this.bossBelow = this.computeBossBelow();
  }

  /** `bossBelow[t]` = full HP (current scaling, unfortified) of every boss layer inside type t. */
  private computeBossBelow(): Float64Array {
    const units = this.content.units;
    const out = new Float64Array(units.length).fill(-1);
    const below = (t: number): number => {
      if ((out[t] as number) >= 0) return out[t] as number;
      let sum = 0;
      for (const ch of (units[t] as (typeof units)[number]).children) {
        const cu = units[ch.type] as (typeof units)[number];
        sum += ch.count * ((cu.def.boss ? this.layerHp(ch.type, 0) : 0) + below(ch.type));
      }
      out[t] = sum;
      return sum;
    };
    for (let t = 0; t < units.length; t++) below(t);
    return out;
  }

  /** Visual keys of every drone behavior the content can produce (render atlas frames). */
  private internDroneKeys(): void {
    const add = (b: { kind: string; visualKey?: string }): void => {
      if (b.kind !== 'drone' || !b.visualKey || this.droneKeyIndex.has(b.visualKey)) return;
      this.droneKeyIndex.set(b.visualKey, this.droneKeys.length);
      this.droneKeys.push(b.visualKey);
    };
    const scan = (l: TowerLoadout): void => {
      for (const b of l.behaviors) add(b);
      for (const a of l.abilities)
        for (const fx of a.effects) if (fx.effect === 'addBehavior') add(fx.behavior);
    };
    for (const t of this.content.towers.values()) for (const l of t.loadouts) if (l) scan(l);
    for (const v of this.content.variants.heroes.values())
      // P3-02: every level and variant
      for (const row of v.table) if (row) for (const l of row) scan(l);
  }

  /** Rebuild `world.drones` from the drone behaviors' states (after tick step 5, and restore). */
  private refreshDrones(): void {
    const d = this.droneStore;
    d.count = 0;
    for (let t = 0; t < this.towers.length; t++) {
      const rt = this.towers[t] as TowerRuntime;
      const defs = rt.loadout.behaviors;
      for (let b = 0; b < defs.length; b++) {
        const def = defs[b] as (typeof defs)[number];
        if (def.kind !== 'drone') continue;
        const st = (rt.state.behaviors[b] as BehaviorSlot).state as DroneState;
        writeDrones(st, rt.state.id, b, this.droneKeyIndex.get(def.visualKey) ?? 0, d);
      }
    }
  }

  // ── end P2-02 ──

  // ── P5-00: unit extensions (shield, phase, heal, trail), pull, cone, reveal ──────────────

  /**
   * P5-00: full shield HP of a layer of `type` (0 if its def has no shield), scaled like layer HP
   * (`rules.unitHpMul`, freeplay). Views draw `units.shield[i] / shieldMax(units.type[i])`.
   */
  shieldMax(type: number): number {
    const sd = (this.content.units[type] as (typeof this.content.units)[number] | undefined)?.def
      .shield;
    return sd ? this.scaledHp(sd.hp) : 0;
  }

  /** Does any tower loadout, ability `addBehavior` or hero level of the content use `kind`? */
  private usesKind(kind: BehaviorKind): boolean {
    const scan = (l: TowerLoadout): boolean =>
      l.behaviors.some((b) => b.kind === kind) ||
      l.abilities.some((a) =>
        a.effects.some((fx) => fx.effect === 'addBehavior' && fx.behavior.kind === kind),
      );
    for (const t of this.content.towers.values())
      for (const l of t.loadouts) if (l && scan(l)) return true;
    for (const v of this.content.variants.heroes.values())
      for (const row of v.table) if (row) for (const l of row) if (scan(l)) return true;
    return false;
  }

  /**
   * A slot just got a new layer of `type` (spawn, pop in place, regen or heal growth): full
   * shield, recharge ready, phase / heal / trail timers restart, phased flag recomputed. Keeps
   * `trailOwner` and `pullCd` (they belong to the unit, not the layer).
   */
  private initLayerExt(i: number, type: number): void {
    const u = this.store;
    const def = (this.content.units[type] as (typeof this.content.units)[number]).def;
    u.shield[i] = def.shield ? this.scaledHp(def.shield.hp) : 0;
    u.shieldWait[i] = 0;
    u.phaseT[i] = 0;
    u.healT[i] = 0;
    u.trailT[i] = 0;
    u.phased[i] = def.phase ? (this.phasedNow(i, def) ? 1 : 0) : 0;
  }

  /** Is unit slot i (current layer def `def`) phased right now? */
  private phasedNow(i: number, def: UnitDef): boolean {
    const ph = def.phase;
    if (!ph) return false;
    const u = this.store;
    if (ph.mode === 'timed') {
      const cycle = ph.off + ph.on;
      const t = u.phaseT[i] as number;
      const m = t - Math.floor(t / cycle) * cycle;
      return m >= ph.off - 1e-9;
    }
    const lane = this.content.lanes[u.lane[i] as number] as LanePath;
    const f = lane.length > 0 ? (u.distance[i] as number) / lane.length : 0;
    const rs = ph.ranges;
    for (let k = 0; k < rs.length; k++) {
      const r = rs[k] as readonly [number, number];
      if (f >= r[0] && f <= r[1]) return true;
    }
    return false;
  }

  /** Tick step 7, after movement: recompute `phased`; `unitPhase` on every change. */
  private refreshPhased(): void {
    const u = this.store;
    const c = this.content;
    for (let i = 0; i < u.count; i++) {
      if (u.alive[i] !== 1) continue;
      const def = (c.units[u.type[i] as number] as (typeof c.units)[number]).def;
      const now = def.phase && this.phasedNow(i, def) ? 1 : 0;
      if (now === u.phased[i]) continue;
      u.phased[i] = now;
      const e = this.events.push('unitPhase');
      e.unitId = u.id[i] as number;
      e.phased = now === 1;
      e.x = u.x[i] as number;
      e.y = u.y[i] as number;
    }
  }

  /**
   * Tick step 4 (every phase, after the buffs): clear `revealed`, then every `reveal` behavior
   * marks the live units within its radius (centre to edge) and, with `strip`, removes their camo
   * for good. Towers in ascending id, behaviors in loadout order, units in store order.
   */
  private stepReveal(): void {
    const u = this.store;
    const c = this.content;
    u.revealed.fill(0, 0, u.count);
    for (let t = 0; t < this.towers.length; t++) {
      const rt = this.towers[t] as TowerRuntime;
      const defs = rt.loadout.behaviors;
      for (let b = 0; b < defs.length; b++) {
        const def = defs[b] as (typeof defs)[number];
        if (def.kind !== 'reveal') continue;
        const r = def.radius ?? buffedRange(rt.loadout.range, rt.buffs);
        const x = rt.state.x;
        const y = rt.state.y;
        const slack = r + c.maxUnitSize;
        const n = this.nearby(x - slack, y - slack, x + slack, y + slack);
        for (let q = 0; q < n; q++) {
          const k = this.near[q] as number;
          const reach = r + (c.units[u.type[k] as number] as (typeof c.units)[number]).def.size;
          const dx = (u.x[k] as number) - x;
          const dy = (u.y[k] as number) - y;
          if (dx * dx + dy * dy > reach * reach) continue;
          u.revealed[k] = 1;
          if (def.strip) u.mods[k] = (u.mods[k] as number) & ~MOD_CAMO;
        }
      }
    }
  }

  /**
   * Tick step 7 (round phase), before movement, store order over the units alive at its start
   * (trail spawns appended here wait for the next tick): pull immunity countdown, shield
   * recharge, timed-phase clock, heal pulses, trail spawns. Allocation-free.
   */
  private stepUnitExt(): void {
    const u = this.store;
    const c = this.content;
    const n = u.count;
    for (let i = 0; i < n; i++) {
      if (u.alive[i] !== 1) continue;
      if (this.hasPull) {
        const cd = u.pullCd[i] as number;
        if (cd > 0) u.pullCd[i] = cd - DT > 1e-9 ? cd - DT : 0;
      }
      if (!this.extUnits) continue;
      const def = (c.units[u.type[i] as number] as (typeof c.units)[number]).def;
      const sd = def.shield;
      if (sd) {
        const max = this.scaledHp(sd.hp);
        const sh = u.shield[i] as number;
        if (sh < max) {
          const wait = (u.shieldWait[i] as number) - DT;
          if (wait > 1e-9) u.shieldWait[i] = wait;
          else {
            u.shieldWait[i] = 0;
            const next = sh + sd.rechargeRate * DT;
            u.shield[i] = next < max ? next : max;
          }
        }
      }
      if (def.phase && def.phase.mode === 'timed') u.phaseT[i] = (u.phaseT[i] as number) + DT;
      const ha = def.healAura;
      if (ha) {
        const t = (u.healT[i] as number) + DT;
        if (t >= ha.interval - 1e-9) {
          u.healT[i] = t - ha.interval;
          this.healPulse(i, ha.radius, ha.layers);
        } else u.healT[i] = t;
      }
      const st = def.spawnTrail;
      if (st) {
        const t = (u.trailT[i] as number) + DT;
        // G5-D1: over the soft cap a due trail spawn waits (timer held at due)
        if (t >= st.interval - 1e-9 && this.overSoftCap()) u.trailT[i] = st.interval;
        else if (t >= st.interval - 1e-9) {
          u.trailT[i] = t - st.interval;
          this.trailSpawn(i, st.count, st.maxAlive ?? 0);
        } else u.trailT[i] = t;
      }
    }
  }

  /**
   * One heal pulse of the healer at slot h: every OTHER live non-boss unit within `radius`
   * (centre to edge), in store order, gets up to `layers` layers back (refill a damaged layer to
   * full HP, else grow one layer toward its origin, as regen; grown layers pay no pop cash).
   * G5-D1: growth stops below a SPLIT layer (`buildSplitTable`): a heal restores a unit's own
   * single-child layers but never re-merges children into their parent (no self-replication).
   */
  private healPulse(h: number, radius: number, layers: number): void {
    const u = this.store;
    const c = this.content;
    const hx = u.x[h] as number;
    const hy = u.y[h] as number;
    const slack = radius + c.maxUnitSize;
    const m = this.nearby(hx - slack, hy - slack, hx + slack, hy + slack);
    const near = this.near;
    sortIndices(near, m); // store order (nothing below queries, so `near` stays ours)
    const nt = c.units.length;
    let healed = 0;
    for (let q = 0; q < m; q++) {
      const k = near[q] as number;
      if (k === h || u.alive[k] !== 1) continue;
      let cu = c.units[u.type[k] as number] as (typeof c.units)[number];
      if (cu.def.boss) continue;
      const dx = (u.x[k] as number) - hx;
      const dy = (u.y[k] as number) - hy;
      const reach = radius + cu.def.size;
      if (dx * dx + dy * dy > reach * reach) continue;
      let left = layers;
      let any = false;
      while (left > 0) {
        if ((u.hp[k] as number) < (u.maxHp[k] as number)) {
          u.hp[k] = u.maxHp[k] as number;
        } else {
          const up = regenParent(this.regenTable, nt, u.origin[k] as number, u.type[k] as number);
          if (up < 0) break;
          cu = c.units[up] as (typeof c.units)[number];
          if (cu.def.boss) break; // never heal into a boss layer
          if (this.splitTable[up] === 1) break; // G5-D1: a heal never undoes a split
          u.type[k] = up;
          const hp = this.layerHp(up, u.mods[k] as number);
          u.hp[k] = hp;
          u.maxHp[k] = hp;
          const rg = u.regrown[k] as number; // G2a F6: a grown layer pays no pop cash
          if (rg >= 0) u.regrown[k] = rg + 1;
          this.initLayerExt(k, up);
          const g = this.events.push('unitRegrew');
          g.unitId = u.id[k] as number;
          g.unitType = cu.def.id;
        }
        left--;
        any = true;
      }
      if (any) healed++;
    }
    const e = this.events.push('unitHeal');
    e.unitId = u.id[h] as number;
    e.x = hx;
    e.y = hy;
    e.radius = radius;
    e.healed = healed;
  }

  /**
   * Trail spawn of the spawner at slot i: `count` units of its trail type at its lane position,
   * the j-th `rules.childSpread × j / (count - 1)` px behind it (clamped at the lane start), with
   * its inherited modifiers, `trailOwner` = its id, paying no pop cash (`regrown` -1). With
   * `maxAlive` > 0, only as many as keep its live trail spawns at or below it.
   */
  private trailSpawn(i: number, count: number, maxAlive: number): void {
    const u = this.store;
    const type = this.trailType[u.type[i] as number] as number;
    if (type < 0) return;
    const id = u.id[i] as number;
    let room = count;
    if (maxAlive > 0) {
      let alive = 0;
      for (let k = 0; k < u.count; k++) if (u.alive[k] === 1 && u.trailOwner[k] === id) alive++;
      room = maxAlive - alive < count ? maxAlive - alive : count;
    }
    if (room <= 0) return;
    const laneIdx = u.lane[i] as number;
    const d0 = u.distance[i] as number;
    const seg = u.seg[i] as number;
    const mods = (u.mods[i] as number) & INHERITED_MODS;
    const spread = this.content.rules.childSpread;
    for (let j = 0; j < room; j++) {
      const off = count > 1 ? (spread * j) / (count - 1) : 0;
      const d = d0 - off > 0 ? d0 - off : 0;
      const k = this.spawnUnit(type, type, laneIdx, d, this.layerHp(type, mods), mods, id, seg);
      u.trailOwner[k] = id;
      u.regrown[k] = -1;
    }
    const e = this.events.push('unitSpawnTrail');
    e.unitId = id;
    e.unitType = (this.content.units[type] as (typeof this.content.units)[number]).def.id;
    e.count = room;
    e.x = u.x[i] as number;
    e.y = u.y[i] as number;
  }

  /** `ctx.pullUnit` (see BehaviorContext). */
  private pull(
    self: TowerSelf,
    ref: number,
    distance: number,
    bossMul: number,
    regrab: number,
  ): boolean {
    const u = this.store;
    if (!u.isAlive(ref) || u.phased[ref] === 1 || (u.pullCd[ref] as number) > 0) return false;
    this.markUsed(self);
    const c = this.content;
    const cu = c.units[u.type[ref] as number] as (typeof c.units)[number];
    const back = cu.def.boss ? distance * bossMul : distance;
    const d0 = u.distance[ref] as number;
    const d = d0 - back > 0 ? d0 - back : 0;
    u.pullCd[ref] = regrab;
    if (d === d0) return true;
    const lane = c.lanes[u.lane[ref] as number] as LanePath;
    const seg = lane.locate(d, u.seg[ref] as number);
    u.distance[ref] = d;
    u.seg[ref] = seg;
    u.x[ref] = lane.xAt(d, seg);
    u.y[ref] = lane.yAt(d, seg);
    this.grid.invalidate(); // positions changed: later queries this tick rebuild the grid
    return true;
  }

  /**
   * Units whose hitbox touches the arc at (x, y) around (dx, dy) (normalized), `angle` degrees
   * wide in total and `length` long, nearest first (ties: store order), into `out`; returns the
   * count (truncated to `out.length`). Filter: `self` → `targetable`, else `affects`.
   * Inside = centre in the wedge (within length + size), or within size of either edge segment.
   */
  private coneQuery(
    x: number,
    y: number,
    dx: number,
    dy: number,
    angle: number,
    length: number,
    self: TowerSelf | null,
    targets: number,
    seesCamo: boolean,
    bit: number,
    bypass: number,
    out: Int32Array,
  ): number {
    const u = this.store;
    const c = this.content;
    const slack = length + c.maxUnitSize;
    const n = this.nearby(x - slack, y - slack, x + slack, y + slack);
    if (this.cand.length < n) {
      let cap = this.cand.length;
      while (cap < n) cap *= 2;
      this.cand = new Int32Array(cap);
      this.candT = new Float64Array(cap);
    }
    const full = angle >= 360;
    const half = angle / 2;
    const ch = cosDeg(half);
    const sh = sinDeg(half);
    // edge directions: dir rotated by ±half
    const e1x = dx * ch - dy * sh;
    const e1y = dx * sh + dy * ch;
    const e2x = dx * ch + dy * sh;
    const e2y = -dx * sh + dy * ch;
    const cand = this.cand;
    const candT = this.candT;
    let m = 0;
    for (let q = 0; q < n; q++) {
      const k = this.near[q] as number;
      if (
        self
          ? !this.targetable(k, self, bit, bypass)
          : !this.affects(k, targets, seesCamo, bit, bypass)
      )
        continue;
      const size = (c.units[u.type[k] as number] as (typeof c.units)[number]).def.size;
      const ux = (u.x[k] as number) - x;
      const uy = (u.y[k] as number) - y;
      const d2 = ux * ux + uy * uy;
      const reach = length + size;
      if (d2 > reach * reach) continue;
      const len = Math.sqrt(d2);
      let inside = full || len <= size || ux * dx + uy * dy >= len * ch;
      if (!inside) {
        let t = ux * e1x + uy * e1y;
        t = t < 0 ? 0 : t > length ? length : t;
        let ex = ux - e1x * t;
        let ey = uy - e1y * t;
        inside = ex * ex + ey * ey <= size * size;
        if (!inside) {
          t = ux * e2x + uy * e2y;
          t = t < 0 ? 0 : t > length ? length : t;
          ex = ux - e2x * t;
          ey = uy - e2y * t;
          inside = ex * ex + ey * ey <= size * size;
        }
      }
      if (!inside) continue;
      let j = m++;
      while (
        j > 0 &&
        ((candT[j - 1] as number) > len ||
          ((candT[j - 1] as number) === len && (cand[j - 1] as number) > k))
      ) {
        cand[j] = cand[j - 1] as number;
        candT[j] = candT[j - 1] as number;
        j--;
      }
      cand[j] = k;
      candT[j] = len;
    }
    const k = m < out.length ? m : out.length;
    for (let q = 0; q < k; q++) out[q] = cand[q] as number;
    return k;
  }
  // ── end P5-00 ─────────────────────────────────────────────────────────────────────────────

  // ── behavior context ─────────────────────────────────────────────────────────────────────

  private targetable(i: number, self: TowerSelf, dmgBit: number, bypass: number): boolean {
    const u = this.store;
    if (u.alive[i] !== 1) return false;
    if (u.phased[i] === 1) return false; // P5-00 (0 unless the content has phasing)
    const mods = u.mods[i] as number;
    const flying = (mods & MOD_FLYING) !== 0;
    const targets = self.loadout.targets;
    if (flying ? targets === 'ground' : targets === 'air') return false;
    if (
      mods & MOD_CAMO &&
      !(self.loadout.camoDetection || self.buffs.grantCamo) &&
      u.revealed[i] !== 1 // P5-00: a `reveal` behavior shows it to everyone
    )
      return false;
    if (dmgBit !== 0) {
      const immune = (
        this.content.units[u.type[i] as number] as (typeof this.content.units)[number]
      ).immunityMask;
      if (immune & dmgBit && !(bypass & dmgBit) && !(this.removedImmunities(i) & dmgBit))
        return false; // P2-01: vulnerable removes immunities for targeting too
    }
    return true;
  }

  private makeContext(): BehaviorContext {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const world = this;
    const dmgBitOf = (d: DamageSpec | null): number => (d ? DAMAGE_BIT[d.type] : 0);
    const bypassOf = (d: DamageSpec | null): number => (d ? damageMask(d.bypassImmunity) : 0);
    return {
      get tick() {
        return world.s.tick;
      },
      get inRound() {
        return world.s.phase === 'round';
      },
      get roundTime() {
        return world.s.round > 0 ? world.s.roundTick * DT : 0; // G2a
      },
      dt: DT,
      rng: world.#rng,
      units: world.store,
      findTarget(self, x, y, range, mode, damage, exclude, excludeCount, idBelow): UnitRef {
        const u = world.store;
        const c = world.content;
        const nx = exclude ? (excludeCount ?? 0) : 0; // P2-01 exclusions
        const below = idBelow ?? Number.POSITIVE_INFINITY;
        const dmgBit = dmgBitOf(damage);
        const bypass = bypassOf(damage);
        const slack = range + c.maxUnitSize;
        const n = world.nearby(x - slack, y - slack, x + slack, y + slack);
        const near = world.near;
        let best = NO_UNIT;
        let bestA = 0;
        let bestB = 0;
        for (let q = 0; q < n; q++) {
          const i = near[q] as number;
          if (!world.targetable(i, self, dmgBit, bypass)) continue;
          // P2-01
          const uid = u.id[i] as number;
          if (uid >= below) continue;
          if (nx > 0) {
            let skip = false;
            for (let e = 0; e < nx && !skip; e++) skip = (exclude as Int32Array)[e] === uid;
            if (skip) continue;
          }
          // end P2-01
          const cu = c.units[u.type[i] as number] as (typeof c.units)[number];
          const dx = (u.x[i] as number) - x;
          const dy = (u.y[i] as number) - y;
          const d2 = dx * dx + dy * dy;
          const reach = range + cu.def.size;
          if (d2 > reach * reach) continue;
          const lane = c.lanes[u.lane[i] as number] as (typeof c.lanes)[number];
          const remaining = lane.length - (u.distance[i] as number);
          // Higher (a, b) is better; then lower id.
          let a: number;
          let b = 0;
          if (mode === 'first') a = -remaining;
          else if (mode === 'last') a = remaining;
          else if (mode === 'strong') {
            a = world.rbeAt(i);
            b = -remaining;
          } else a = -d2;
          if (
            best === NO_UNIT ||
            a > bestA ||
            (a === bestA &&
              (b > bestB || (b === bestB && (u.id[i] as number) < (u.id[best] as number))))
          ) {
            best = i;
            bestA = a;
            bestB = b;
          }
        }
        return best;
      },
      queryRadius(self, x, y, radius, damage, out): number {
        const u = world.store;
        const c = world.content;
        const dmgBit = dmgBitOf(damage);
        const bypass = bypassOf(damage);
        const slack = radius + c.maxUnitSize;
        const n = world.nearby(x - slack, y - slack, x + slack, y + slack);
        const near = world.near;
        let m = 0;
        for (let q = 0; q < n; q++) {
          const i = near[q] as number;
          if (!world.targetable(i, self, dmgBit, bypass)) continue;
          const cu = c.units[u.type[i] as number] as (typeof c.units)[number];
          const dx = (u.x[i] as number) - x;
          const dy = (u.y[i] as number) - y;
          const reach = radius + cu.def.size;
          if (dx * dx + dy * dy > reach * reach) continue;
          near[m++] = i;
        }
        // store order; truncation keeps the first `out.length` matches
        sortIndices(near, m);
        const k = m < out.length ? m : out.length;
        for (let q = 0; q < k; q++) out[q] = near[q] as number;
        return k;
      },
      resolveUnit: (unitId) => world.store.indexOf(unitId),
      isAlive: (ref) => world.store.isAlive(ref),
      rbeOf: (ref) => world.rbeAt(ref),
      fireProjectile(self, behaviorId, spec, x, y, dirX, dirY, homingUnitId) {
        world.fire(self as TowerRuntime, behaviorId, spec, x, y, dirX, dirY, homingUnitId);
      },
      damageUnit(self, ref, damage, scale): number {
        world.markUsed(self);
        const amount = buffedDamage(damage.amount, self.buffs) * scale;
        return world.hitUnit(ref, amount, damage, self.id, self as TowerRuntime, -1);
      },
      applyStatus(self, ref, status) {
        world.markUsed(self);
        world.applyStatusTo(self as TowerRuntime, ref, status);
      },
      grantCash(self, amount) {
        world.markUsed(self);
        world.changeCash(amount, 'economy', self.id);
        if (amount > 0) world.addTowerXp(self as TowerRuntime, 0, amount); // P5-56
        // P2-02: position for the floating "+$N"
        if (amount !== 0) {
          const e = world.events.push('towerCash');
          e.towerId = self.id;
          e.x = self.x;
          e.y = self.y;
          e.amount = amount;
        }
      },
      scratch: (slot, minLength) => world.scratch(slot, minLength),
      // P2-01
      get nextUnitId() {
        return world.s.nextUnitId;
      },
      isTargetable(self, ref, x, y, range, damage): boolean {
        if (
          !world.store.isAlive(ref) ||
          !world.targetable(ref, self, dmgBitOf(damage), bypassOf(damage))
        )
          return false;
        const u = world.store;
        const cu = world.content.units[
          u.type[ref] as number
        ] as (typeof world.content.units)[number];
        const dx = (u.x[ref] as number) - x;
        const dy = (u.y[ref] as number) - y;
        const reach = range + cu.def.size;
        return dx * dx + dy * dy <= reach * reach;
      },
      queryLine(self, x, y, dirX, dirY, length, width, damage, out): number {
        return world.lineQuery(
          x,
          y,
          dirX,
          dirY,
          length,
          width,
          self,
          0,
          false,
          dmgBitOf(damage),
          bypassOf(damage),
          out,
        );
      },
      buffedPierce: (self, pierce) => buffedPierce(pierce, self.buffs),
      fx(self, behaviorId, fx: TowerFxKind, x0, y0, x1, y1, value, unitId) {
        const e = world.events.push('towerFx');
        e.towerId = self.id;
        e.behaviorId = behaviorId;
        e.fx = fx;
        e.x0 = x0;
        e.y0 = y0;
        e.x1 = x1;
        e.y1 = y1;
        e.value = value;
        e.unitId = unitId;
      },
      // end P2-01
      // P5-00
      queryCone(self, x, y, dirX, dirY, angle, length, damage, out): number {
        return world.coneQuery(
          x,
          y,
          dirX,
          dirY,
          angle,
          length,
          self,
          0,
          false,
          dmgBitOf(damage),
          bypassOf(damage),
          out,
        );
      },
      pullUnit: (self, ref, distance, bossMul, regrab) =>
        world.pull(self, ref, distance, bossMul, regrab),
      // end P5-00
      aim(self, dirX, dirY) {
        const st = (self as TowerRuntime).state;
        st.aimX = dirX;
        st.aimY = dirY;
      },
    };
  }

  /** `ctx.scratch` (G1 F5): a reusable world-owned Int32Array of at least `minLength`. */
  private scratch(slot: number, minLength: number): Int32Array {
    if (!(slot >= 0 && slot < SCRATCH_SLOTS) || slot !== (slot | 0)) {
      throw new Error(`ctx.scratch: slot ${slot} is outside [0, ${SCRATCH_SLOTS})`);
    }
    const bufs = this.scratchBufs;
    while (bufs.length <= slot) bufs.push(new Int32Array(256));
    let b = bufs[slot] as Int32Array;
    if (b.length < minLength) {
      let cap = b.length;
      while (cap < minLength) cap *= 2;
      b = new Int32Array(cap);
      bufs[slot] = b;
    }
    return b;
  }

  /**
   * Fill pool slot i (just `add`ed) for `spec` = interned index `si`, sampling buffs `b` now
   * (D1). Homing is left at -1 (`add`); the caller sets it.
   */
  private initProjectile(
    i: number,
    towerId: number,
    si: number,
    spec: ProjectileSpec,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    b: Readonly<TowerBuffs>,
    targets: number,
  ): void {
    const p = this.proj;
    p.tower[i] = towerId;
    p.spec[i] = si;
    p.visual[i] = this.content.specVisual[si] as number;
    p.x[i] = x;
    p.y[i] = y;
    p.prevX[i] = x;
    p.prevY[i] = y;
    p.dirX[i] = dirX;
    p.dirY[i] = dirY;
    p.life[i] = spec.lifetime;
    p.pierce[i] = buffedPierce(spec.pierce, b);
    p.damage[i] = buffedDamage(spec.damage.amount, b);
    if (spec.splash) {
      p.splashDamage[i] = buffedDamage((spec.splash.damage ?? spec.damage).amount, b);
      p.splashPierce[i] = buffedPierce(spec.splash.pierce, b);
    } else {
      p.splashDamage[i] = 0;
      p.splashPierce[i] = 0;
    }
    p.targets[i] = targets;
  }

  /** `ctx.fireProjectile`: buffs are sampled here, at fire time (D1). */
  private fire(
    t: TowerRuntime,
    behaviorId: string,
    spec: ProjectileSpec,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    homingUnitId: number,
  ): void {
    const si = this.content.specIndex.get(spec);
    if (si === undefined) {
      throw new Error(
        `fireProjectile: spec of "${t.type}" behavior "${behaviorId}" is not from the content ` +
          '(pass def.projectile, never a copy)',
      );
    }
    t.state.used = true;
    const p = this.proj;
    const id = this.s.nextProjectileId++;
    const i = p.add(id);
    const tg = t.loadout.targets;
    const targets = tg === 'both' ? HIT_GROUND | HIT_AIR : tg === 'air' ? HIT_AIR : HIT_GROUND;
    this.initProjectile(i, t.state.id, si, spec, x, y, dirX, dirY, t.buffs, targets);
    p.homing[i] = spec.homing ? homingUnitId : -1;
    const e = this.events.push('projectileFired');
    e.towerId = t.state.id;
    e.behaviorId = behaviorId;
    e.projectileId = id;
    e.x = x;
    e.y = y;
    e.dirX = dirX;
    e.dirY = dirY;
    e.visualKey = spec.visualKey;
  }
}

/** Create a world for one match. `seed` drives every random decision in the sim. */
export function createWorld(config: WorldConfig, seed: number): World {
  return new World(config, seed);
}

// P6-00 begin
/**
 * Snapshot migration for upgrade paths v2: a tower saved before it had a third path (or any
 * tiers array shorter than the tower's path count) is padded with 0; a longer one is an error
 * unless the extra entries are 0. In place; restore time only.
 */
export function migrateTiers(ts: { tiers: number[]; type: string }, paths: number): void {
  if (!Array.isArray(ts.tiers)) ts.tiers = [];
  while (ts.tiers.length < paths) ts.tiers.push(0);
  if (ts.tiers.length > paths) {
    if (ts.tiers.slice(paths).some((t) => t !== 0))
      throw new Error(`snapshot tower "${ts.type}" has tiers for ${ts.tiers.length} paths`);
    ts.tiers.length = paths;
  }
}
// P6-00 end
