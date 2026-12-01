/**
 * P7-50 the FX spec renderer: turns sim events into the per-tower look of `TOWER_FX` (muzzle
 * flashes, impacts, trails) and plays the purchase juice and unit hit flashes. Read-only on the
 * sim (golden rule 3); every piece is pooled and capped.
 *
 * Sources:
 * - `projectileFired`            → muzzle flash (spec `muzzle`) along the shot
 * - `towerFx` chain (jump 0), beam → muzzle at the tower; impact (spec `impact`) at the far end
 * - `towerFx` burst / pull / cone → muzzle at the tower (× `burstMuzzleScale`)
 * - `towerFx` ramp               → impact at the target, throttled per tower
 * - `projectileImpact`           → impact (splash detonations are forced: their own budget)
 * - `towerCash` (G7-D3)          → the Ore row's muzzle + impact at the extractor on a payout
 * - radar pings (G7-D3)          → a render-side timer per Radar (paths A/B): its muzzle + impact
 * - `layerPopped`                → impact of the credited tower (budgeted)
 * - `unitShieldBreak`            → a white `shatter`
 * - `towerPlaced/Upgraded/Sold`  → PurchaseJuice
 * - trails and hit flashes read `world.projectiles` / `world.units` in `lateUpdate`
 *
 * Game wiring (fenced `P7-50` in scenes/Game.ts):
 *   const fx = new CombatFx(scene, low);
 *   fx.setWorld(world);               // per new world
 *   fx.update(nowMs);                 // early in the frame (spawns + moves particles)
 *   fx.lateUpdate(world, alpha, now); // after the unit / projectile draws (trails, hit flash)
 *   fx.setReducedEffects(low); fx.destroy();
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { FxParticles } from './FxParticles';
import { fxTexture, type FxTextureRef } from './fxSheet';
import { lighten } from './fxCurves';
import type { FxEntry, ImpactKind } from './fxSpec';
import { FX_TUNING, IMPACT_RECIPES } from './fxTuning';
import { ProjectileTrails } from './ProjectileTrails';
import { PurchaseJuice } from './PurchaseJuice';
import { fxForWorld, type TowerFxCache } from './resolveFx';
import { UnitHitFlash } from './UnitHitFlash';
import { screenFlashGate } from './screenFlash';

/** Minimum ms between two ramp-beam impacts of one tower. */
const RAMP_IMPACT_MS = 110;

export class CombatFx {
  readonly particles: FxParticles;
  readonly trails: ProjectileTrails;
  readonly juice: PurchaseJuice;
  readonly hits: UnitHitFlash;
  private cache: TowerFxCache | null = null;
  private world: World | null = null;
  private offs: (() => void)[] = [];
  private now = 0;
  private impactBudget = 0;
  private forcedBudget = 0;
  private muzzleBudget = 0;
  // G7-D3 radar pings: preallocated slots (tower id, next ping ms)
  private readonly radarId = new Int32Array(FX_TUNING.radarPing.maxTowers).fill(-1);
  private readonly radarNext = new Float64Array(FX_TUNING.radarPing.maxTowers);
  private radarCount = 0;
  /** G7-D1: the shared full-screen flash gate (tests / e2e read its counters). */
  readonly screenFlashes = screenFlashGate;
  /** Radar pings / ore payout FX played since setWorld (tests / debug). */
  radarPings = 0;
  orePayouts = 0;
  private readonly rampLast = new Map<number, number>();
  /** Impacts drawn since the world was set (tests / debug), per kind. */
  readonly impactCount: Record<ImpactKind, number> = {
    spark: 0,
    ring: 0,
    splash: 0,
    shatter: 0,
    frost: 0,
    burn: 0,
    shock: 0,
  };
  muzzleCount = 0;
  private readonly glowRef: FxTextureRef | null;

  constructor(
    private readonly scene: Phaser.Scene,
    private reduced: boolean,
  ) {
    this.particles = new FxParticles(scene, reduced);
    this.trails = new ProjectileTrails(scene, this.particles, reduced);
    this.juice = new PurchaseJuice(scene, this.particles, reduced);
    this.hits = new UnitHitFlash(scene, reduced);
    this.glowRef = fxTexture(scene, 'fx:glow');
    this.refillBudgets();
  }

