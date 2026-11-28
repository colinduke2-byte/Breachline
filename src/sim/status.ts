/**
 * Status engine (P2-01). Two parts:
 *  1. `isStrongerStatus`: the frozen stacking comparison (G0 F10). The rule is documented on
 *     `StatusApplicationSchema` in src/data/schemas.ts:
 *       same status + same stackKey → strictly stronger replaces wholesale (fields, duration,
 *       credited tower); otherwise keep the old one and extend its duration to max(remaining, new).
 *  2. `StatusStore`: the per-unit runtime, owned by the world. Allocation-free per tick.
 *
 * ── Runtime semantics (P2-01, for G2a) ──────────────────────────────────────────────────────
 *  Applying (world `applyStatusTo`, reached by `ctx.applyStatus`, projectile/chain/beam/ramp
 *  `onHit` and burst `statuses`, and the `applyStatus` ability effect):
 *   - dead units and units filtered by `appliesTo` ('boss' / 'nonBoss') are skipped;
 *   - freeze: skipped on a boss unless it has `bossSlowFactor`; skipped on a cryo-immune layer
 *     unless `bypassImmunity` (Glacier Core) or a vulnerable status removed the cryo immunity;
 *   - burn: skipped on a layer immune to the burn's damage (same rule as a hit); the damage
 *     amount is the source tower's buffed amount AT APPLICATION (later buffs don't change it);
 *   - then the stacking rule above, per (status, stackKey).
 *  Effects, while the status lasts:
 *   - freeze: speed 0 (a boss with `bossSlowFactor`: speed × factor);
 *   - stun: speed 0, bosses too;
 *   - slow: speed × factor (several slows with different stackKeys multiply);
 *   - burn: one hit of `damage` every `tickInterval` s through the damage pipeline, credited to
 *     the source tower (pops, cash); the first tick is one interval after application;
 *   - vulnerable: every hit on the unit deals `bonusDamage` more (added to the raw amount, from
 *     all sources), and its layers lose the `removeImmunity` immunities (hits AND targeting).
 *  Statuses belong to the unit ID: when a layer pops, the first child (same id, same slot)
 *  KEEPS them. G2a F2: the EXTRA children (appended) INHERIT the parent's freeze, stun, slow
 *  and vulnerable entries with the time left (and the same credited tower), each re-checked
 *  against the child with the applying rules above (appliesTo, boss freeze, cryo immunity minus
 *  the inherited vulnerable removals; so a Cryo child of a frozen Hybrid stays unfrozen unless
 *  the freeze has `bypassImmunity`). Burn is NOT inherited (one DoT per unit id, no duplicated
 *  damage). So a frozen unit popped by any tower splits into frozen children. Statuses applied
 *  AFTER a damaging hit (burst `status`, `onHit`) also reach the children that hit spawned:
 *  `burst`, `chain`, `beam`, `rampBeam`, projectile `onHit` and `splash.onHit` apply them to the
 *  spawned children too (`applyToSpawned` in src/sim/behaviors/spawned.ts). A destroyed or
 *  leaked unit's statuses are dropped at the end of the tick. Durations and burn timers run only in the round phase (tick
 *  step 7, before movement), so they pause in the build phase like every match timer.
 *  Deterministic: entries are kept per slot in application order; burn ticks run in slot order.
 */
import type { StatusApplication } from '@data/schemas';
import { damageMask } from './masks';

/** Compare two numbers where higher is stronger: 1 = a stronger, -1 = b stronger, 0 = equal. */
const cmp = (a: number, b: number): number => (a > b ? 1 : a < b ? -1 : 0);

/** The key used to group statuses that do not stack. */
export const statusStackKey = (s: StatusApplication): string => s.stackKey ?? s.status;

/**
 * True if `next` is STRICTLY stronger than `cur` (same status kind; different kinds → false).
 * freeze: bypassImmunity, then lower bossSlowFactor (absent = weakest); slow: lower factor;
 * stun: never; burn: higher damage per second; vulnerable: more removeImmunity, then bonusDamage.
 */
