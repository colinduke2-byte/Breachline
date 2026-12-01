/**
 * P5-58: Wave 5 unit tells, drawn into ONE Graphics per frame (cleared and refilled; Phaser
 * reuses its command buffer, so steady state does not allocate):
 *  - shield ring: an arc around every unit whose layer has a shield (`world.shieldMax(type)` > 0),
 *    its sweep = shield left / shield max, over a faint full circle (Aegis). Gameplay tell: kept
 *    on Graphics Low.
 *  - break flash: an expanding white ring on `unitShieldBreak` (off on Low; on Reduce motion it
 *    fades in place without growing).
 *  - heal pulse: a green ring out to the event radius on `unitHeal` with `healed > 0` (Mender;
 *    off on Low; static on Reduce motion).
 * Flashes and pulses live in a fixed ring of struct-of-arrays slots (`VIEWS.unitFx.pool`).
 *
 * P7-53 additions (tuning in `UNIT_FX`, all pooled, no per-frame allocation):
 *  - pop confetti: 5-8 outlined shards in the popped layer's colour plus a white ring, scaled by
 *    the layer's tier (RBE). Low: 3 shards, no ring. Reduce motion: shards fade in place.
 *  - speed trail: a tapered streak behind fast layer types (def.speed >= trail.minSpeed), drawn
 *    under the unit. Off on Low.
 *  - fortified steel plates (code overlay). Off on Low (the tint covers it).
 *  - armour chips: sparks when a fortified / multi-HP layer loses HP. TODO(P7-50): switch to its
 *    impact events if it adds a per-unit hit event; today it watches the unit's HP column.
 *  - squash-and-stretch: `squash(id, now)` for spawned children and a popped unit's survivor.
 */
import type Phaser from 'phaser';
import { MOD_FORTIFIED } from '@sim/masks';
import type { World } from '@sim/world';
import { DEPTHS } from '../config';
import { VIEWS } from './viewsConfig';
import { UNIT_FX } from './unitFxConfig';

const F = VIEWS.unitFx;
const U = UNIT_FX;
const TAU = Math.PI * 2;
const K_NONE = 0;
const K_BREAK = 1;
const K_HEAL = 2;

/** Shield sweep in radians for `left` of `max` (0 when there is no shield). Pure. */
export function shieldSweep(left: number, max: number): number {
  if (!(max > 0) || !(left > 0)) return 0;
  return Math.PI * 2 * Math.min(1, left / max);
}

/** Pure: layer tier 0..1 from its total RBE (HP + children), for pop size and shard count. */
export function popTier(rbe: number): number {
  if (!(rbe > 0)) return 0;
  return Math.min(1, Math.log2(1 + rbe) / U.pop.tierLog);
}

/** Pure: shard count for a tier (Low always `lowShards`). */
export function popShardCount(tier: number, low: boolean): number {
  if (low) return U.pop.lowShards;
  return Math.round(U.pop.minShards + (U.pop.maxShards - U.pop.minShards) * tier);
}

/** Pure: squash wave in [-amp, amp] at progress t (0 = just spawned, >= 1 = done = 0). */
export function squashWave(t: number): number {
  if (!(t >= 0) || t >= 1) return 0;
  return U.squash.amp * (1 - t) * Math.cos(t * U.squash.waves * Math.PI);
}