  setReducedEffects(reduced: boolean): void {
    this.reduced = reduced;
    this.particles.setReducedEffects(reduced);
    this.trails.setReducedEffects(reduced);
    this.juice.setReducedEffects(reduced);
    this.hits.setReducedEffects(reduced);
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.cache = fxForWorld(world);
    this.rampLast.clear();
    this.particles.clear();
    this.trails.setWorld(world);
    this.juice.setWorld(world);
    this.hits.setWorld(world);
    for (const k of Object.keys(this.impactCount) as ImpactKind[]) this.impactCount[k] = 0;
    this.muzzleCount = 0;
    this.radarPings = this.orePayouts = 0;
    this.radarCount = 0;
    this.world = world;
    for (const t of world.towerList()) this.trackRadar(t.state.id, t.state.type);
    const ev = world.events;
    this.offs = [
      ev.on('projectileFired', (e) => {
        this.muzzle(e.towerId, e.x, e.y, e.dirX, e.dirY, 1);
        this.juice.aimed(e.towerId, e.dirX, e.dirY);
      }),
      ev.on('towerFx', (e) => {
        switch (e.fx) {
          case 'chain':
          case 'beam': {
            const dx = e.x1 - e.x0;
            const dy = e.y1 - e.y0;
            const len = Math.hypot(dx, dy) || 1;
            if (e.fx === 'beam' || e.value === 0)
              this.muzzle(e.towerId, e.x0, e.y0, dx / len, dy / len, 1);
            this.impact(e.towerId, e.x1, e.y1, Math.atan2(dy, dx), 1, false);
            break;
          }
          case 'ramp': {
            const last = this.rampLast.get(e.towerId) ?? -Infinity;
            if (this.now - last < RAMP_IMPACT_MS) break;
            this.rampLast.set(e.towerId, this.now);
            this.impact(
              e.towerId,
              e.x1,
              e.y1,
              Math.atan2(e.y1 - e.y0, e.x1 - e.x0),
              0.7 + 0.5 * e.value,
              false,
            );
            break;
          }
          case 'burst':
          case 'pull':
          case 'cone': {
            const dx = e.x1 - e.x0;
            const dy = e.y1 - e.y0;
            const len = Math.hypot(dx, dy);
            const s = FX_TUNING.burstMuzzleScale;
            if (e.fx === 'cone' && len > 0)
              this.muzzle(e.towerId, e.x0, e.y0, dx / len, dy / len, 1.3);
            else this.muzzle(e.towerId, e.x0, e.y0, 0, -1, s);
            break;
          }
        }
      }),
      ev.on('projectileImpact', (e) => {
        // a detonation (splash / on-impact / expiry): always shown, a size up
        this.impact(e.towerId, e.x, e.y, 0, e.expired ? 1 : 1.15, true);
      }),
      ev.on('layerPopped', (e) => {
        if (e.towerId >= 0) this.impact(e.towerId, e.x, e.y, 0, 1, false);
      }),
      ev.on('unitShieldBreak', (e) => {
        this.particles.burst(IMPACT_RECIPES.shatter[1]!, e.x, e.y, 0, 0xdff6ff, 1.2, true);
        this.particles.burst(IMPACT_RECIPES.ring[1]!, e.x, e.y, 0, 0x9ef0ff, 1.2, true);
      }),
      ev.on('towerPlaced', (e) => {
        this.juice.placed(e.towerId, e.towerType, e.x, e.y);
        this.trackRadar(e.towerId, e.towerType); // G7-D3
      }),
      ev.on('towerUpgraded', (e) => this.juice.upgraded(e.towerId, e.path, e.tier)),
      ev.on('towerSold', (e) => {
        this.juice.sold(e.towerId);
        this.untrackRadar(e.towerId); // G7-D3
      }),
      // G7-D3: economy payouts (ore extractor) use the payer's FX row
      ev.on('towerCash', (e) => {
        if (e.amount <= 0) return;
        const t = this.world?.getTower(e.towerId);
        if (!t || t.state.type !== FX_TUNING.economyFx.towerType) return;
        this.orePayouts++;
        this.muzzle(e.towerId, e.x, e.y, 0, -1, FX_TUNING.burstMuzzleScale);
        this.impact(e.towerId, e.x, e.y, 0, 1, false);
      }),
    ];
  }

  /** The resolved look of tower `id` (DEFAULT_FX before setWorld). */
  specFor(towerId: number): FxEntry | null {
    return this.cache ? this.cache.forTower(towerId) : null;
  }

  private refillBudgets(): void {
    const B = FX_TUNING.impactBudget;
    this.impactBudget = this.reduced ? B.low : B.high;
    const F = FX_TUNING.forcedImpactBudget;
    this.forcedBudget = this.reduced ? F.low : F.high;
    this.muzzleBudget = this.reduced
      ? Math.ceil(FX_TUNING.muzzle.budgetPerFrame / 4)
      : FX_TUNING.muzzle.budgetPerFrame;
  }