export function isStrongerStatus(next: StatusApplication, cur: StatusApplication): boolean {
  if (next.status !== cur.status) return false;
  switch (next.status) {
    case 'freeze': {
      const c = cur as typeof next;
      const byp = cmp(next.bypassImmunity ? 1 : 0, c.bypassImmunity ? 1 : 0);
      if (byp !== 0) return byp > 0;
      // lower factor = stronger slow on bosses; absent = no slow at all (factor 1)
      return cmp(1 - (next.bossSlowFactor ?? 1), 1 - (c.bossSlowFactor ?? 1)) > 0;
    }
    case 'slow':
      return next.factor < (cur as typeof next).factor;
    case 'stun':
      return false;
    case 'burn': {
      const c = cur as typeof next;
      return next.damage.amount / next.tickInterval > c.damage.amount / c.tickInterval;
    }
    case 'vulnerable': {
      const c = cur as typeof next;
      const imm = cmp(next.removeImmunity.length, c.removeImmunity.length);
      if (imm !== 0) return imm > 0;
      return next.bonusDamage > c.bonusDamage;
    }
  }
}

// ── status bits (render read API: `world.statusMask`) ──────────────────────────────────────

export const STATUS_FREEZE = 1;
export const STATUS_SLOW = 2;
export const STATUS_STUN = 4;
export const STATUS_BURN = 8;
export const STATUS_VULNERABLE = 16;

export const STATUS_BIT: Readonly<Record<StatusApplication['status'], number>> = {
  freeze: STATUS_FREEZE,
  slow: STATUS_SLOW,
  stun: STATUS_STUN,
  burn: STATUS_BURN,
  vulnerable: STATUS_VULNERABLE,
};

/** Interned status specs of one match (src/sim/variants.ts builds it at compile time). */
export interface StatusTable {
  /** Every StatusApplication object the content can apply. */
  readonly specs: readonly StatusApplication[];
  readonly index: ReadonlyMap<StatusApplication, number>;
  /** Stack group per spec: same (status, stackKey) ⇒ same group id. */
  readonly group: readonly number[];
}

/** Build a `StatusTable` from interned specs (stack groups numbered in first-seen order). */
export function makeStatusTable(specs: readonly StatusApplication[]): StatusTable {
  const index = new Map<StatusApplication, number>();
  const groups = new Map<string, number>();
  const group: number[] = [];
  specs.forEach((s, i) => {
    index.set(s, i);
    const k = `${s.status}|${statusStackKey(s)}`;
    let g = groups.get(k);
    if (g === undefined) groups.set(k, (g = groups.size));
    group.push(g);
  });
  return { specs, index, group };
}

/** What the store needs from the world while ticking (one object, created once). */
export interface StatusHost {
  /** A burn tick on unit slot `slot` (the world runs it through the damage pipeline). */
  burn(
    slot: number,
    spec: StatusApplication & { status: 'burn' },
    amount: number,
    src: number,
  ): void;
  isAlive(slot: number): boolean;
}

/** Serialized status entry (in slot order, then application order). */
export interface StatusEntrySnapshot {
  unitId: number;
  spec: number;
  left: number;
  source: number;
  amount: number;
  timer: number;
}

/** Read-only per-slot status bits for the renderer (see `World.statusMask`). */
export interface StatusView {
  /** Bitmask of STATUS_* per unit slot (index like `world.units`). */
  readonly mask: ArrayLike<number>;
}

const NONE = -1;
const EPS = 1e-9;

/**
 * Per-unit status runtime. Entries live in a pool (struct of arrays, free list); each unit slot
 * has a singly linked list in application order. Slots follow the unit store: the world calls
 * `sync(count)` before using a slot (new slots start empty) and `compact(alive, count)` right
 * BEFORE `UnitStore.compact()` (same stable rule, so slot i keeps meaning the same unit).
 */
