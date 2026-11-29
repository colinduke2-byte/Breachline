/**
 * Sim → outside world events. FROZEN at G1 (names and payload fields). Adding a new event is an
 * additive change (opus-engineer + flagged at the next gate); renaming or removing one is not.
 *
 * Semantics (frozen):
 * - Events are QUEUED during a tick and FLUSHED, in emission order, at the end of `world.tick()`.
 *   Listeners therefore always see a consistent end-of-tick state.
 * - Payload objects are POOLED and reused next tick. A listener must copy any field it wants to
 *   keep (`{ ...e }`) and must never hold a reference to the payload.
 * - Listeners must not mutate sim state. They may `world.enqueue()` commands (applied next tick).
 * - Ids: `unitId` and `towerId` are integers, never reused within a match. `-1` means "none"
 *   (e.g. `towerId` of a pop caused by a support drop, `parentId` of a unit spawned by a round).
 * - Unit identity across pops: when a layer pops, its FIRST child keeps the parent's `unitId`
 *   (and its store index), so lock-on beams keep tracking it and a hit-list entry for the parent
 *   covers it. Each additional child is a new unit with `unitSpawned.parentId` = the parent's id;
 *   extra children INHERIT the hit-list of the projectile (and of the AoE/chain pass) that popped
 *   the parent, so a piercing projectile never hits a sibling it just spawned (PLAN §2.4).
 *   `layerPopped.childType` says what the surviving id became ('' if nothing: the unit is gone
 *   and `unitRemoved { reason: 'destroyed' }` follows). Regen growth emits `unitRegrew`.
 * - Cash from pops is AGGREGATED: one `cashChanged { reason: 'pop', towerId: -1 }` per tick at
 *   most, emitted at the end of the tick, carrying the tick's total. Per-pop amounts are on
 *   `layerPopped.cash`. Every other cash change emits its own `cashChanged`.
 * - `modifiers` fields are bitmasks (see `masks.ts`).
 */
import type { TowerFxKind } from './behaviors/types';
import type { CommandType, RejectReason } from './commands';
import type { StatusKind } from '@data/schemas';

export type CashReason =
  | 'pop'
  | 'roundBonus'
  | 'towerBought'
  | 'upgradeBought'
  | 'towerSold'
  | 'economy'
  | 'ability'
  | 'supportDrop'
  | 'sandbox'
  /** P3-02: placing a hero (`towerId` = the hero's id). */
  | 'heroBought'
  /** P3-02: `buyHeroXp`. */
  | 'heroXpBought';

/** P3-02: 'research' = a `livesPerRound` research node at round end. */
export type LivesReason = 'leak' | 'regen' | 'ability' | 'supportDrop' | 'sandbox' | 'research';