  /** Muzzle flash of `towerId`'s spec at the barrel, pointing along (dirX, dirY). */
  private muzzle(
    towerId: number,
    x: number,
    y: number,
    dirX: number,
    dirY: number,
    scale: number,
  ): void {
    const spec = this.cache?.forTower(towerId);
    if (!spec || spec.muzzle.scale <= 0) return;
    if (this.muzzleBudget <= 0) return;
    const m = spec.muzzle;
    const ref = fxTexture(this.scene, m.sprite);
    if (!ref) return;
    const M = FX_TUNING.muzzle;
    const size = M.basePx * m.scale * scale;
    const fwd = M.forwardPx * scale;
    // directional frames are drawn with their apex at the barrel (centre pushed forward)
    const push = ref.aspect > 1 ? size * 0.5 : 0;
    const cx = x + dirX * (fwd + push);
    const cy = y + dirY * (fwd + push);
    const ang = Math.atan2(dirY, dirX);
    const p = this.particles;
    if (
      !p.single(ref, cx, cy, ang, size, size / ref.aspect, m.color, 1, m.ms, 1.25, false, ref.soft)
    )
      return;
    this.muzzleBudget--;
    this.muzzleCount++;
    // solid (outlined) flashes get a soft light under them, so they glow on dark maps too
    if (!ref.soft && !this.reduced && this.glowRef)
      p.single(
        this.glowRef,
        cx,
        cy,
        0,
        size * 1.5,
        size * 1.5,
        lighten(m.color, 0.4),
        0.8,
        m.ms,
        1.1,
        true,
      );
  }

  /**
   * Impact of `towerId`'s spec at (x, y). `scale` multiplies the spec size; `force` skips the
   * per-frame impact budget (splash detonations). Graphics Low draws the core flash only.
   */
  private impact(
    towerId: number,
    x: number,
    y: number,
    angle: number,
    scale: number,
    force: boolean,
  ): void {
    const spec = this.cache?.forTower(towerId);
    if (!spec) return;
    if (!force) {
      if (this.impactBudget <= 0) return;
      this.impactBudget--;
    } else {
      if (this.forcedBudget <= 0) return; // G7-D2: forced impacts are capped per frame too
      this.forcedBudget--;
    }
    const imp = spec.impact;
    const recipes = IMPACT_RECIPES[imp.kind];
    const s = imp.size * scale;
    for (let i = 0; i < recipes.length; i++) {
      this.particles.burst(recipes[i]!, x, y, angle, imp.color, s, force);
    }
    this.impactCount[imp.kind]++;
  }

  /** Early in the frame, before the sim ticks: refills the spawn budgets. */
  update(nowMs: number): void {
    this.now = nowMs;
    this.refillBudgets();
    this.particles.begin(nowMs);
  }

  /**
   * After the unit and projectile draws: moves the particles (including the ones this frame's
   * ticks spawned, so a muzzle shows on the frame of its shot), the juice, the trails (which
   * follow the sprites) and the hit flashes.
   */
  lateUpdate(world: World, alpha: number, nowMs: number): void {
    this.now = nowMs;
    if (this.radarCount > 0) this.pingRadars(nowMs);
    this.particles.update(nowMs);
    this.juice.update(nowMs);
    this.trails.draw(world, alpha, nowMs);
    this.hits.draw(world, alpha, nowMs);
  }

  /** G7-D3: start tracking a Radar for scan pings (other types are ignored). */
  private trackRadar(id: number, type: string): void {
    const R = FX_TUNING.radarPing;
    if (type !== R.towerType || this.radarCount >= R.maxTowers) return;
    const k = this.radarCount++;
    this.radarId[k] = id;
    // offset per tower (golden-ratio spread), so several radars do not ping in sync
    this.radarNext[k] = this.now + R.ms * (((id * 0.618034) % 1) * 0.8 + 0.2);
  }

  private untrackRadar(id: number): void {
    for (let k = 0; k < this.radarCount; k++) {
      if (this.radarId[k] !== id) continue;
      const last = --this.radarCount;
      this.radarId[k] = this.radarId[last]!;
      this.radarNext[k] = this.radarNext[last]!;
      this.radarId[last] = -1;
      return;
    }
  }

  /** G7-D3: due Radars play their row's muzzle (a scan ring) and impact, sized by range. */
  private pingRadars(nowMs: number): void {
    const R = FX_TUNING.radarPing;
    const w = this.world;
    if (!w) return;
    for (let k = 0; k < this.radarCount; k++) {
      if (nowMs < this.radarNext[k]!) continue;
      this.radarNext[k] = nowMs + R.ms;
      const t = w.getTower(this.radarId[k]!);
      if (!t) continue;
      if ((t.state.tiers[2] ?? 0) > 0) continue; // path C: the jam burst is its pulse
      const s = Math.min(R.maxScale, Math.max(1, t.loadout.range / R.refRange));
      this.radarPings++;
      this.muzzle(t.state.id, t.state.x, t.state.y, 0, -1, FX_TUNING.burstMuzzleScale * s);
      this.impact(t.state.id, t.state.x, t.state.y, 0, s, false);
    }
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.offs = [];
    this.trails.destroy();
    this.juice.destroy();
    this.hits.destroy();
    this.particles.destroy();
  }
}
