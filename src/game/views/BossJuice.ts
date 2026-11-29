/**
 * Boss feel (P5-51), drawn over the HUD's boss bar and the play area with no changes to either:
 * - `BossBarFx`: trailing ghost bar, falling damage chunks and phase cracks (66% / 33%) on the bar
 *   the HUD draws (`JUICE.bossBar` mirrors its geometry; the HUD fill is never narrower than the
 *   true HP, so painting the lost slice over it is exact).
 * - `BossWarning`: entry warning when a boss spawns: siren banner, red screen-edge pulse and a
 *   reticle that converges on the spawn point.
 * Pure math in bossBar.ts / juiceMath.ts. Reduce motion removes flashing, pulsing and sliding.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { PLAY_AREA } from '../layout';
import { motionPrefs } from '../ui/transitions';
import {
  chunkAt,
  chunkFor,
  ghostStep,
  phasesCrossed,
  phasesShown,
  type GhostState,
} from './bossBar';
import { JUICE } from './juiceConfig';
import { edgePulseAlpha, reticleRadius, sirenPhase } from './juiceMath';

const BAR = JUICE.bossBar;
const BJ = JUICE.bar;
const W = JUICE.warning;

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

const px = (frac: number): number => BAR.x + BAR.inset + (BAR.w - BAR.inset * 2) * frac;

/** Ghost bar, damage chunks and phase cracks over the HUD boss bar. */
export class BossBarFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private ghost: GhostState = { ghost: 1, sinceHitMs: 0 };
  private prev = 1;
  private had = false;
  private dirty = false;
  private readonly chunkStart = new Float64Array(BJ.chunkPool).fill(-Infinity);
  private readonly chunkFrom = new Float64Array(BJ.chunkPool);
  private readonly chunkTo = new Float64Array(BJ.chunkPool);
  private chunkNext = 0;
  /** When each phase was crossed (ms), -Infinity = not yet. */
  private readonly phaseAt = new Float64Array(BJ.phases.length).fill(-Infinity);

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(BJ.depth).setScrollFactor(0);
  }

  reset(): void {
    this.had = false;
    this.chunkStart.fill(-Infinity);
    this.phaseAt.fill(-Infinity);
    this.g.clear();
    this.dirty = false;
  }

  /** Chunks in flight (tests / debug). */
  get chunks(): number {
    let n = 0;
    for (let i = 0; i < BJ.chunkPool; i++) if (this.chunkStart[i] !== -Infinity) n++;
    return n;
  }

  update(
    now: number,
    deltaMs: number,
    boss: { hp: number; maxHp: number } | null | undefined,
  ): void {
    if (!boss) {
      if (this.had || this.dirty) this.reset();
      return;
    }
    const reduce = motionPrefs().reduce;
    const frac = Math.min(1, Math.max(0, boss.hp / Math.max(1, boss.maxHp)));
    if (!this.had) {
      this.had = true;
      this.prev = frac;
      this.ghost = { ghost: frac, sinceHitMs: 0 };
      this.phaseAt.fill(-Infinity);
    }
    // phases crossed this frame
    for (const i of phasesCrossed(this.prev, frac, BJ.phases)) this.phaseAt[i] = now;
    // a damage chunk
    const ch = reduce ? null : chunkFor(this.prev, frac, BJ.chunkMinFrac);
    if (ch) {
      const i = this.chunkNext;
      this.chunkNext = (i + 1) % BJ.chunkPool;
      this.chunkStart[i] = now;
      this.chunkFrom[i] = ch.from;
      this.chunkTo[i] = ch.to;
    }
    this.ghost = ghostStep(
      this.ghost,
      frac,
      this.prev,
      deltaMs,
      BJ.ghostHoldMs,
      BJ.ghostPerSec,
      reduce,
    );
    this.prev = frac;
    this.draw(now, frac, reduce);
  }

  private draw(now: number, frac: number, reduce: boolean): void {
    const g = this.g;
    const y = BAR.y + BAR.inset;
    const h = BAR.h - BAR.inset * 2;
    g.clear();
    this.dirty = true;
    // trailing ghost: the slice lost recently, between the true HP and the ghost
    if (this.ghost.ghost > frac + 1e-4) {
      g.fillStyle(BJ.ghostColor, 0.9);
      g.fillRect(px(frac), y, px(this.ghost.ghost) - px(frac), h);
    }
    // falling chunks
    for (let i = 0; i < BJ.chunkPool; i++) {
      const t0 = this.chunkStart[i] as number;
      if (t0 === -Infinity) continue;
      const t = (now - t0) / BJ.chunkMs;
      if (t >= 1) {
        this.chunkStart[i] = -Infinity;
        continue;
      }
      const c = chunkAt(t, BJ.chunkFallPx);
      g.fillStyle(BJ.chunkColor, c.alpha);
      const x0 = px(this.chunkFrom[i] as number);
      g.fillRect(x0, y + c.dy, Math.max(3, px(this.chunkTo[i] as number) - x0), h);
    }
    // phase cracks
    const shown = phasesShown(frac, BJ.phases);
    for (let i = 0; i < shown; i++) {
      const p = BJ.phases[i] as number;
      const since = now - (this.phaseAt[i] as number);
      const grow = reduce || since === Infinity ? 1 : Math.min(1, since / BJ.phaseGrowMs);
      this.crack(px(p), grow);
      if (!reduce && since >= 0 && since < BJ.phaseFlashMs) {
        g.fillStyle(0xffffff, BJ.phaseFlashAlpha * (1 - since / BJ.phaseFlashMs));
        g.fillRect(BAR.x, BAR.y, BAR.w, BAR.h);
      }
    }
  }

  private crack(x: number, grow: number): void {
    const g = this.g;
    const y0 = BAR.y + BAR.inset;
    const h = BAR.h - BAR.inset * 2;
    const pts = [
      [0, 0],
      [5, 0.28],
      [-4, 0.5],
      [6, 0.74],
      [0, 1],
    ] as const;
    g.lineStyle(BJ.crackWidth, BJ.crackColor, 1);
    g.beginPath();
    g.moveTo(x, y0);
    for (const [dx, f] of pts) {
      if (f === 0) continue;
      const k = Math.min(1, grow);
      if (f > k) break;
      g.lineTo(x + dx, y0 + h * f);
    }
    g.strokePath();
  }
}