export interface SimEventMap {
  unitSpawned: {
    unitId: number;
    unitType: string;
    lane: string;
    modifiers: number;
    /** -1 when spawned by a round group. */
    parentId: number;
    x: number;
    y: number;
  };
  /**
   * One LAYER destroyed (its HP reached 0; multi-HP shells emit this once, not per HP).
   * Children are announced by `unitSpawned` (extra children) right after it.
   */
  layerPopped: {
    unitId: number;
    /** The layer type that was destroyed. */
    unitType: string;
    /** Tower credited with the pop, -1 if none. */
    towerId: number;
    x: number;
    y: number;
    /** Cash paid for this pop (after freeplay scaling). */
    cash: number;
    /** Type the unit id now has (its first child), or '' if the unit was destroyed. */
    childType: string;
  };
  /** A regen unit grew back one layer; `unitType` is its new type. */
  unitRegrew: { unitId: number; unitType: string };
  /**
   * A boss took damage (screen shake, boss HP bar). Bosses only. `hp`/`maxHp` are the CURRENT
   * layer's. P2-02 (multi-layer bar): `unitType` is the current layer's type and `belowHp` the
   * full HP of every boss layer still inside it (all boss descendants, e.g. a Dreadnought's 4
   * Carriers), so the boss's total HP left is `hp + belowHp`. A bar that wants a fixed maximum
   * keeps the first `maxHp + belowHp` it saw for that `unitId` (the id survives pops).
   */
  bossDamaged: { unitId: number; hp: number; maxHp: number; unitType: string; belowHp: number };
  unitRemoved: { unitId: number; reason: 'destroyed' | 'leaked' };
  /**
   * A unit reached the Core. `x`/`y` is the exit point of its lane (the lane's last waypoint)
   * and `lane` that lane's id (e.g. `ground-0`, `air`), so the renderer can flash that exit.
   */
  unitLeaked: {
    unitId: number;
    unitType: string;
    livesLost: number;
    x: number;
    y: number;
    lane: string;
  };
  towerPlaced: { towerId: number; towerType: string; x: number; y: number; cost: number };
  towerUpgraded: {
    towerId: number;
    towerType: string;
    path: 0 | 1 | 2 /* P6-00 */;
    tier: number;
    cost: number;
  };
  towerSold: { towerId: number; towerType: string; refund: number };
  projectileFired: {
    towerId: number;
    behaviorId: string;
    projectileId: number;
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    visualKey: string;
  };
  /** `hasPoint` false → x/y are the tower position. */
  abilityUsed: { towerId: number; abilityId: string; hasPoint: boolean; x: number; y: number };
  supportDropUsed: { dropId: string; hasPoint: boolean; x: number; y: number };
  /**
   * P2-02. An economy behavior paid cash to the player (`ctx.grantCash`): an auto payout, a
   * collect, a withdrawal or a round-end bonus. Emitted right after its `cashChanged`
   * (reason 'economy'); `x`/`y` are the tower's position, for the floating "+$N" text.
   */
  towerCash: { towerId: number; x: number; y: number; amount: number };
  /** `towerId` = the tower that generated the cash (economy, sale, ability), -1 if none/many. */
  cashChanged: { cash: number; delta: number; reason: CashReason; towerId: number };
  livesChanged: { lives: number; delta: number; reason: LivesReason };
  roundStarted: { round: number };
  roundEnded: { round: number; bonus: number };
  gameWon: { round: number };
  gameLost: { round: number };
  speedChanged: { speed: number };
  /** The player continued past the final round (`continueFreeplay`). */
  freeplayStarted: { round: number };
  // P2-01
  /**
   * Visual only (lightning, beams, pulse rings): emitted by behaviors through `ctx.fx`. `fx` is
   * 'burst' | 'chain' | 'beam' | 'ramp'; the meaning of x0/y0/x1/y1/value per kind is on
   * `BehaviorContext.fx` (src/sim/behaviors/types.ts). `unitId` -1 when there is none.
   */
  towerFx: {
    towerId: number;
    behaviorId: string;
    fx: TowerFxKind;
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    value: number;
    unitId: number;
  };
  // end P2-01
  // ── P3-02 ──────────────────────────────────────────────────────────────────────────────
  /**
   * A hero reached `level` (one event per level gained; several can follow one XP grant).
   * `towerPlaced` / `towerSold` also fire for heroes (`towerType` = the hero id; tell them
   * apart with `world.content.heroes.has(type)`).
   */
  heroLeveled: { towerId: number; heroType: string; level: number; xp: number };
  /**
   * A track hazard (Spike Strip) was laid. x/y = the snapped spot on the lane centre line,
   * dirX/dirY = the lane direction there (rotate the sprite to it), `pops` = layers it can pop.
   * The live list is `world.state.hazards`. `towerId` -1 = a support drop.
   */
  hazardPlaced: {
    hazardId: number;
    towerId: number;
    x: number;
    y: number;
    dirX: number;
    dirY: number;
    lane: string;
    visualKey: string;
    pops: number;
  };
  /** A hazard is gone: its pops ran out ('spent') or its duration did ('expired'). */
  hazardRemoved: { hazardId: number; reason: 'spent' | 'expired' };
  /**
   * A status was NEWLY applied to a unit, or a stronger one replaced the old (never on a plain
   * duration refresh), so a listener sees at most one per unit per status per application.
   * x/y = the unit's position. `towerId` -1 = no tower (support drop). Inherited statuses (a
   * child splitting off a frozen unit) do not emit.
   */
  statusApplied: { unitId: number; status: StatusKind; x: number; y: number; towerId: number };
  /**
   * A projectile with `splash`, `onImpact` or `onExpire` detonated: once per direct hit (at the
   * hit unit) and once when its lifetime runs out (`expired` true, at its last position), even
   * when nothing pops. Not when it leaves the map. `visual` = the projectile's `visualKey`.
   */
  projectileImpact: { towerId: number; x: number; y: number; visual: string; expired: boolean };
  // ── end P3-02 ──────────────────────────────────────────────────────────────────────────
  // P5-56
  /**
   * Live tower XP of `towerType` reached `xpRequired` of upgrade `path` / `tier` (1-based: 3 or 4
   * on 2×4 towers, also 5 on P6-00 3×5 towers) DURING the match: that upgrade can now be bought. Once per (type,
   * path, tier) per match; never with "Unlock all" or for tiers already unlocked at match start.
   * Several can follow one pop (both paths often share a gate). `name` = the upgrade's name,
   * `xp` = the type's live XP (`world.towerXp(type)`). UI: toast, sound, burst on that type.
   */
  towerUpgradeUnlocked: {
    towerType: string;
    path: 0 | 1 | 2 /* P6-00: path C on 3-path towers */;
    tier: number;
    name: string;
    xp: number;
    xpRequired: number;
  };
  // end P5-56
  // ── P5-00 (visual / audio triggers; listeners may ignore them) ─────────────────────────
  /**
   * A unit's shield (UnitDef `shield`) was broken by a hit. `towerId` = the hitting tower (-1
   * none). The shield recharges later without an event; read `world.units.shield`.
   */
  unitShieldBreak: { unitId: number; unitType: string; x: number; y: number; towerId: number };
  /** A unit started (`phased` true) or stopped being phased (UnitDef `phase`). */
  unitPhase: { unitId: number; phased: boolean; x: number; y: number };
  /**
   * A healer (UnitDef `healAura`) pulsed at x/y with `radius`; `healed` = units it restored
   * (0 = nothing was damaged). Grown layers also emit `unitRegrew`.
   */
  unitHeal: { unitId: number; x: number; y: number; radius: number; healed: number };
  /**
   * A spawner (UnitDef `spawnTrail`) spawned `count` units of `unitType` at x/y. Each also emits
   * `unitSpawned` with `parentId` = the spawner's id.
   */
  unitSpawnTrail: { unitId: number; unitType: string; count: number; x: number; y: number };
  // ── end P5-00 ──────────────────────────────────────────────────────────────────────────
  /**
   * One per applied command, in application order. `entityId` = the id the command created
   * (tower id for `placeTower`, hero id for `placeHero`), -1 otherwise or when rejected.
   */
  commandResult: {
    seq: number;
    command: CommandType;
    ok: boolean;
    reason: RejectReason | null;
    entityId: number;
  };
}