export class StatusStore implements StatusView {
  /** Slots initialized so far (= the unit store count after the last sync/compact). */
  private slots = 0;
  head: Int32Array;
  mask: Uint8Array;
  // entry pool
  private eNext: Int32Array;
  private eSpec: Int32Array;
  private eLeft: Float64Array;
  private eSource: Int32Array;
  private eAmount: Float64Array;
  private eTimer: Float64Array;
  private freeHead = NONE;
  private used = 0;
  /** Live entries (fast path: 0 ⇒ nothing to do). */
  active = 0;
  private readonly removeMasks: Int32Array;

  constructor(
    private readonly table: StatusTable,
    slotCapacity = 2048,
    entryCapacity = 1024,
  ) {
    this.head = new Int32Array(slotCapacity).fill(NONE);
    this.mask = new Uint8Array(slotCapacity);
    this.eNext = new Int32Array(entryCapacity);
    this.eSpec = new Int32Array(entryCapacity);
    this.eLeft = new Float64Array(entryCapacity);
    this.eSource = new Int32Array(entryCapacity);
    this.eAmount = new Float64Array(entryCapacity);
    this.eTimer = new Float64Array(entryCapacity);
    this.removeMasks = new Int32Array(table.specs.length);
    table.specs.forEach((s, i) => {
      if (s.status === 'vulnerable') this.removeMasks[i] = damageMask(s.removeImmunity);
    });
  }

  /** Entry pool capacity (perf tests: must not grow after warm-up). */
  get capacity(): number {
    return this.eSpec.length;
  }

  /** Make slots [0, count) valid; slots appended since the last call start empty. */
  sync(count: number): void {
    if (count <= this.slots) return;
    if (count > this.head.length) {
      let cap = this.head.length;
      while (cap < count) cap *= 2;
      const h = new Int32Array(cap).fill(NONE);
      h.set(this.head.subarray(0, this.slots));
      const m = new Uint8Array(cap);
      m.set(this.mask.subarray(0, this.slots));
      this.head = h;
      this.mask = m;
    }
    this.head.fill(NONE, this.slots, count);
    this.mask.fill(0, this.slots, count);
    this.slots = count;
  }

  private alloc(): number {
    if (this.freeHead !== NONE) {
      const e = this.freeHead;
      this.freeHead = this.eNext[e] as number;
      return e;
    }
    if (this.used === this.eSpec.length) this.growEntries();
    return this.used++;
  }

  private growEntries(): void {
    const cap = this.eSpec.length * 2;
    const i32 = (a: Int32Array): Int32Array => {
      const n = new Int32Array(cap);
      n.set(a);
      return n;
    };
    const f64 = (a: Float64Array): Float64Array => {
      const n = new Float64Array(cap);
      n.set(a);
      return n;
    };
    this.eNext = i32(this.eNext);
    this.eSpec = i32(this.eSpec);
    this.eSource = i32(this.eSource);
    this.eLeft = f64(this.eLeft);
    this.eAmount = f64(this.eAmount);
    this.eTimer = f64(this.eTimer);
  }

  private release(e: number): void {
    this.eNext[e] = this.freeHead;
    this.freeHead = e;
    this.active--;
  }

  private refreshMask(slot: number): void {
    let m = 0;
    for (let e = this.head[slot] as number; e !== NONE; e = this.eNext[e] as number) {
      m |= STATUS_BIT[(this.table.specs[this.eSpec[e] as number] as StatusApplication).status];
    }
    this.mask[slot] = m;
  }