/** Entry warning: siren banner, screen-edge pulse, converging reticle. */
export class BossWarning {
  private readonly banner: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly edge: Phaser.GameObjects.Image;
  private readonly reticle: Phaser.GameObjects.Graphics;
  private start = -Infinity;
  private x = 0;
  private y = 0;
  private offs: (() => void)[] = [];
  private names = new Map<string, string>();

  constructor(private readonly scene: Phaser.Scene) {
    this.banner = scene.add.graphics().setDepth(W.depth).setScrollFactor(0).setVisible(false);
    this.label = scene.add
      .text(PLAY_AREA.w / 2, W.bannerY + W.bannerH / 2, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: `${W.fontPx}px`,
        fontStyle: 'bold',
        color: W.textColor,
        stroke: '#0b1020',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(W.depth + 1)
      .setScrollFactor(0)
      .setVisible(false);
    this.edge = scene.add
      .image(PLAY_AREA.w / 2, PLAY_AREA.h / 2, ensureVignette(scene))
      .setDisplaySize(PLAY_AREA.w, PLAY_AREA.h)
      .setDepth(W.depth - 1)
      .setScrollFactor(0)
      .setAlpha(0)
      .setVisible(false);
    this.reticle = scene.add
      .graphics()
      .setDepth(W.depth - 2)
      .setVisible(false);
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.names = new Map();
    for (const u of world.content.units) if (u.def.boss) this.names.set(u.def.id, u.def.name);
    this.start = -Infinity;
    this.hide();
    this.offs = [
      world.events.on('unitSpawned', (e) => {
        // a round group spawning a boss (parentId -1), not a child of one
        if (e.parentId === -1 && this.names.has(e.unitType)) this.trigger(e.unitType, e.x, e.y);
      }),
    ];
  }

  get active(): boolean {
    return this.start !== -Infinity;
  }

  private trigger(unitType: string, x: number, y: number): void {
    if (this.active) return; // one warning at a time
    this.start = this.scene.time.now;
    this.x = Math.min(PLAY_AREA.w - 40, Math.max(40, x));
    this.y = Math.min(PLAY_AREA.h - 40, Math.max(40, y));
    this.label.setText(`WARNING  ${(this.names.get(unitType) ?? 'BOSS').toUpperCase()} INBOUND`);
  }

  private hide(): void {
    this.banner.clear().setVisible(false);
    this.label.setVisible(false);
    this.edge.setVisible(false);
    this.reticle.clear().setVisible(false);
  }

  update(now: number): void {
    if (!this.active) return;
    const ms = now - this.start;
    if (ms >= W.ms) {
      this.start = -Infinity;
      this.hide();
      return;
    }
    const t = ms / W.ms;
    const reduce = motionPrefs().reduce;
    // banner
    const phase = reduce ? 0 : sirenPhase(ms);
    const bx = PLAY_AREA.w / 2 - W.bannerW / 2;
    const by = W.bannerY;
    const fade = t > 0.8 ? 1 - (t - 0.8) / 0.2 : 1;
    const g = this.banner;
    g.clear().setVisible(true).setAlpha(fade);
    g.fillStyle(phase === 0 ? W.fillA : W.fillB, 1);
    g.fillRoundedRect(bx, by, W.bannerW, W.bannerH, 14);
    g.fillStyle(W.stripe, 1);
    for (let sx = bx + 10; sx < bx + W.bannerW - 30; sx += 44) {
      g.fillRect(sx, by + 4, 22, 6);
      g.fillRect(sx + 22, by + W.bannerH - 10, 22, 6);
    }
    g.lineStyle(4, 0x0b1020, 1);
    g.strokeRoundedRect(bx, by, W.bannerW, W.bannerH, 14);
    this.label.setVisible(true).setAlpha(fade);
    // screen-edge pulse (a steady soft edge under Reduce motion)
    const ea = reduce ? W.edgeAlpha * 0.5 * fade : edgePulseAlpha(t);
    this.edge.setVisible(ea > 0.005).setAlpha(ea);
    // reticle converging on the spawn point
    const rt = Math.min(1, ms / W.reticleMs);
    const r = this.reticle;
    r.clear();
    if (rt < 1 || reduce) {
      r.setVisible(true);
      const rad = reduce ? W.reticleEnd : reticleRadius(rt);
      const a = reduce ? Math.max(0, 1 - t * 1.4) : 1 - rt * 0.3;
      r.lineStyle(4, W.reticleColor, a);
      r.strokeCircle(this.x, this.y, rad);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2;
        r.lineBetween(
          this.x + Math.cos(ang) * (rad - 14),
          this.y + Math.sin(ang) * (rad - 14),
          this.x + Math.cos(ang) * (rad + 14),
          this.y + Math.sin(ang) * (rad + 14),
        );
      }
    } else r.setVisible(false);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.banner.destroy();
    this.label.destroy();
    this.edge.destroy();
    this.reticle.destroy();
  }
}