export type SimEventType = keyof SimEventMap;
export type SimEventOf<K extends SimEventType> = { type: K } & SimEventMap[K];
export type SimEvent = { [K in SimEventType]: SimEventOf<K> }[SimEventType];

/** Default payloads; also the pool factory. Every field is overwritten on emit. */
const DEFAULTS: { [K in SimEventType]: () => SimEventOf<K> } = {
  unitSpawned: () => ({
    type: 'unitSpawned',
    unitId: -1,
    unitType: '',
    lane: '',
    modifiers: 0,
    parentId: -1,
    x: 0,
    y: 0,
  }),
  layerPopped: () => ({
    type: 'layerPopped',
    unitId: -1,
    unitType: '',
    towerId: -1,
    x: 0,
    y: 0,
    cash: 0,
    childType: '',
  }),
  unitRegrew: () => ({ type: 'unitRegrew', unitId: -1, unitType: '' }),
  bossDamaged: () => ({
    type: 'bossDamaged',
    unitId: -1,
    hp: 0,
    maxHp: 0,
    unitType: '',
    belowHp: 0,
  }),
  unitRemoved: () => ({ type: 'unitRemoved', unitId: -1, reason: 'destroyed' }),
  unitLeaked: () => ({
    type: 'unitLeaked',
    unitId: -1,
    unitType: '',
    livesLost: 0,
    x: 0,
    y: 0,
    lane: '',
  }),
  towerPlaced: () => ({ type: 'towerPlaced', towerId: -1, towerType: '', x: 0, y: 0, cost: 0 }),
  towerUpgraded: () => ({
    type: 'towerUpgraded',
    towerId: -1,
    towerType: '',
    path: 0,
    tier: 0,
    cost: 0,
  }),
  towerSold: () => ({ type: 'towerSold', towerId: -1, towerType: '', refund: 0 }),
  projectileFired: () => ({
    type: 'projectileFired',
    towerId: -1,
    behaviorId: '',
    projectileId: -1,
    x: 0,
    y: 0,
    dirX: 0,
    dirY: 0,
    visualKey: '',
  }),
  abilityUsed: () => ({
    type: 'abilityUsed',
    towerId: -1,
    abilityId: '',
    hasPoint: false,
    x: 0,
    y: 0,
  }),
  supportDropUsed: () => ({ type: 'supportDropUsed', dropId: '', hasPoint: false, x: 0, y: 0 }),
  towerCash: () => ({ type: 'towerCash', towerId: -1, x: 0, y: 0, amount: 0 }),
  cashChanged: () => ({ type: 'cashChanged', cash: 0, delta: 0, reason: 'pop', towerId: -1 }),
  livesChanged: () => ({ type: 'livesChanged', lives: 0, delta: 0, reason: 'leak' }),
  roundStarted: () => ({ type: 'roundStarted', round: 0 }),
  roundEnded: () => ({ type: 'roundEnded', round: 0, bonus: 0 }),
  gameWon: () => ({ type: 'gameWon', round: 0 }),
  gameLost: () => ({ type: 'gameLost', round: 0 }),
  speedChanged: () => ({ type: 'speedChanged', speed: 1 }),
  freeplayStarted: () => ({ type: 'freeplayStarted', round: 0 }),
  // P2-01
  towerFx: () => ({
    type: 'towerFx',
    towerId: -1,
    behaviorId: '',
    fx: 'burst',
    x0: 0,
    y0: 0,
    x1: 0,
    y1: 0,
    value: 0,
    unitId: -1,
  }),
  // end P2-01
  // P3-02
  heroLeveled: () => ({ type: 'heroLeveled', towerId: -1, heroType: '', level: 1, xp: 0 }),
  hazardPlaced: () => ({
    type: 'hazardPlaced',
    hazardId: -1,
    towerId: -1,
    x: 0,
    y: 0,
    dirX: 1,
    dirY: 0,
    lane: '',
    visualKey: '',
    pops: 0,
  }),
  hazardRemoved: () => ({ type: 'hazardRemoved', hazardId: -1, reason: 'spent' }),
  statusApplied: () => ({
    type: 'statusApplied',
    unitId: -1,
    status: 'freeze',
    x: 0,
    y: 0,
    towerId: -1,
  }),
  projectileImpact: () => ({
    type: 'projectileImpact',
    towerId: -1,
    x: 0,
    y: 0,
    visual: '',
    expired: false,
  }),
  // end P3-02
  // P5-56
  towerUpgradeUnlocked: () => ({
    type: 'towerUpgradeUnlocked',
    towerType: '',
    path: 0,
    tier: 0,
    name: '',
    xp: 0,
    xpRequired: 0,
  }),
  // end P5-56
  // P5-00
  unitShieldBreak: () => ({
    type: 'unitShieldBreak',
    unitId: -1,
    unitType: '',
    x: 0,
    y: 0,
    towerId: -1,
  }),
  unitPhase: () => ({ type: 'unitPhase', unitId: -1, phased: false, x: 0, y: 0 }),
  unitHeal: () => ({ type: 'unitHeal', unitId: -1, x: 0, y: 0, radius: 0, healed: 0 }),
  unitSpawnTrail: () => ({
    type: 'unitSpawnTrail',
    unitId: -1,
    unitType: '',
    count: 0,
    x: 0,
    y: 0,
  }),
  // end P5-00
  commandResult: () => ({
    type: 'commandResult',
    seq: -1,
    command: 'startRound',
    ok: true,
    reason: null,
    entityId: -1,
  }),
};

