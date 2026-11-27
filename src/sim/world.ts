/**
 * The simulation world: fixed-step tick, command queue, events, snapshot/restore.
 * Pure TypeScript: no Phaser, no DOM, no Math.random, no Date (enforced by lint + tsconfig.sim).
 *
 * Tick order (frozen at G1; documented so behaviors can rely on it):
 *   1. apply queued commands (FIFO) → `commandResult` events; ability effects and
 *      `onSignal` hooks run here
 *   2. auto-start the next round if due
 *   3. round phase only:
 *      a. spawn units due this tick
 *      b. match timers: ability cooldowns, timed-effect and buff durations (Phase 2); expired
 *         timed effects end here
 *   4. recompute buffs / auras into each tower's `buffs` (Phase 2 slot; runs in every phase)
 *   5. tower behaviors `update` (ascending tower id)
 *   6. projectiles (Phase 1)
 *   7. round phase only: status ticks (burn damage, freeze/stun expiry) and regen (Phase 2), then
 *      units move; leaks cost lives; lives ≤ 0 → `gameLost`
 *   8. compact the unit store (dead units removed; survivors keep their order)
 *   9. round phase only: round end check → bonus cash, `roundEnded`, maybe `gameWon`
 *  10. aggregated pop `cashChanged`, `tick++`, flush events
 *
 * Build phase rule (frozen): ALL match timers pause in the build phase (ability cooldowns, buff
 * and timed-effect durations, status durations, regen). Behavior `update` still runs every tick
 * (its own internal timers keep counting; there is nothing to shoot).
 *
 * Determinism: same content + config + seed + command stream (by tick) ⇒ identical snapshots.
 * The sim uses only + - * / and Math.sqrt/floor/round/ceil/abs/min/max/imul, which are exact
 * across JS engines. No Math.sin/cos/tan/atan2/pow/exp/log: a lookup table built with them at
 * runtime has the same cross-engine variance, so tables must be literal constants or use an
 * arithmetic-only approximation (`sim/trig.ts`, Phase 1).
 */
import { tierIndex, type Tiers } from '@data/patch';
import {
  RuleModifiersSchema,
  type AbilityDef,
  type BehaviorKind,
  type DamageSpec,
  type Effect,
  type EffectKind,
  type GameContent,
  type ModifierKey,
  type RuleModifiers,
  type RuleModifiersInput,
  RoundDefSchema,
  type RoundDef,
  type TargetingMode,
  type TowerLoadout,
} from '@data/schemas';
import { createDefaultRegistry } from './behaviors';
import type { BehaviorRegistry } from './behaviors/registry';
import {
  NO_UNIT,
  SIGNAL_COLLECT,
  type AnyBehaviorModule,
  type BehaviorContext,
  type BehaviorState,
  type TowerSelf,
  type UnitRef,
} from './behaviors/types';
import { OK, reject, type Command, type CommandResult } from './commands';
import { neutralBuffs, type TowerBuffs } from './buffs';
import {
  compileContent,
  spawnTick,
  type CompiledContent,
  type CompiledTower,
  type RoundGenerator,
} from './content';
import { DT, SNAPSHOT_VERSION, secondsToTicks } from './constants';
import { isUndoSale, priceOf, roundBonus, sellValue } from './economy';
import { EventQueue, type CashReason, type LivesReason } from './events';
import { DAMAGE_BIT, MOD_CAMO, MOD_FLYING, MOD_FORTIFIED, damageMask, modifierMask } from './masks';
import { checkPlacement } from './placement';
import { Rng, type RngState } from './rng';
import { UnitStore, type UnitStoreSnapshot, type UnitView } from './units';
import { canUpgrade } from './upgrades';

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
  tiers: [number, number];
  targeting: TargetingMode;
  /** Total cash paid (base + upgrades), for refunds. */
  spent: number;
  /** `epoch` when placed. Undo refund needs this epoch, the build phase and `!used`. */
  placedEpoch: number;
  /** Set on first shot, damage, status, cash generated or ability use; ends the undo window. */
  used: boolean;
  pops: number;
  /** Seconds left, parallel to `loadout.abilities`. */
  abilityCooldowns: number[];
  behaviors: BehaviorSlot[];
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
  /** Round-robin cursor for `lane: 'auto'` ground spawns. */
  laneCursor: number;
  /** Ascending id order. */
  towers: TowerState[];
  supportDropsUsed: Record<string, number>;
  /** Towers placeable this match (challenge rules), null = all. */
  allowedTowers: string[] | null;
  heroPlaced: boolean;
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
  pending: QueuedCommand[];
}