  /**
   * Apply interned spec `si` to slot `slot` with the stacking rule. `amount` = burn damage per
   * tick (buffed at application), else 0. `source` = credited tower id (-1 none). The caller has
   * already checked appliesTo / immunity. Returns true if an entry was added or replaced.
   */
  apply(slot: number, si: number, source: number, amount: number): boolean {
    this.sync(slot + 1);
    const specs = this.table.specs;
    const spec = specs[si] as StatusApplication;
    const g = this.table.group[si] as number;
    let tail = NONE;
    for (let e = this.head[slot] as number; e !== NONE; e = this.eNext[e] as number) {
      tail = e;
      const cur = this.eSpec[e] as number;
      if (this.table.group[cur] !== g) continue;
      if (isStrongerStatus(spec, specs[cur] as StatusApplication)) {
        this.fill(e, si, spec, source, amount);
        this.refreshMask(slot);
        return true;
      }
      if (spec.duration > (this.eLeft[e] as number)) this.eLeft[e] = spec.duration;
      return false;
    }
    const e = this.alloc();
    this.active++;
    this.eNext[e] = NONE;
    this.fill(e, si, spec, source, amount);
    if (tail === NONE) this.head[slot] = e;
    else this.eNext[tail] = e;
    this.refreshMask(slot);
    return true;
  }

  private fill(e: number, si: number, spec: StatusApplication, source: number, amount: number) {
    this.eSpec[e] = si;
    this.eLeft[e] = spec.duration;
    this.eSource[e] = source;
    this.eAmount[e] = amount;
    this.eTimer[e] = spec.status === 'burn' ? spec.tickInterval : 0;
  }

  /**
   * G2a F2: copy every entry of slot `from` that `accept(specIndex)` allows onto slot `to` (an
   * extra child appended this tick, so it has no entries yet), keeping the time left, the
   * credited source, the amount and the burn timer, in application order. Allocation-free
   * (pool entries); `accept` is a world-owned function created once.
   */
  inherit(from: number, to: number, accept: (spec: number) => boolean): void {
    if (from >= this.slots) return;
    this.sync(to + 1);
    let tail = NONE;
    for (let e = this.head[to] as number; e !== NONE; e = this.eNext[e] as number) tail = e;
    let added = false;
    for (let e = this.head[from] as number; e !== NONE; e = this.eNext[e] as number) {
      const si = this.eSpec[e] as number;
      if (!accept(si)) continue;
      const c = this.alloc();
      this.active++;
      this.eNext[c] = NONE;
      this.eSpec[c] = si;
      this.eLeft[c] = this.eLeft[e] as number;
      this.eSource[c] = this.eSource[e] as number;
      this.eAmount[c] = this.eAmount[e] as number;
      this.eTimer[c] = this.eTimer[e] as number;
      if (tail === NONE) this.head[to] = c;
      else this.eNext[tail] = c;
      tail = c;
      added = true;
    }
    if (added) this.refreshMask(to);
  }

  /**
   * Movement factor of slot `slot` (1 = normal, 0 = frozen/stunned). `boss`: the unit's CURRENT
   * layer is a boss (freeze then slows by `bossSlowFactor`).
   */
  speedFactor(slot: number, boss: boolean): number {
    if (slot >= this.slots) return 1;
    let f = 1;
    for (let e = this.head[slot] as number; e !== NONE; e = this.eNext[e] as number) {
      const s = this.table.specs[this.eSpec[e] as number] as StatusApplication;
      if (s.status === 'stun') return 0;
      if (s.status === 'freeze') {
        if (!boss) return 0;
        f *= s.bossSlowFactor ?? 1;
      } else if (s.status === 'slow') f *= s.factor;
    }
    return f;
  }

  /** Extra raw damage per hit on slot `slot` (vulnerable), 0 if none. */
  bonusDamage(slot: number): number {
    if (slot >= this.slots) return 0;
    let b = 0;
    for (let e = this.head[slot] as number; e !== NONE; e = this.eNext[e] as number) {
      const s = this.table.specs[this.eSpec[e] as number] as StatusApplication;
      if (s.status === 'vulnerable') b += s.bonusDamage;
    }
    return b;
  }

  /** Damage-type mask of immunities removed from slot `slot` (vulnerable), 0 if none. */
  removedImmunities(slot: number): number {
    if (slot >= this.slots) return 0;
    let m = 0;
    for (let e = this.head[slot] as number; e !== NONE; e = this.eNext[e] as number) {
      m |= this.removeMasks[this.eSpec[e] as number] as number;
    }
    return m;
  }