export const SIM_EVENT_TYPES = Object.keys(DEFAULTS) as SimEventType[];

type Listener<K extends SimEventType> = (e: SimEventOf<K>) => void;
type AnyListener = (e: SimEvent) => void;

/**
 * Pooled, typed event queue. The sim calls `push(type)` and fills every field of the returned
 * object; `flush()` dispatches in order and recycles the payloads. Steady state: zero allocations.
 */
export class EventQueue {
  private readonly pools = new Map<SimEventType, SimEvent[]>();
  private readonly used = new Map<SimEventType, number>();
  private queue: SimEvent[] = [];
  private length = 0;
  private readonly listeners = new Map<SimEventType, Listener<never>[]>();
  private anyListeners: AnyListener[] = [];
  private flushing = false;

  /** Get a pooled payload for `type`. The caller MUST set every field. Sim-internal. */
  push<K extends SimEventType>(type: K): SimEventOf<K> {
    if (this.flushing) throw new Error(`event "${type}" emitted during flush`);
    let pool = this.pools.get(type);
    if (!pool) this.pools.set(type, (pool = []));
    const n = this.used.get(type) ?? 0;
    let e = pool[n] as SimEventOf<K> | undefined;
    if (!e) {
      e = DEFAULTS[type]() as SimEventOf<K>;
      pool.push(e as SimEvent);
    }
    this.used.set(type, n + 1);
    if (this.length < this.queue.length) this.queue[this.length] = e as SimEvent;
    else this.queue.push(e as SimEvent);
    this.length++;
    return e;
  }