/** Effect kinds the world can execute today. Others make the command reject `notImplemented`. */
const SUPPORTED_EFFECTS: ReadonlySet<EffectKind> = new Set<EffectKind>([
  'grantCash',
  'grantLives',
  'signalBehavior',
]);

/** Key for `internals(world)` in src/sim/testing.ts. */
export const WORLD_INTERNALS: unique symbol = Symbol('breachline.world.internals');

/**
 * Mutable access for tests, the sandbox tooling and the Phase 1 damage pipeline's tests. The
 * render layer must never use it (CLAUDE.md golden rule 3).
 */
export interface WorldInternals {
  readonly state: WorldState;
  readonly units: UnitStore;
  /** Pay pop cash (aggregated into one `cashChanged` per tick). Used by the damage pipeline. */
  creditPop(amount: number): void;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const notYet = (what: string): never => {
  throw new Error(`${what}: not implemented until Phase 1`);
};

/** Live tower = serializable state + compiled def + effective loadout. Implements `TowerSelf`. */
class TowerRuntime implements TowerSelf {
  /** Recomputed by the buff step (Phase 2); not serialized (derived from active buffs). */
  readonly buffs: TowerBuffs = neutralBuffs();
  constructor(
    public state: TowerState,
    public compiled: CompiledTower,
    public loadout: TowerLoadout,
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
  get tiers(): readonly [number, number] {
    return this.state.tiers;
  }
  get footprint(): number {
    return this.compiled.def.footprint;
  }
}

export class World {
  readonly content: CompiledContent;
  readonly mode: GameMode;
  readonly ruleMods: RuleModifiers;
  readonly unlocks: Unlocks;
  readonly seed: number;
  readonly events = new EventQueue();
  readonly rng: Rng;

  private s: WorldState;
  private readonly store = new UnitStore();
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

  constructor(config: WorldConfig, seed: number) {
    this.seed = seed >>> 0;
    this.content = compileContent(config.content, config.mapId, config.difficultyId);
    this.mode = config.mode ?? 'standard';
    this.ruleMods = RuleModifiersSchema.parse(config.rules ?? {});
    this.unlocks = {
      unlockAll: config.unlocks?.unlockAll ?? config.unlocks === undefined,
      playerLevel: config.unlocks?.playerLevel ?? 1,
      towerXp: config.unlocks?.towerXp ?? {},
    };
    this.inventory = config.supportDropInventory ?? {};
    this.registry = config.behaviors ?? createDefaultRegistry();
    this.roundGenerator = config.roundGenerator ?? null;
    if (!config.allowMissingBehaviors) this.checkModules();
    this.rng = new Rng(this.seed);
    this.ctx = this.makeContext();

    const d = this.content.difficulty;
    this.s = {
      tick: 0,
      phase: 'build',
      round: 0,
      epoch: 0,
      freeplay: false,
      cash: d.startCash,
      lives: this.ruleMods.livesOverride ?? d.lives,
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
    };
  }

  // ── public API ───────────────────────────────────────────────────────────────────────────

  /** Read-only view of the match state. Mutate only through commands. */
  get state(): DeepReadonly<WorldState> {
    return this.s;
  }

  /** Read-only view of the units (render layer interpolates from it). */
  get units(): UnitView {
    return this.store;
  }

  /** See `internals()` in src/sim/testing.ts. */
  [WORLD_INTERNALS](): WorldInternals {
    return { state: this.s, units: this.store, creditPop: (n) => this.creditPop(n) };
  }