/** Pure: deterministic 0..1 from two ints (presentation variety, never sim state). */
export function hash01(a: number, b: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function lerp(r: readonly [number, number], t: number): number {
  return r[0] + (r[1] - r[0]) * t;
}

function lighten(c: number, f: number): number {
  const r = (c >> 16) & 255;
  const g = (c >> 8) & 255;
  const b = c & 255;
  return (
    (Math.round(r + (255 - r) * f) << 16) |
    (Math.round(g + (255 - g) * f) << 8) |
    Math.round(b + (255 - b) * f)
  );
}

export class UnitFx {
  /** Null in headless test scenes without a Graphics factory (then nothing is drawn). */
  private readonly g: Phaser.GameObjects.Graphics | null;
  private readonly kind = new Uint8Array(F.pool);
  private readonly start = new Float64Array(F.pool);
  private readonly px = new Float64Array(F.pool);
  private readonly py = new Float64Array(F.pool);
  private readonly rad = new Float64Array(F.pool);
  private next = 0;
  private offs: (() => void)[] = [];
  private reduced = false;
  private reduceMotion = false;
  /** Per unit type: max shield HP (0 = none), refreshed every frame (HP scaling can change). */
  private shieldTypes: number[] = [];
  private anyShield = false;
  // P7-53: per unit type presentation tables
  private typeColor: number[] = [];
  private typeLight: number[] = [];
  private typeTier: number[] = [];
  private typeFast: boolean[] = [];
  private typeArmored: boolean[] = [];
  private typeBoss: boolean[] = [];
  private typeIdx = new Map<string, number>();
  private anyFast = false;
  // pop confetti pool
  private readonly popStart = new Float64Array(U.pop.pool).fill(-1e9);
  private readonly popX = new Float64Array(U.pop.pool);
  private readonly popY = new Float64Array(U.pop.pool);
  private readonly popColor = new Int32Array(U.pop.pool);
  private readonly popTierV = new Float32Array(U.pop.pool);
  private readonly popSeed = new Int32Array(U.pop.pool);
  private readonly popLow = new Uint8Array(U.pop.pool);
  private popNext = 0;
  private popSerial = 0;
  // armour chip pool
  private readonly chipStart = new Float64Array(U.chip.pool).fill(-1e9);
  private readonly chipX = new Float64Array(U.chip.pool);
  private readonly chipY = new Float64Array(U.chip.pool);
  private readonly chipSeed = new Int32Array(U.chip.pool);
  private chipNext = 0;
  private lastChip = -1e9;
  // per slot HP watch (chips)
  private watchId = new Float64Array(64).fill(-1);
  private watchType = new Int32Array(64).fill(-1);
  private watchHp = new Float64Array(64);
  // G7-D7 squash: direct-mapped slots, unit id -> start ms (preallocated, no per-spawn alloc)
  private readonly squashId = new Float64Array(U.squash.slots).fill(-1);
  private readonly squashAt = new Float64Array(U.squash.slots);
  private squashLast = -Infinity;
  private squashClock = -Infinity;
  private lastSweep = 0;
  private readonly under: Phaser.GameObjects.Graphics | null;

  constructor(scene: Phaser.Scene) {
    this.g =
      typeof scene.add?.graphics === 'function' ? scene.add.graphics().setDepth(F.depth) : null;
    // trails sit under the units (shadows 19, ground units 20)
    this.under =
      typeof scene.add?.graphics === 'function'
        ? scene.add.graphics().setDepth(DEPTHS.units - 0.5)
        : null;
  }

  setReducedEffects(low: boolean): void {
    this.reduced = low;
    if (low) {
      this.kind.fill(K_NONE);
      this.chipStart.fill(-1e9);
    }
  }

  setReduceMotion(on: boolean): void {
    this.reduceMotion = on;
  }

  setWorld(world: World, now: () => number): void {
    for (const off of this.offs) off();
    this.kind.fill(K_NONE);
    this.shieldTypes = world.content.units.map((u) => (u.def.shield ? 1 : 0));
    this.anyShield = this.shieldTypes.some((v) => v > 0);
    const units = world.content.units;
    this.typeIdx.clear();
    this.typeColor = units.map((u) => parseInt(u.def.layerColor.slice(1), 16));
    this.typeLight = this.typeColor.map((c) => lighten(c, 0.55));
    this.typeTier = units.map((u) => popTier(u.def.hp + u.childRbe));
    this.typeFast = units.map((u) => !u.def.boss && u.def.speed >= U.trail.minSpeed);
    this.anyFast = this.typeFast.some(Boolean);
    this.typeArmored = units.map((u) => u.def.hp > 1 || u.def.fortifiable);
    this.typeBoss = units.map((u) => u.def.boss);
    units.forEach((u, i) => this.typeIdx.set(u.def.id, i));
    this.popStart.fill(-1e9);
    this.chipStart.fill(-1e9);
    this.squashId.fill(-1);
    this.squashLast = this.squashClock = -Infinity;
    this.watchId.fill(-1);
    const ev = world.events;
    this.offs = [
      ev.on('layerPopped', (e) => {
        const t = this.typeIdx.get(e.unitType);
        if (t === undefined || this.typeBoss[t]) return; // bosses have BossExplosions
        this.addPop(now(), e.x, e.y, t);
        if (e.childType !== '' && !this.reduced && !this.reduceMotion)
          this.startSquash(e.unitId, now());
      }),
      ev.on('unitSpawned', (e) => {
        if (e.parentId >= 0 && !this.reduced && !this.reduceMotion)
          this.startSquash(e.unitId, now());
      }),
      ev.on('unitShieldBreak', (e) => {
        if (!this.reduced) this.add(K_BREAK, now(), e.x, e.y, 0);
      }),
      ev.on('unitHeal', (e) => {
        if (!this.reduced && e.healed > 0) this.add(K_HEAL, now(), e.x, e.y, e.radius);
      }),
    ];
  }

  private addPop(t: number, x: number, y: number, type: number): void {
    const i = this.popNext;
    this.popNext = (i + 1) % U.pop.pool;
    this.popStart[i] = t;
    this.popX[i] = x;
    this.popY[i] = y;
    this.popColor[i] = this.typeColor[type] as number;
    this.popTierV[i] = this.typeTier[type] as number;
    this.popSeed[i] = ++this.popSerial;
    this.popLow[i] = this.reduced ? 1 : 0;
  }

  private addChip(t: number, x: number, y: number): void {
    if (t - this.lastChip < U.chip.minGapMs) return;
    this.lastChip = t;
    const i = this.chipNext;
    this.chipNext = (i + 1) % U.chip.pool;
    this.chipStart[i] = t;
    this.chipX[i] = x;
    this.chipY[i] = y;
    this.chipSeed[i] = ++this.popSerial;
  }

  /**
   * Squash wave (-amp..amp) for unit `id` at `nowMs`; 0 when none. UnitViews stretches the sprite
   * along its travel axis by `1 + wave` and squashes the cross axis by the inverse.
   */
  squash(id: number, nowMs: number): number {
    if (nowMs > this.squashClock) this.squashClock = nowMs;
    const k = id & (U.squash.slots - 1);
    if (this.squashId[k] !== id) return 0;
    const t = (nowMs - (this.squashAt[k] as number)) / U.squash.ms;
    if (t >= 1) {
      this.squashId[k] = -1;
      return 0;
    }
    return squashWave(t);
  }

  /** True while a squash may still be running (lets UnitViews skip the per-unit lookup). */
  get squashing(): boolean {
    return this.squashClock - this.squashLast < U.squash.ms;
  }

  private startSquash(id: number, t: number): void {
    const k = id & (U.squash.slots - 1);
    this.squashId[k] = id;
    this.squashAt[k] = t;
    if (t > this.squashLast) this.squashLast = t;
    if (t > this.squashClock) this.squashClock = t;
  }

  private add(k: number, t: number, x: number, y: number, r: number): void {
    const i = this.next;
    this.next = (i + 1) % F.pool;
    this.kind[i] = k;
    this.start[i] = t;
    this.px[i] = x;
    this.py[i] = y;
    this.rad[i] = r;
  }

  /**
   * Redraw. `xs` / `ys` / `sizes`: the drawn (interpolated) position and display size of unit
   * slots 0..n-1 (UnitViews passes its own per-slot arrays). `nowMs`: the scene clock.
   */
  draw(
    world: World,
    xs: ArrayLike<number>,
    ys: ArrayLike<number>,
    sizes: ArrayLike<number>,
    n: number,
    nowMs: number,
    angles?: ArrayLike<number>,
  ): void {
    const g = this.g;
    if (!g) return;
    g.clear();
    this.under?.clear();
    this.drawUnitTells(world, g, xs, ys, sizes, n, nowMs, angles);
    if (this.anyShield) {
      const u = world.units;
      for (let i = 0; i < n; i++) {
        const type = u.type[i] as number;
        if (!this.shieldTypes[type]) continue;
        const max = world.shieldMax(type);
        const sweep = shieldSweep(u.shield[i] as number, max);
        if (sweep <= 0) continue;
        const r = (sizes[i] as number) * F.shieldRadiusFrac;
        const x = xs[i] as number;
        const y = ys[i] as number;
        g.lineStyle(F.shieldWidth, F.shieldColor, F.shieldBackAlpha);
        g.strokeCircle(x, y, r);
        g.lineStyle(F.shieldWidth, F.shieldColor, F.shieldAlpha);
        g.beginPath();
        g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + sweep, false);
        g.strokePath();
      }
    }
    this.drawPops(g, nowMs);
    this.drawChips(g, nowMs);
    for (let i = 0; i < F.pool; i++) {
      const k = this.kind[i] as number;
      if (k === K_NONE) continue;
      const ms = k === K_BREAK ? F.breakMs : F.healMs;
      const t = (nowMs - (this.start[i] as number)) / ms;
      if (t >= 1 || t < 0) {
        this.kind[i] = K_NONE;
        continue;
      }
      const grow = this.reduceMotion ? 1 : t;
      if (k === K_BREAK) {
        const r = F.breakRadius * (1 + (F.breakGrow - 1) * grow);
        g.lineStyle(3, F.breakColor, 1 - t);
        g.strokeCircle(this.px[i] as number, this.py[i] as number, r);
      } else {
        const r =
          (this.rad[i] as number) *
          (this.reduceMotion ? 1 : F.healStartFrac + (1 - F.healStartFrac) * grow);
        g.lineStyle(2, F.healColor, F.healAlpha * (1 - t));
        g.strokeCircle(this.px[i] as number, this.py[i] as number, r);
      }
    }
  }

  /** Trails, steel plates and the armour-chip HP watch (per live unit). */
  private drawUnitTells(
    world: World,
    g: Phaser.GameObjects.Graphics,
    xs: ArrayLike<number>,
    ys: ArrayLike<number>,
    sizes: ArrayLike<number>,
    n: number,
    nowMs: number,
    angles: ArrayLike<number> | undefined,
  ): void {
    const u = world.units;
    if (n > this.watchId.length) this.growWatch(n);
    const T = U.trail;
    const P = U.plates;
    const under = this.under;
    const lite = this.reduced;
    for (let i = 0; i < n; i++) {
      const id = u.id[i] as number;
      const type = u.type[i] as number;
      const hp = u.hp[i] as number;
      const x = xs[i] as number;
      const y = ys[i] as number;
      const size = sizes[i] as number;
      const mods = u.mods[i] as number;
      // armour chips: same unit and layer, HP went down, still standing
      if (
        !lite &&
        this.watchId[i] === id &&
        this.watchType[i] === type &&
        hp < (this.watchHp[i] as number) &&
        hp > 0 &&
        (mods & MOD_FORTIFIED || this.typeArmored[type])
      )
        this.addChip(nowMs, x, y);
      this.watchId[i] = id;
      this.watchType[i] = type;
      this.watchHp[i] = hp;
      if (lite) continue;
      if (this.anyFast && under && angles && this.typeFast[type]) {
        const a = angles[i] as number;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const len = size * T.lengthFrac;
        const w = size * T.widthFrac * 0.5;
        const bx = x - dx * size * 0.3;
        const by = y - dy * size * 0.3;
        const tx = bx - dx * len;
        const ty = by - dy * len;
        const nx = -dy * w;
        const ny = dx * w;
        under.fillStyle(this.typeColor[type] as number, T.alpha);
        under.fillTriangle(bx + nx, by + ny, bx - nx, by - ny, tx, ty);
        under.fillStyle(this.typeLight[type] as number, T.coreAlpha);
        under.fillTriangle(
          bx + nx * 0.4,
          by + ny * 0.4,
          bx - nx * 0.4,
          by - ny * 0.4,
          bx - dx * len * 0.65,
          by - dy * len * 0.65,
        );
      }
      if (mods & MOD_FORTIFIED) {
        const r = size * P.radiusFrac;
        const step = TAU / P.count;
        const glint = this.reduceMotion ? 0 : ((nowMs / P.glintMs + i * 0.31) % 1) * TAU;
        for (let k = 0; k < P.count; k++) {
          const mid = step * (k + 0.5);
          const a0 = mid - P.sweep / 2;
          const a1 = mid + P.sweep / 2;
          g.lineStyle(P.widthPx + 3, P.outline, 1);
          g.beginPath();
          g.arc(x, y, r, a0, a1, false);
          g.strokePath();
          g.lineStyle(P.widthPx, P.fill, 1);
          g.beginPath();
          g.arc(x, y, r, a0, a1, false);
          g.strokePath();
          g.lineStyle(1.5, P.rim, 1);
          g.beginPath();
          g.arc(x, y, r + P.widthPx * 0.25, a0 + 0.06, a1 - 0.06, false);
          g.strokePath();
          // a travelling glint across the plate under the light
          const d = Math.abs(((glint - mid + Math.PI * 3) % TAU) - Math.PI);
          if (d < P.sweep / 2) {
            g.fillStyle(0xffffff, 0.9);
            g.fillCircle(x + Math.cos(glint) * r, y + Math.sin(glint) * r, 1.6);
          }
        }
      }
    }
  }

  private drawPops(g: Phaser.GameObjects.Graphics, nowMs: number): void {
    const C = U.pop;
    for (let i = 0; i < C.pool; i++) {
      const t = (nowMs - (this.popStart[i] as number)) / C.ms;
      if (t < 0 || t >= 1) continue;
      const tier = this.popTierV[i] as number;
      const low = this.popLow[i] === 1;
      const count = popShardCount(tier, low);
      const seed = this.popSeed[i] as number;
      const x = this.popX[i] as number;
      const y = this.popY[i] as number;
      const color = this.popColor[i] as number;
      const scale = 0.8 + 0.5 * tier;
      // ease-out travel; Reduce motion keeps shards at mid distance and just fades them
      const travelT = this.reduceMotion ? 0.5 : 1 - (1 - t) * (1 - t);
      const alpha = 1 - t * t;
      const spin = this.reduceMotion ? 0 : t * 5;
      const base = hash01(seed, 99) * TAU;
      for (let k = 0; k < count; k++) {
        const ang = base + (k + hash01(seed, k) * 0.6) * (TAU / count);
        const d = lerp(C.travelPx, hash01(seed, k + 17)) * scale * travelT;
        const len = lerp(C.shardLenPx, hash01(seed, k + 41)) * scale * (1 - t * 0.4);
        const cx = x + Math.cos(ang) * d;
        const cy = y + Math.sin(ang) * d;
        const rot = ang + spin * (k % 2 ? 1 : -1);
        const c = Math.cos(rot);
        const s = Math.sin(rot);
        const hw = len * 0.4;
        g.fillStyle(color, alpha);
        g.lineStyle(1.5, C.outline, alpha);
        g.beginPath();
        g.moveTo(cx + c * len * 0.6, cy + s * len * 0.6);
        g.lineTo(cx - c * len * 0.4 - s * hw, cy - s * len * 0.4 + c * hw);
        g.lineTo(cx - c * len * 0.4 + s * hw, cy - s * len * 0.4 - c * hw);
        g.closePath();
        g.fillPath();
        g.strokePath();
      }
      if (!low) {
        const rEnd = lerp(C.ringEndPx, tier);
        const rr = this.reduceMotion ? rEnd : C.ringStartPx + (rEnd - C.ringStartPx) * travelT;
        g.lineStyle(2.5, 0xffffff, C.ringAlpha * (1 - t));
        g.strokeCircle(x, y, rr);
      }
    }
  }

  private drawChips(g: Phaser.GameObjects.Graphics, nowMs: number): void {
    const C = U.chip;
    for (let i = 0; i < C.pool; i++) {
      const t = (nowMs - (this.chipStart[i] as number)) / C.ms;
      if (t < 0 || t >= 1) continue;
      const seed = this.chipSeed[i] as number;
      const x = this.chipX[i] as number;
      const y = this.chipY[i] as number;
      const travelT = this.reduceMotion ? 0.5 : 1 - (1 - t) * (1 - t);
      const base = hash01(seed, 7) * TAU;
      for (let k = 0; k < C.sparks; k++) {
        const ang = base + k * (TAU / C.sparks) + hash01(seed, k) * 0.7;
        const d = lerp(C.travelPx, hash01(seed, k + 3)) * travelT;
        const len = lerp(C.lenPx, hash01(seed, k + 9)) * (1 - t);
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const px = x + c * d;
        const py = y + s * d;
        g.lineStyle(2.5, C.color, 1 - t);
        g.lineBetween(px, py, px - c * len, py - s * len);
        g.fillStyle(C.coreColor, 1 - t);
        g.fillCircle(px, py, 1.4);
      }
    }
  }

  private growWatch(n: number): void {
    let cap = this.watchId.length;
    while (cap < n) cap *= 2;
    const a = new Float64Array(cap).fill(-1);
    a.set(this.watchId);
    this.watchId = a;
    const b = new Int32Array(cap).fill(-1);
    b.set(this.watchType);
    this.watchType = b;
    const c = new Float64Array(cap);
    c.set(this.watchHp);
    this.watchHp = c;
  }

  /** Flashes / pulses in flight (tests / debug). */
  get active(): number {
    let c = 0;
    for (let i = 0; i < F.pool; i++) if (this.kind[i] !== K_NONE) c++;
    return c;
  }

  /** Pop bursts and armour-chip sparks in flight at `nowMs` (tests / debug). */
  activePops(nowMs: number): number {
    let c = 0;
    for (let i = 0; i < U.pop.pool; i++) {
      const t = (nowMs - (this.popStart[i] as number)) / U.pop.ms;
      if (t >= 0 && t < 1) c++;
    }
    return c;
  }

  activeChips(nowMs: number): number {
    let c = 0;
    for (let i = 0; i < U.chip.pool; i++) {
      const t = (nowMs - (this.chipStart[i] as number)) / U.chip.ms;
      if (t >= 0 && t < 1) c++;
    }
    return c;
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.g?.destroy();
    this.under?.destroy();
  }
}