  /** Number of queued events. */
  get pending(): number {
    return this.length;
  }

  /** Payload objects allocated so far, all types (perf tests: must stop growing after warm-up). */
  get pooled(): number {
    let n = 0;
    for (const p of this.pools.values()) n += p.length;
    return n;
  }

  /** Dispatch queued events in order, then recycle payloads. Called by `world.tick()`. */
  flush(): void {
    this.flushing = true;
    try {
      for (let i = 0; i < this.length; i++) {
        const e = this.queue[i] as SimEvent;
        const ls = this.listeners.get(e.type);
        if (ls) for (let j = 0; j < ls.length; j++) (ls[j] as AnyListener)(e);
        for (let j = 0; j < this.anyListeners.length; j++) (this.anyListeners[j] as AnyListener)(e);
      }
    } finally {
      this.length = 0;
      this.used.clear();
      this.flushing = false;
    }
  }

  /** Drop queued events without dispatching (used by `restore`). */
  clear(): void {
    this.length = 0;
    this.used.clear();
  }

  /** Subscribe to one event type. Returns an unsubscribe function. */
  on<K extends SimEventType>(type: K, fn: Listener<K>): () => void {
    let ls = this.listeners.get(type);
    if (!ls) this.listeners.set(type, (ls = []));
    ls.push(fn as Listener<never>);
    return () => {
      const cur = this.listeners.get(type);
      if (cur)
        this.listeners.set(
          type,
          cur.filter((f) => f !== (fn as Listener<never>)),
        );
    };
  }

  /** Subscribe to every event (debug overlay, replay recorder, tests). */
  onAny(fn: AnyListener): () => void {
    this.anyListeners.push(fn);
    return () => {
      this.anyListeners = this.anyListeners.filter((f) => f !== fn);
    };
  }
}