  get time(): number {
    return this.s.tick * DT;
  }

  get isOver(): boolean {
    return this.s.phase === 'won' || this.s.phase === 'lost';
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
      // 4. buff / aura recompute (Phase 2)
      this.stepBehaviors(); // 5
      // 6. projectiles (Phase 1)
      if (s.phase === 'round') {
        // 7. status ticks + regen (Phase 2), then movement
        this.stepUnits();
      }
    }
    this.store.compact(); // 8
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

  snapshot(): WorldSnapshot {
    return {
      v: SNAPSHOT_VERSION,
      contentHash: this.content.contentHash,
      seed: this.seed,
      mapId: this.content.map.id,
      difficultyId: this.content.difficulty.id,
      mode: this.mode,
      state: clone(this.s),
      rng: this.rng.getState(),
      units: this.store.snapshot(),
      pending: clone(this.pending),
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
    this.rng.setState(snap.rng);
    this.store.restore(snap.units);
    this.pending = clone(snap.pending);
    this.events.clear();
    this.popCash = 0;
    this.towers = this.s.towers.map((ts) => {
      const compiled = this.towerDef(ts.type);
      if (!compiled) throw new Error(`snapshot references unknown tower "${ts.type}"`);
      return new TowerRuntime(ts, compiled, this.loadoutFor(compiled, ts.tiers));
    });
    this.roundDef = this.s.round > 0 ? this.roundFor(this.s.round) : null;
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

  private loadoutFor(compiled: CompiledTower, tiers: Tiers): TowerLoadout {
    const l = compiled.loadouts[tierIndex(tiers)];
    if (!l) throw new Error(`illegal tiers [${tiers.join(',')}] for ${compiled.def.id}`);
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
        if (cmd.path !== 0 && cmd.path !== 1) return reject('invalidCommand');
        const c = canUpgrade(t.state.tiers, cmd.path);
        if (!c.ok) return reject(c.reason);
        const up = t.compiled.def.paths[cmd.path].tiers[t.state.tiers[cmd.path]];
        if (!up) return reject('maxTier');
        const xp = this.unlocks.towerXp[t.state.type] ?? 0;
        if (!this.unlocks.unlockAll && up.xpRequired > xp) return reject('upgradeLocked');
        if (!this.canAfford(this.price(up.cost))) return reject('insufficientCash');
        return OK;
      }
      case 'sellTower': {
        if (!this.findTower(cmd.towerId)) return reject('towerNotFound');
        if (this.ruleMods.sellingDisabled) return reject('sellingDisabled');
        return OK;
      }
      case 'setTargeting': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        if (!t.compiled.def.targetingModes.includes(cmd.mode))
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
        return OK;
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
        return OK;
      }
      case 'placeHero':
        return this.s.heroPlaced ? reject('heroAlreadyPlaced') : reject('notImplemented');
      case 'collectTower': {
        const t = this.findTower(cmd.towerId);
        if (!t) return reject('towerNotFound');
        const any = t.loadout.behaviors.some((b) => this.module(b.kind)?.onSignal !== undefined);
        return any ? OK : reject('notInteractive');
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
        const loadout = this.loadoutFor(compiled, [0, 0]);
        const ts: TowerState = {
          id: s.nextTowerId++,
          type: compiled.def.id,
          x: cmd.x,
          y: cmd.y,
          tiers: [0, 0],
          targeting: compiled.def.defaultTargeting,
          spent: price,
          placedEpoch: s.epoch,
          used: false,
          pops: 0,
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
        const up = t.compiled.def.paths[cmd.path].tiers[t.state.tiers[cmd.path]];
        if (!up) return;
        const price = this.price(up.cost);
        const tiers: [number, number] = [...t.state.tiers];
        tiers[cmd.path]++;
        const next = this.loadoutFor(t.compiled, tiers);
        this.swapLoadout(t, next);
        t.state.tiers = tiers;
        t.state.spent += price;
        this.spendCash(price, 'upgradeBought', t.state.id);
        const e = this.events.push('towerUpgraded');
        e.towerId = t.state.id;
        e.towerType = t.state.type;
        e.path = cmd.path;
        e.tier = tiers[cmd.path];
        e.cost = price;
        return;
      }
      case 'sellTower': {
        const i = this.towers.findIndex((x) => x.state.id === cmd.towerId);
        const t = this.towers[i] as TowerRuntime;
        const undo = isUndoSale(t.state.used, t.state.placedEpoch, s.epoch, s.phase === 'build');
        const refund = sellValue(t.state.spent, undo, this.content.rules);
        this.towers.splice(i, 1);
        s.towers.splice(i, 1);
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
        t.state.abilityCooldowns[i] = ability.cooldown;
        t.state.used = true;
        this.runEffects(ability.effects, 'ability', t);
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
        this.runEffects(d.effects, 'supportDrop', null);
        const hasPoint = d.targeting === 'point';
        const e = this.events.push('supportDropUsed');
        e.dropId = d.id;
        e.hasPoint = hasPoint;
        e.x = hasPoint ? (cmd.x as number) : 0;
        e.y = hasPoint ? (cmd.y as number) : 0;
        return;
      }
      case 'placeHero':
        return;
      case 'collectTower': {
        const t = this.findTower(cmd.towerId) as TowerRuntime;
        for (let b = 0; b < t.loadout.behaviors.length; b++) this.signal(t, b, SIGNAL_COLLECT, 0);
        return;
      }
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

  /** Deliver a signal to behavior slot `b` of tower `t` (no-op if its module has no hook). */
  private signal(t: TowerRuntime, b: number, signal: string, value: number): void {
    const def = t.loadout.behaviors[b];
    const slot = t.state.behaviors[b];
    if (!def || !slot) return;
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

  private runEffects(
    effects: readonly Effect[],
    source: 'ability' | 'supportDrop',
    tower: TowerRuntime | null,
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
        default:
          // Unreachable: validate() rejects unsupported effects with `notImplemented`.
          break;
      }
    }
  }

  private pickAllowedTowers(): string[] | null {
    const base = this.ruleMods.allowedTowers ?? null;
    const n = this.ruleMods.randomTowerCount;
    if (n === undefined) return base ? [...base] : null;
    const pool = base ? [...base] : [...this.content.towers.keys()];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = this.rng.int(0, i + 1);
      [pool[i], pool[j]] = [pool[j] as string, pool[i] as string];
    }
    return pool.slice(0, n);
  }

