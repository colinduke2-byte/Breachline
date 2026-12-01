/**
 * Boss feel. P5-51 built a ghost bar over the HUD's single boss bar and an entry warning; P7-52
 * ("bosses as events") replaces both with `src/game/views/boss/**`:
 * - `BossWarning` is now the boss-event director: it owns a `BossTracker` (live bosses, read
 *   once per frame), the `BossEntrance` (siren banner, darken, camera nudge, name cards), the
 *   stacked `BossBars` (up to 4 rows, furthest along first) and the `BossDamageFx` (spark
 *   bursts at the dmg-frame stages, smoke trails at 25 %). The death lives in BossExplosions.
 * - `BossBarFx` is kept as an inert shim so `Juice.ts` (P7-50's file) needs no change this
 *   wave; docs/requests.md asks to drop it there.
 * The class names stay because Juice.ts constructs them; `ensureVignette` is shared.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { motionPrefs } from '../ui/transitions';
import { BossBars } from './boss/BossBars';
import { BossDamageFx } from './boss/BossDamageFx';
import { BossEntrance } from './boss/BossEntrance';
import { BossTracker } from './boss/BossTracker';

/** A red vignette texture (transparent centre, red edges), made once per game. */
export function ensureVignette(scene: Phaser.Scene): string {
  const key = 'p5-vignette';
  if (scene.textures.exists(key)) return key;
  const w = 256;
  const h = 144;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return key;
  const ctx = tex.getContext();
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, w * 0.62);
  g.addColorStop(0, 'rgba(255,40,40,0)');
  g.addColorStop(1, 'rgba(255,40,40,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  tex.refresh();
  return key;
}

/**
 * P5-51 ghost bar over the HUD's single boss bar. Superseded by the P7-52 stacked bars (which
 * draw their own ghosts): an inert shim with the old API until Juice.ts stops creating it.
 */
export class BossBarFx {
  // eslint-disable-next-line @typescript-eslint/no-useless-constructor -- Juice.ts passes the scene
  constructor(_scene: Phaser.Scene) {}
  reset(): void {}
  update(_now: number, _deltaMs: number, _boss: unknown): void {}
  /** Chunks in flight: always 0 now (kept for old callers). */
  get chunks(): number {
    return 0;
  }
}

/** What e2e reads through `window.__breachlineBossFx` (P7-52). */
export interface BossFxProbe {
  bars(): number;
  entrances(): number;
  entranceActive(): boolean;
  cards(): number;
  sparkBursts(): number;
  smoke(): number;
}

/**
 * P7-52 boss-event director (the name is P5-51's, kept for Juice.ts): tracker + entrance +
 * stacked bars + damage fx. `setWorld` on every (re)start, `update(now)` every frame.
 */
export class BossWarning {
  private readonly tracker = new BossTracker();
  private readonly entrance: BossEntrance;
  private readonly bars: BossBars;
  private readonly damage: BossDamageFx;
  private world: World | null = null;
  private last = -1;
  private hadBosses = false;
  /** Read-outs for tests and e2e (also `window.__breachlineBossFx`). */
  readonly probe: BossFxProbe;
  private readonly onStage = (slot: number): void => this.bars.flash(slot, this.scene.time.now);

  constructor(private readonly scene: Phaser.Scene) {
    this.entrance = new BossEntrance(scene);
    this.bars = new BossBars(scene);
    this.damage = new BossDamageFx(scene);
    this.probe = {
      bars: () => this.bars.rows,
      entrances: () => this.entrance.entrances,
      entranceActive: () => this.entrance.active,
      cards: () => this.entrance.cardsShown,
      sparkBursts: () => this.damage.burstCount,
      smoke: () => this.damage.smokeAlive(this.scene.time.now),
    };
    if (typeof window !== 'undefined')
      (window as unknown as { __breachlineBossFx?: BossFxProbe }).__breachlineBossFx = this.probe;
  }

  setWorld(world: World): void {
    this.world = world;
    this.tracker.setWorld(world);
    this.entrance.setWorld(world);
    this.entrance.setBelow(this.tracker.below);
    this.bars.reset();
    this.damage.reset();
    this.last = -1;
    this.hadBosses = false;
  }

  /** The entrance banner is running. */
  get active(): boolean {
    return this.entrance.active;
  }

  update(now: number): void {
    const w = this.world;
    if (!w) return;
    const prefs = motionPrefs();
    const dt = this.last < 0 ? 16 : Math.min(250, Math.max(0, now - this.last));
    this.last = now;
    this.tracker.update(w, dt, prefs.reduce);
    const has = this.tracker.total > 0;
    if (this.hadBosses && !has) this.entrance.noBosses();
    this.hadBosses = has;
    this.entrance.update(now, prefs.reduce, prefs.low);
    this.bars.update(this.tracker, now, prefs.reduce);
    this.damage.update(w, this.tracker, now, prefs.low, this.onStage);
  }

  destroy(): void {
    this.entrance.destroy();
    this.bars.destroy();
    this.damage.destroy();
  }
}