  /**
   * Advance every entry by `dt` (round phase only): burn ticks (via `host.burn`, slot order then
   * application order), then expiry. Stops processing a slot once its unit is destroyed.
   */
  tick(dt: number, count: number, host: StatusHost): void {
    if (this.active === 0) return;
    this.sync(count);
    const specs = this.table.specs;
    for (let i = 0; i < count; i++) {
      if ((this.head[i] as number) === NONE || !host.isAlive(i)) continue;
      let prev = NONE;
      let e = this.head[i] as number;
      let changed = false;
      while (e !== NONE) {
        const next = this.eNext[e] as number;
        const s = specs[this.eSpec[e] as number] as StatusApplication;
        if (s.status === 'burn') {
          let t = (this.eTimer[e] as number) - dt;
          while (t <= EPS && host.isAlive(i)) {
            host.burn(i, s, this.eAmount[e] as number, this.eSource[e] as number);
            t += s.tickInterval;
          }
          this.eTimer[e] = t;
        }
        const left = (this.eLeft[e] as number) - dt;
        if (left <= EPS) {
          if (prev === NONE) this.head[i] = next;
          else this.eNext[prev] = next;
          this.release(e);
          changed = true;
        } else {
          this.eLeft[e] = left;
          prev = e;
        }
        e = next;
        if (!host.isAlive(i)) break;
      }
      if (changed) this.refreshMask(i);
    }
  }

  /**
   * Stable compaction in lockstep with `UnitStore.compact()`: call it right BEFORE that, with the
   * unit store's `alive` column. Dead slots' entries are freed.
   */
  compact(alive: ArrayLike<number>, count: number): void {
    this.sync(count);
    let w = 0;
    for (let r = 0; r < count; r++) {
      if (alive[r] !== 1) {
        for (let e = this.head[r] as number; e !== NONE;) {
          const n = this.eNext[e] as number;
          this.release(e);
          e = n;
        }
        continue;
      }
      if (w !== r) {
        this.head[w] = this.head[r] as number;
        this.mask[w] = this.mask[r] as number;
      }
      w++;
    }
    this.slots = w;
  }

  /** Entries in slot order then application order, keyed by unit id (`ids[slot]`). */
  snapshot(ids: ArrayLike<number>, count: number): StatusEntrySnapshot[] {
    const out: StatusEntrySnapshot[] = [];
    const n = Math.min(count, this.slots);
    for (let i = 0; i < n; i++) {
      for (let e = this.head[i] as number; e !== NONE; e = this.eNext[e] as number) {
        out.push({
          unitId: ids[i] as number,
          spec: this.eSpec[e] as number,
          left: this.eLeft[e] as number,
          source: this.eSource[e] as number,
          amount: this.eAmount[e] as number,
          timer: this.eTimer[e] as number,
        });
      }
    }
    return out;
  }

  /** Rebuild from a snapshot. `slotOf(unitId)` = the restored unit store's index (or -1). */
  restore(entries: readonly StatusEntrySnapshot[], count: number, slotOf: (id: number) => number) {
    this.slots = 0;
    this.freeHead = NONE;
    this.used = 0;
    this.active = 0;
    this.sync(count);
    const tails = new Map<number, number>();
    for (const s of entries) {
      const slot = slotOf(s.unitId);
      if (slot < 0 || s.spec < 0 || s.spec >= this.table.specs.length) {
        throw new Error(`status snapshot: bad entry for unit ${s.unitId}`);
      }
      const e = this.alloc();
      this.active++;
      this.eNext[e] = NONE;
      this.eSpec[e] = s.spec;
      this.eLeft[e] = s.left;
      this.eSource[e] = s.source;
      this.eAmount[e] = s.amount;
      this.eTimer[e] = s.timer;
      const tail = tails.get(slot);
      if (tail === undefined) this.head[slot] = e;
      else this.eNext[tail] = e;
      tails.set(slot, e);
    }
    for (const slot of tails.keys()) this.refreshMask(slot);
  }
}