  // ── economy helpers ──────────────────────────────────────────────────────────────────────

  private spendCash(amount: number, reason: CashReason, towerId: number): void {
    if (this.ruleMods.infiniteCash) return;
    this.changeCash(-amount, reason, towerId);
  }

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
    s.groupSpawned = this.roundDef ? this.roundDef.groups.map(() => 0) : [];
    const e = this.events.push('roundStarted');
    e.round = s.round;
    this.forEachBehavior('onRoundStart');
  }

  private checkRoundEnd(): void {
    const s = this.s;
    const r = this.roundDef;
    if (this.store.count > 0 || !r) return;
    for (let g = 0; g < r.groups.length; g++) {
      if ((s.groupSpawned[g] ?? 0) < (r.groups[g] as { count: number }).count) return;
    }
    const bonus = roundBonus(s.round, this.content.rules, r.bonusOverride);
    s.epoch++;
    s.phase = 'build';
    this.changeCash(bonus, 'roundBonus');
    const e = this.events.push('roundEnded');
    e.round = s.round;
    e.bonus = bonus;
    this.forEachBehavior('onRoundEnd');
    if (this.capped && s.round >= this.content.difficulty.finalRound) {
      s.phase = 'won';
      const w = this.events.push('gameWon');
      w.round = s.round;
      return;
    }
    if (s.autoStart) s.autoStartTick = s.tick + secondsToTicks(this.content.rules.autoStartDelay);
  }

  private lose(): void {
    if (this.isOver) return;
    this.s.phase = 'lost';
    const e = this.events.push('gameLost');
    e.round = this.s.round;
  }

