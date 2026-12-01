/**
 * P7-52: the live bosses of a world, read once per frame for the stacked bars and the damage fx.
 * No Phaser: pure reads of `world.units` into preallocated columns (no per-frame allocation),
 * so it is unit-testable with a real World.
 *
 * Per tracked boss (slot s < `count`): unit id, type, slot index `unit[s]`, lane progress (0..1),
 * total HP fraction (this layer + every boss layer inside it, as the old single bar), own-layer
 * fraction (drives the dmg frames), shield fraction (-1 = none), damage stage and whether it
 * changed this frame, plus a trailing ghost for the bar. `order[0..count)` lists slots
 * furthest-along first.
 *
 * Example:
 *   const t = new BossTracker();
 *   t.setWorld(world);
 *   t.update(world, deltaMs, reduce);
 *   for (let r = 0; r < t.count; r++) { const s = t.order[r]; drawRow(t.frac[s], t.ghost[s * 2]); }
 */
import type { World } from '@sim/world';
import { VIEWS } from '../viewsConfig';
import { bossBelowTable, bossSegments } from '../bossBar';
import { BOSS_FX } from './bossFxConfig';
import { damageStage, ghostStepInPlace, sortByProgressDesc } from './bossFxMath';

const MAX = BOSS_FX.damage.trackMax;

export class BossTracker {
  /** Live bosses tracked this frame (at most `trackMax`). */
  count = 0;
  /** Live bosses in the world this frame, including any beyond `trackMax`. */
  total = 0;
  readonly id = new Int32Array(MAX).fill(-1);
  readonly type = new Int32Array(MAX).fill(-1);
  /** Unit slot index in `world.units` this frame. */
  readonly unit = new Int32Array(MAX);
  readonly progress = new Float64Array(MAX);
  readonly frac = new Float64Array(MAX);
  readonly ownFrac = new Float64Array(MAX);
  readonly shield = new Float64Array(MAX);
  readonly stage = new Int32Array(MAX).fill(-1);
  /** 1 when `stage` went DOWN a step (more damaged) this frame. */
  readonly stageChanged = new Uint8Array(MAX);
  /** [ghost, sinceHitMs] pairs. */
  readonly ghost = new Float64Array(MAX * 2);
  readonly prevFrac = new Float64Array(MAX);
  /** 1 = this slot was first seen this frame (a fresh boss or a new layer type). */
  readonly fresh = new Uint8Array(MAX);
  /** Slots, furthest along the lane first. */
  readonly order = new Int32Array(MAX);
  /** Per unit type: is it a boss, its def name / size / colour, boss HP below, dividers. */
  isBoss: Uint8Array = new Uint8Array(0);
  below: Float64Array = new Float64Array(0);
  segments: (readonly number[])[] = [];
  names: string[] = [];
  sizes: Float64Array = new Float64Array(0);
  colors: Int32Array = new Int32Array(0);
  visualKeys: string[] = [];

  private readonly seen = new Uint8Array(MAX);

  setWorld(world: World): void {
    const units = world.content.units;
    this.isBoss = new Uint8Array(units.length);
    this.sizes = new Float64Array(units.length);
    this.colors = new Int32Array(units.length);
    this.names = units.map((u) => u.def.name);
    this.visualKeys = units.map((u) => u.def.visualKey);
    this.segments = units.map((u, t) => (u.def.boss ? bossSegments(units, t) : []));
    units.forEach((u, t) => {
      this.isBoss[t] = u.def.boss ? 1 : 0;
      this.sizes[t] = u.def.size;
      this.colors[t] = parseInt(u.def.layerColor.slice(1), 16);
    });
    this.below = bossBelowTable(units);
    this.reset();
  }

  reset(): void {
    this.count = 0;
    this.total = 0;
    this.id.fill(-1);
    this.type.fill(-1);
    this.stage.fill(-1);
    this.stageChanged.fill(0);
    this.fresh.fill(0);
  }

  /** Slot of unit id `id`, or -1. */
  slotOf(id: number): number {
    for (let s = 0; s < MAX; s++) if (this.id[s] === id) return s;
    return -1;
  }

  /** Read the world's live bosses. `dtMs` drives the ghost bars; `reduce` snaps them. */
  update(world: World, dtMs: number, reduce: boolean): void {
    const u = world.units;
    const lanes = world.content.lanes;
    const units = world.content.units;
    const th = VIEWS.boss.damageThresholds;
    this.seen.fill(0);
    this.stageChanged.fill(0);
    this.fresh.fill(0);
    let total = 0;
    for (let i = 0; i < u.count; i++) {
      if (u.alive[i] !== 1) continue;
      const type = u.type[i] as number;
      if (this.isBoss[type] !== 1) continue;
      total++;
      const id = u.id[i] as number;
      let s = this.slotOf(id);
      if (s < 0) {
        s = this.freeSlot();
        if (s < 0) continue; // more bosses than trackMax: the rest get no fx / bar
        this.id[s] = id;
        this.type[s] = -1;
      }
      this.seen[s] = 1;
      const maxHp = u.maxHp[i] as number;
      const hp = u.hp[i] as number;
      const defHp = Math.max(1, units[type]?.def.hp ?? 1);
      const belowHp = (this.below[type] as number) * (maxHp / defHp);
      const frac = Math.min(1, Math.max(0, (hp + belowHp) / Math.max(1, maxHp + belowHp)));
      const own = Math.min(1, Math.max(0, hp / Math.max(1, maxHp)));
      const st = damageStage(own, th);
      if (this.type[s] !== type) {
        // a fresh boss, or the same id became its boss child (Titan -> Dreadnought)
        this.type[s] = type;
        this.fresh[s] = 1;
        this.ghost[s * 2] = frac;
        this.ghost[s * 2 + 1] = 0;
        this.prevFrac[s] = frac;
        this.stage[s] = st;
      } else if (st > (this.stage[s] as number)) {
        this.stageChanged[s] = 1;
        this.stage[s] = st;
      } else this.stage[s] = st; // healed back up: follow silently
      this.unit[s] = i;
      this.frac[s] = frac;
      this.ownFrac[s] = own;
      const lane = lanes[u.lane[i] as number];
      this.progress[s] = lane && lane.length > 0 ? (u.distance[i] as number) / lane.length : 0;
      const sm = world.shieldMax(type);
      this.shield[s] = sm > 0 ? Math.min(1, Math.max(0, (u.shield[i] as number) / sm)) : -1;
      ghostStepInPlace(this.ghost, s * 2, frac, this.prevFrac[s] as number, dtMs, reduce);
      this.prevFrac[s] = frac;
    }
    let n = 0;
    for (let s = 0; s < MAX; s++) {
      if (this.seen[s] === 1) this.order[n++] = s;
      else if (this.id[s] !== -1) {
        this.id[s] = -1;
        this.type[s] = -1;
      }
    }
    sortByProgressDesc(this.order, this.progress, n);
    this.count = n;
    this.total = total;
  }

  private freeSlot(): number {
    for (let s = 0; s < MAX; s++) if (this.id[s] === -1 && this.seen[s] === 0) return s;
    return -1;
  }
}
