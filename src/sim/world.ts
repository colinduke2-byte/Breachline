/**
 * The simulation world: fixed-step tick, command queue, events, snapshot/restore.
 * Pure TypeScript: no Phaser, no DOM, no Math.random, no Date (enforced by lint + tsconfig.sim).
 *
 * Tick order (frozen at G1; documented so behaviors can rely on it):
 *   1. apply queued commands (FIFO) → `commandResult` events
 *   2. auto-start the next round if due
 *   3. round phase only: spawn units due this tick, tick ability cooldowns
 *   4. tower behaviors `update` (ascending tower id)
 *   5. projectiles (Phase 1)
 *   6. units move; leaks cost lives; lives ≤ 0 → `gameLost`
 *   7. round end check → bonus cash, `roundEnded`, maybe `gameWon`
 *   8. `tick++`, flush events
 *
 * Determinism: same content + config + seed + command stream (by tick) ⇒ identical snapshots.
 * Only basic arithmetic and Math.sqrt/floor/round/ceil are used in the sim so results are also
 * identical across JS engines (avoid Math.sin/cos/atan2/pow in sim hot paths; use lookup tables).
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
  type TargetingMode,
  type TowerLoadout,
} from '@data/schemas';
import { BehaviorRegistry } from './behaviors/registry';
import {
  NO_UNIT,
  type AnyBehaviorModule,
  type BehaviorContext,
  type BehaviorState,
  type TowerSelf,
  type UnitRef,
} from './behaviors/types';
import { OK, reject, type Command, type CommandResult } from './commands';
import { compileContent, spawnTick, type CompiledContent, type CompiledTower } from './content';
import { DT, SNAPSHOT_VERSION, secondsToTicks } from './constants';
import { priceOf, roundBonus, sellValue } from './economy';
import { EventQueue, type CashReason, type LivesReason } from './events';
import { DAMAGE_BIT, MOD_CAMO, MOD_FLYING, MOD_FORTIFIED, damageMask, modifierMask } from './masks';
import { checkPlacement } from './placement';
import { Rng, type RngState } from './rng';
import { UnitStore, type UnitStoreSnapshot } from './units';
import { canUpgrade } from './upgrades';

export type GameMode = 'standard' | 'freeplay' | 'sandbox' | 'challenge';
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
  /** Behavior modules. Omitted = `createDefaultRegistry()`. Kinds without a module are inert. */
  behaviors?: BehaviorRegistry;
}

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
  /** `epoch` when placed; equal to the current epoch → full-refund undo. */
  placedEpoch: number;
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
  /** Increments on every round start and end; drives the same-phase sell undo. */
  epoch: number;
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
const SUPPORTED_EFFECTS: ReadonlySet<EffectKind> = new Set<EffectKind>(['grantCash', 'grantLives']);

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const notYet = (what: string): never => {
  throw new Error(`${what}: not implemented until Phase 1`);
};

/** Live tower = serializable state + compiled def + effective loadout. Implements `TowerSelf`. */
class TowerRuntime implements TowerSelf {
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
  readonly units = new UnitStore();
  readonly rng: Rng;
  state: WorldState;

  private readonly registry: BehaviorRegistry;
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
    this.registry = config.behaviors ?? new BehaviorRegistry();
    this.rng = new Rng(this.seed);
    this.ctx = this.makeContext();