  /** Throw if a behavior kind the content can produce has no registered module (G0 F12). */
  private checkModules(): void {
    const missing = new Set<string>();
    const need = (kind: BehaviorKind, where: string): void => {
      if (!this.registry.has(kind)) missing.add(`"${kind}" (${where})`);
    };
    const scan = (l: TowerLoadout, where: string): void => {
      for (const b of l.behaviors) need(b.kind, where);
      for (const a of l.abilities)
        for (const fx of a.effects) if (fx.effect === 'addBehavior') need(fx.behavior.kind, where);
    };
    for (const [id, t] of this.content.towers) for (const l of t.loadouts) if (l) scan(l, id);
    for (const [id, h] of this.content.heroes) {
      scan(h.base, id);
      for (const lvl of h.levels) for (const b of lvl.patch.addBehavior) need(b.kind, id);
    }
    if (missing.size > 0) {
      throw new Error(`no behavior module registered for ${[...missing].join(', ')}`);
    }
  }

  // ── per-tick steps (allocation-free) ─────────────────────────────────────────────────────

  private stepSpawns(): void {
    const s = this.s;
    const r = this.roundDef;
    if (r) {
      for (let g = 0; g < r.groups.length; g++) {
        const grp = r.groups[g] as (typeof r.groups)[number];
        let n = s.groupSpawned[g] as number;
        while (n < grp.count && s.roundTick >= spawnTick(grp.delay, grp.spacing, n)) {
          this.spawnFromGroup(grp.unit, grp.modifiers, grp.lane);
          n++;
        }
        s.groupSpawned[g] = n;
      }
    }
    s.roundTick++;
  }

  private spawnFromGroup(unitId: string, modifiers: readonly ModifierKey[], lane: string): void {
    const c = this.content;
    const type = c.unitIndex.get(unitId) as number;
    const cu = c.units[type] as (typeof c.units)[number];
    let mods = modifierMask(modifiers);
    if (cu.def.boss && this.ruleMods.forceFortifiedBosses) mods |= MOD_FORTIFIED;
    let laneIdx: number;
    if (mods & MOD_FLYING) laneIdx = c.airLane;
    else if (lane === 'ground-0' || lane === 'ground-1') {
      laneIdx = c.groundLanes[Number(lane.charAt(7)) % c.groundLanes.length] as number;
    } else {
      laneIdx = c.groundLanes[this.s.laneCursor++ % c.groundLanes.length] as number;
    }
    const hp = Math.ceil(cu.def.hp * (mods & MOD_FORTIFIED ? 2 : 1) * this.ruleMods.unitHpMul);
    this.spawnUnit(type, type, laneIdx, 0, hp, mods, -1);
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
  ): number {
    const id = this.s.nextUnitId++;
    const u = this.store;
    const i = u.add(id, type, origin, laneIdx, distance, hp, hp, mods);
    const lane = this.content.lanes[laneIdx] as (typeof this.content.lanes)[number];
    const seg = lane.locate(distance, 0);
    u.seg[i] = seg;
    u.x[i] = lane.xAt(distance, seg);
    u.y[i] = lane.yAt(distance, seg);
    const e = this.events.push('unitSpawned');
    e.unitId = id;
    e.unitType = (this.content.units[type] as (typeof this.content.units)[number]).def.id;
    e.lane = lane.id;
    e.modifiers = mods;
    e.parentId = parentId;
    e.x = u.x[i] as number;
    e.y = u.y[i] as number;
    return i;
  }

  /** Match timers (round phase only). Phase 2 adds timed-effect / buff durations here. */
  private stepTimers(): void {
    for (let t = 0; t < this.towers.length; t++) {
      const cds = (this.towers[t] as TowerRuntime).state.abilityCooldowns;
      for (let i = 0; i < cds.length; i++) {
        const v = (cds[i] as number) - DT;
        cds[i] = v > 0 ? v : 0;
      }
    }
  }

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
    for (let i = 0; i < u.count; i++) {
      if (u.alive[i] !== 1) continue;
      const cu = c.units[u.type[i] as number] as (typeof c.units)[number];
      const lane = c.lanes[u.lane[i] as number] as (typeof c.lanes)[number];
      const d = (u.distance[i] as number) + cu.speedPx * DT;
      u.distance[i] = d;
      if (d >= lane.length) {
        this.leak(i);
        if (this.isOver) return;
        continue;
      }
      const seg = lane.locate(d, u.seg[i] as number);
      u.seg[i] = seg;
      u.x[i] = lane.xAt(d, seg);
      u.y[i] = lane.yAt(d, seg);
    }
  }

  /**
   * Remaining RBE = layers left (G0 F8). HP multipliers (rules `unitHpMul`, freeplay scaling)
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
    const r = this.events.push('unitRemoved');
    r.unitId = id;
    r.reason = 'leaked';
    u.kill(i);
    this.changeLives(-lost, 'leak');
  }

  // ── behavior context ─────────────────────────────────────────────────────────────────────

  private targetable(i: number, self: TowerSelf, dmgBit: number, bypass: number): boolean {
    const u = this.store;
    if (u.alive[i] !== 1) return false;
    const mods = u.mods[i] as number;
    const flying = (mods & MOD_FLYING) !== 0;
    const targets = self.loadout.targets;
    if (flying ? targets === 'ground' : targets === 'air') return false;
    if (mods & MOD_CAMO && !(self.loadout.camoDetection || self.buffs.grantCamo)) return false;
    if (dmgBit !== 0) {
      const immune = (
        this.content.units[u.type[i] as number] as (typeof this.content.units)[number]
      ).immunityMask;
      if (immune & dmgBit && !(bypass & dmgBit)) return false;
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
      dt: DT,
      rng: world.rng,
      units: world.store,
      findTarget(self, x, y, range, mode, damage): UnitRef {
        const u = world.store;
        const dmgBit = dmgBitOf(damage);
        const bypass = bypassOf(damage);
        let best = NO_UNIT;
        let bestA = 0;
        let bestB = 0;
        for (let i = 0; i < u.count; i++) {
          if (!world.targetable(i, self, dmgBit, bypass)) continue;
          const cu = world.content.units[
            u.type[i] as number
          ] as (typeof world.content.units)[number];
          const dx = (u.x[i] as number) - x;
          const dy = (u.y[i] as number) - y;
          const d2 = dx * dx + dy * dy;
          const reach = range + cu.def.size;
          if (d2 > reach * reach) continue;
          const lane = world.content.lanes[
            u.lane[i] as number
          ] as (typeof world.content.lanes)[number];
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
        const dmgBit = dmgBitOf(damage);
        const bypass = bypassOf(damage);
        let n = 0;
        // store order; truncation keeps the first `out.length` matches
        for (let i = 0; i < u.count && n < out.length; i++) {
          if (!world.targetable(i, self, dmgBit, bypass)) continue;
          const cu = world.content.units[
            u.type[i] as number
          ] as (typeof world.content.units)[number];
          const dx = (u.x[i] as number) - x;
          const dy = (u.y[i] as number) - y;
          const reach = radius + cu.def.size;
          if (dx * dx + dy * dy > reach * reach) continue;
          out[n++] = i;
        }
        return n;
      },
      resolveUnit: (unitId) => world.store.indexOf(unitId),
      isAlive: (ref) => world.store.isAlive(ref),
      rbeOf: (ref) => world.rbeAt(ref),
      fireProjectile(self) {
        world.markUsed(self);
        notYet('fireProjectile');
      },
      damageUnit(self): number {
        world.markUsed(self);
        return notYet('damageUnit');
      },
      applyStatus(self) {
        world.markUsed(self);
        notYet('applyStatus');
      },
      grantCash(self, amount) {
        world.markUsed(self);
        world.changeCash(amount, 'economy', self.id);
      },
    };
  }
}

/** Create a world for one match. `seed` drives every random decision in the sim. */
export function createWorld(config: WorldConfig, seed: number): World {
  return new World(config, seed);
}