    const d = this.content.difficulty;
    this.state = {
      tick: 0,
      phase: 'build',
      round: 0,
      epoch: 0,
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

  get time(): number {
    return this.state.tick * DT;
  }

  get isOver(): boolean {
    return this.state.phase === 'won' || this.state.phase === 'lost';
  }

  /** Queue a command for the start of the next tick. Returns its sequence number. */
  enqueue(cmd: Command): number {
    const seq = this.state.nextCommandSeq++;
    this.pending.push({ seq, cmd: clone(cmd) });
    return seq;
  }

  /** Validate a command against the current state without applying it. Pure. */
  check(cmd: Command): CommandResult {
    return this.validate(cmd);
  }

  /** Advance one fixed step (1/60 s). */
  tick(): void {
    this.applyPending();
    if (!this.isOver) {
      const s = this.state;
      if (s.phase === 'build' && s.autoStart && s.autoStartTick >= 0 && s.tick >= s.autoStartTick) {
        if (this.validate({ type: 'startRound' }).ok) this.startRound();
        else s.autoStartTick = -1;
      }
      if (s.phase === 'round') {
        this.stepSpawns();
        this.stepCooldowns();
      }
      this.stepBehaviors();
      if (s.phase === 'round') {
        this.stepUnits();
        if (!this.isOver) this.checkRoundEnd();
      }
    }
    this.state.tick++;
    this.events.flush();
  }

  /** Read-only tower view by id (UI selection panel). */
  getTower(id: number): (TowerSelf & { readonly state: Readonly<TowerState> }) | undefined {
    return this.towers.find((t) => t.state.id === id);
  }

  towerList(): readonly (TowerSelf & { readonly state: Readonly<TowerState> })[] {
    return this.towers;
  }

  snapshot(): WorldSnapshot {
    return {
      v: SNAPSHOT_VERSION,
      seed: this.seed,
      mapId: this.content.map.id,
      difficultyId: this.content.difficulty.id,
      mode: this.mode,
      state: clone(this.state),
      rng: this.rng.getState(),
      units: this.units.snapshot(),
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
    this.state = clone(snap.state);
    this.rng.setState(snap.rng);
    this.units.restore(snap.units);
    this.pending = clone(snap.pending);
    this.events.clear();
    this.towers = this.state.towers.map((ts) => {
      const compiled = this.towerDef(ts.type);
      if (!compiled) throw new Error(`snapshot references unknown tower "${ts.type}"`);
      return new TowerRuntime(ts, compiled, this.loadoutFor(compiled, ts.tiers));
    });
  }

  // ── commands ─────────────────────────────────────────────────────────────────────────────

  private applyPending(): void {
    if (this.pending.length === 0) return;
    const batch = this.pending;
    this.pending = [];
    for (const { seq, cmd } of batch) {
      const r = this.validate(cmd);
      if (r.ok) this.execute(cmd);
      const e = this.events.push('commandResult');
      e.seq = seq;
      e.command = cmd.type;
      e.ok = r.ok;
      e.reason = r.ok ? null : r.reason;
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
    return this.ruleMods.infiniteCash || this.state.cash >= price;
  }

  private effectsSupported(effects: readonly Effect[]): boolean {
    return effects.every((e) => SUPPORTED_EFFECTS.has(e.effect));
  }

  private validate(cmd: Command): CommandResult {
    if (this.isOver) return reject('gameOver');
    switch (cmd.type) {
      case 'placeTower': {
        const t = this.towerDef(cmd.towerType);
        if (!t) return reject('unknownTower');
        const def = t.def;
        if (!this.unlocks.unlockAll && def.unlockLevel > this.unlocks.playerLevel)
          return reject('towerLocked');
        if (this.state.allowedTowers && !this.state.allowedTowers.includes(def.id))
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
        if (this.state.phase === 'round') return reject('roundInProgress');
        const next = this.state.round + 1;
        if (next > this.content.rounds.length) return reject('noMoreRounds');
        const capped = this.mode === 'standard' || this.mode === 'challenge';
        if (capped && next > this.content.difficulty.finalRound) return reject('noMoreRounds');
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
        const used = this.state.supportDropsUsed[d.id] ?? 0;
        if (used >= Math.min(d.maxPerMatch, this.inventory[d.id] ?? 0))
          return reject('supportDropUnavailable');
        if (d.targeting === 'point' && !(Number.isFinite(cmd.x) && Number.isFinite(cmd.y))) {
          return reject('targetRequired');
        }
        if (!this.effectsSupported(d.effects)) return reject('notImplemented');
        return OK;
      }
      case 'placeHero':
        return this.state.heroPlaced ? reject('heroAlreadyPlaced') : reject('notImplemented');
      default:
        return reject('invalidCommand');
    }
  }

  /** Apply an already-validated command. */
  private execute(cmd: Command): void {
    const s = this.state;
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
        this.spendCash(price, 'towerBought');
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
        this.spendCash(price, 'upgradeBought');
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
        const refund = sellValue(
          t.state.spent,
          t.state.placedEpoch === s.epoch,
          this.content.rules,
        );
        this.towers.splice(i, 1);
        s.towers.splice(i, 1);
        this.changeCash(refund, 'towerSold');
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
        this.runEffects(ability.effects, 'ability');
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
        this.runEffects(d.effects, 'supportDrop');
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
    }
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

  private runEffects(effects: readonly Effect[], source: 'ability' | 'supportDrop'): void {
    for (const fx of effects) {
      switch (fx.effect) {
        case 'grantCash':
          this.changeCash(fx.amount, source);
          break;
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

  private spendCash(amount: number, reason: CashReason): void {
    if (this.ruleMods.infiniteCash) return;
    this.changeCash(-amount, reason);
  }

  private changeCash(delta: number, reason: CashReason): void {
    if (delta === 0) return;
    this.state.cash += delta;
    const e = this.events.push('cashChanged');
    e.cash = this.state.cash;
    e.delta = delta;
    e.reason = reason;
  }

  private changeLives(delta: number, reason: LivesReason): void {
    if (delta === 0) return;
    if (delta < 0 && this.ruleMods.infiniteLives) return;
    const before = this.state.lives;
    this.state.lives = Math.max(0, before + delta);
    const e = this.events.push('livesChanged');
    e.lives = this.state.lives;
    e.delta = this.state.lives - before;
    e.reason = reason;
    if (this.state.lives <= 0) this.lose();
  }

  // ── rounds ───────────────────────────────────────────────────────────────────────────────

  private startRound(): void {
    const s = this.state;
    s.round++;
    s.epoch++;
    s.phase = 'round';
    s.roundTick = 0;
    s.autoStartTick = -1;
    const r = this.content.rounds[s.round - 1];
    s.groupSpawned = r ? r.groups.map(() => 0) : [];
    const e = this.events.push('roundStarted');
    e.round = s.round;
    this.forEachBehavior('onRoundStart');
  }

  private checkRoundEnd(): void {
    const s = this.state;
    const r = this.content.rounds[s.round - 1];
    if (this.units.count > 0 || !r) return;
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
    const capped = this.mode === 'standard' || this.mode === 'challenge';
    if (capped && s.round >= this.content.difficulty.finalRound) {
      s.phase = 'won';
      const w = this.events.push('gameWon');
      w.round = s.round;
      return;
    }
    if (s.autoStart) s.autoStartTick = s.tick + secondsToTicks(this.content.rules.autoStartDelay);
  }

  private lose(): void {
    if (this.isOver) return;
    this.state.phase = 'lost';
    const e = this.events.push('gameLost');
    e.round = this.state.round;
  }

  // ── per-tick steps (allocation-free) ─────────────────────────────────────────────────────

  private stepSpawns(): void {
    const s = this.state;
    const r = this.content.rounds[s.round - 1];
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
      laneIdx = c.groundLanes[this.state.laneCursor++ % c.groundLanes.length] as number;
    }
    const hp = Math.ceil(cu.def.hp * (mods & MOD_FORTIFIED ? 2 : 1) * this.ruleMods.unitHpMul);
    this.spawnUnit(type, laneIdx, 0, hp, mods, -1);
  }

  private spawnUnit(
    type: number,
    laneIdx: number,
    distance: number,
    hp: number,
    mods: number,
    parentId: number,
  ): number {
    const id = this.state.nextUnitId++;
    const i = this.units.add(id, type, laneIdx, distance, hp, mods);
    const lane = this.content.lanes[laneIdx] as (typeof this.content.lanes)[number];
    const seg = lane.locate(distance, 0);
    this.units.seg[i] = seg;
    this.units.x[i] = lane.xAt(distance, seg);
    this.units.y[i] = lane.yAt(distance, seg);
    const e = this.events.push('unitSpawned');
    e.unitId = id;
    e.unitType = (this.content.units[type] as (typeof this.content.units)[number]).def.id;
    e.lane = lane.id;
    e.modifiers = mods;
    e.parentId = parentId;
    e.x = this.units.x[i] as number;
    e.y = this.units.y[i] as number;
    return i;
  }

  private stepCooldowns(): void {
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
    const u = this.units;
    const c = this.content;
    for (let i = u.count - 1; i >= 0; i--) {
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

  private rbeAt(i: number): number {
    const cu = this.content.units[
      this.units.type[i] as number
    ] as (typeof this.content.units)[number];
    return Math.ceil(this.units.hp[i] as number) + cu.childRbe;
  }

  private leak(i: number): void {
    const u = this.units;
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
    u.removeAt(i);
    this.changeLives(-lost, 'leak');
  }

  // ── behavior context ─────────────────────────────────────────────────────────────────────

  private targetable(i: number, self: TowerSelf, dmgBit: number, bypass: number): boolean {
    const u = this.units;
    const mods = u.mods[i] as number;
    const flying = (mods & MOD_FLYING) !== 0;
    const targets = self.loadout.targets;
    if (flying ? targets === 'ground' : targets === 'air') return false;
    if (mods & MOD_CAMO && !self.loadout.camoDetection) return false;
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
        return world.state.tick;
      },
      dt: DT,
      rng: world.rng,
      units: world.units,
      findTarget(self, x, y, range, mode, damage): UnitRef {
        const u = world.units;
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
        const u = world.units;
        const dmgBit = dmgBitOf(damage);
        const bypass = bypassOf(damage);
        let n = 0;
        for (let i = 0; i < u.count && n < out.length; i++) {
          if (!world.targetable(i, self, dmgBit, bypass)) continue;
          const cu = world.content.units[
            u.type[i] as number
          ] as (typeof world.content.units)[number];
          const dx = (u.x[i] as number) - x;
          const dy = (u.y[i] as number) - y;
          const reach = radius + cu.def.size;
          if (dx * dx + dy * dy > reach * reach) continue;
          // insertion by unit id keeps output order independent of store order
          let j = n++;
          const id = u.id[i] as number;
          while (j > 0 && (u.id[out[j - 1] as number] as number) > id) {
            out[j] = out[j - 1] as number;
            j--;
          }
          out[j] = i;
        }
        return n;
      },
      resolveUnit: (unitId) => world.units.indexOf(unitId),
      rbeOf: (ref) => world.rbeAt(ref),
      fireProjectile: () => notYet('fireProjectile'),
      damageUnit: () => notYet('damageUnit'),
      applyStatus: () => notYet('applyStatus'),
      grantCash(_self, amount) {
        world.changeCash(amount, 'economy');
      },
    };
  }
}

/** Create a world for one match. `seed` drives every random decision in the sim. */
export function createWorld(config: WorldConfig, seed: number): World {
  return new World(config, seed);
}
