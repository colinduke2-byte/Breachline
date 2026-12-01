/**
 * P7-21: the victory / defeat flourishes layered on the match-end panel (visual only).
 *  - Victory: pooled confetti shards in the tower accent colours rain over the dimmed play area
 *    and four gold stars stamp in one by one beside the title.
 *  - Defeat: a red screen-edge pulse and two base emblems beside the title that crack open.
 * Everything is pooled / drawn once; Reduce motion shows the final still frame, Graphics Low
 * drops the confetti (stars and cracks still show, without the tweens' extra flair).
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { C } from '../hud/theme';
import { isReduceMotion } from '../settings/reduceMotion';
import { motionPrefs } from '../transitions';
import { MATCH_END_FX as F } from './matchEndFxConfig';

type Container = Phaser.GameObjects.Container;

function bake(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (g: Phaser.GameObjects.Graphics) => void,
): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  draw(g);
  g.generateTexture(key, w, h);
  g.destroy();
}

function starPoints(cx: number, cy: number, ro: number, ri: number): Phaser.Math.Vector2[] {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? ro : ri;
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(a) * r, cy + Math.sin(a) * r));
  }
  return pts;
}

function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

interface Piece {
  img: Phaser.GameObjects.Image;
  x: number;
  y: number;
  vy: number;
  spin: number;
  ph: number;
  alive: boolean;
}

export class MatchEndFx {
  private readonly pieces: Piece[] = [];
  private readonly tweens: Phaser.Tweens.Tween[] = [];
  private updater: ((t: number) => void) | null = null;
  private readonly rnd = lcg(2026);

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly won: boolean,
    private readonly instant: boolean,
  ) {}

  private get still(): boolean {
    return this.instant || isReduceMotion();
  }

  /** The layer under the panel: confetti (victory) or the edge pulse (defeat). */
  addBackdrop(parent: Container): void {
    if (typeof this.scene.make?.graphics !== 'function') return;
    if (this.won) this.addConfetti(parent);
    else this.addEdgePulse(parent);
  }

  /** Stars (victory) or cracking base emblems (defeat) beside the title, inside `body`. */
  addTitleDecor(body: Container, cx: number, cy: number): void {
    if (typeof this.scene.make?.graphics !== 'function') return;
    if (this.won) this.addStars(body, cx, cy);
    else this.addCrackedBases(body, cx, cy);
  }

  destroy(): void {
    for (const t of this.tweens) t.stop();
    this.tweens.length = 0;
    if (this.updater) this.scene.events.off(Phaser.Scenes.Events.UPDATE, this.updater);
    this.updater = null;
  }

  // ------------------------------------------------------------ victory

  private addConfetti(parent: Container): void {
    const s = this.scene;
    const n = motionPrefs().low || this.still ? F.confettiLowPool : F.confettiPool;
    if (n === 0) return;
    bake(s, 'p7-21-confetti', 24, 16, (g) => {
      g.fillStyle(0xffffff, 1);
      g.fillRoundedRect(2, 2, 20, 12, 3);
      g.lineStyle(2, C.ink, 1);
      g.strokeRoundedRect(2, 2, 20, 12, 3);
    });
    for (let i = 0; i < n; i++) {
      const img = s.add
        .image(0, -50, 'p7-21-confetti')
        .setTint(F.confettiColors[i % F.confettiColors.length] as number)
        .setScale(F.confettiSize.min + this.rnd() * (F.confettiSize.max - F.confettiSize.min));
      parent.add(img);
      const p: Piece = { img, x: 0, y: 0, vy: 0, spin: 0, ph: this.rnd() * 6.28, alive: true };
      this.respawn(p, true);
      this.pieces.push(p);
    }
    let start = -1;
    let last = -1;
    this.updater = (t: number): void => {
      if (start < 0) start = t;
      const dt = Math.min(last < 0 ? 16 : t - last, 100) / 1000;
      last = t;
      const draining = t - start > F.confettiRunMs;
      for (let i = 0; i < this.pieces.length; i++) {
        const p = this.pieces[i] as Piece;
        if (!p.alive) continue;
        p.y += p.vy * dt;
        p.ph += dt * F.confettiSway.speed;
        p.img.setPosition(p.x + Math.sin(p.ph) * F.confettiSway.amp, p.y);
        p.img.rotation += p.spin * dt;
        // flutter: squash the piece as it turns
        p.img.scaleY = Math.abs(Math.cos(p.ph * 1.7)) * 0.9 + 0.15;
        if (p.y > GAME_HEIGHT + 30) {
          if (draining) {
            p.alive = false;
            p.img.setVisible(false);
          } else this.respawn(p, false);
        }
      }
    };
    s.events.on(Phaser.Scenes.Events.UPDATE, this.updater);
  }

  private respawn(p: Piece, initial: boolean): void {
    p.x = this.rnd() * PLAY_AREA.w;
    p.y = initial ? -this.rnd() * GAME_HEIGHT : -30 - this.rnd() * 120;
    p.vy = F.confettiFall.min + this.rnd() * (F.confettiFall.max - F.confettiFall.min);
    p.spin = (this.rnd() - 0.5) * 9;
    p.img.setVisible(true);
  }

  private addStars(body: Container, cx: number, cy: number): void {
    const s = this.scene;
    const sz = F.stars.size;
    const tex = sz * 2;
    bake(s, 'p7-21-star', tex, tex, (g) => {
      const c = tex / 2;
      g.fillStyle(0xc9961c, 1);
      g.fillPoints(starPoints(c + 3, c + 4, sz * 0.92, sz * 0.4), true);
      g.fillStyle(0xffd54a, 1);
      g.fillPoints(starPoints(c, c, sz * 0.92, sz * 0.4), true);
      g.fillStyle(0xfff3b0, 1);
      g.fillPoints(starPoints(c - 4, c - 5, sz * 0.5, sz * 0.22), true);
      g.lineStyle(4, C.ink, 1);
      g.strokePoints(starPoints(c, c, sz * 0.92, sz * 0.4), true);
    });
    bake(s, 'p7-21-ring', 128, 128, (g) => {
      g.lineStyle(8, 0xffffff, 1);
      g.strokeCircle(64, 64, 54);
    });
    // outermost left, inner left, inner right, outermost right
    const xs = [-F.stars.dx[0], -F.stars.dx[1], F.stars.dx[1], F.stars.dx[0]];
    xs.forEach((dx, i) => {
      const star = s.add.image(cx + dx, cy, 'p7-21-star').setDisplaySize(sz * 1.6, sz * 1.6);
      const ring = s.add
        .image(cx + dx, cy, 'p7-21-ring')
        .setTint(0xffd54a)
        .setAlpha(0);
      body.add(ring);
      body.add(star);
      const end = (sz * 1.6) / star.width;
      if (this.still) {
        star.setScale(end);
        return;
      }
      star.setScale(end * F.stars.fromScale).setAlpha(0);
      const delay = F.stars.startMs + i * F.stars.stepMs;
      this.tweens.push(
        s.tweens.add({
          targets: star,
          scale: end,
          alpha: 1,
          angle: { from: (i % 2 ? 1 : -1) * 25, to: 0 },
          duration: F.stars.stampMs,
          delay,
          ease: 'Back.easeIn',
        }),
        s.tweens.add({
          targets: ring,
          scale: { from: 0.4, to: 1.5 },
          alpha: { from: 0.9, to: 0 },
          duration: 420,
          delay: delay + F.stars.stampMs - 40,
          ease: 'Sine.easeOut',
        }),
      );
    });
  }

  // ------------------------------------------------------------- defeat

  private addEdgePulse(parent: Container): void {
    const s = this.scene;
    const E = F.edge;
    const w = PLAY_AREA.w;
    bake(s, 'p7-21-edge', w, GAME_HEIGHT, (g) => {
      for (let i = 0; i < E.steps; i++) {
        const t = 1 - i / E.steps;
        g.lineStyle(E.thickness, E.color, t * t * 0.9);
        const o = i * E.thickness + E.thickness / 2;
        g.strokeRect(o, o, w - o * 2, GAME_HEIGHT - o * 2);
      }
    });
    const img = s.add.image(w / 2, GAME_HEIGHT / 2, 'p7-21-edge');
    parent.add(img);
    if (this.still) {
      img.setAlpha((E.minAlpha + E.maxAlpha) / 2);
      return;
    }
    img.setAlpha(E.minAlpha);
    this.tweens.push(
      s.tweens.add({
        targets: img,
        alpha: E.maxAlpha,
        duration: E.pulseMs,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      }),
    );
  }

  private addCrackedBases(body: Container, cx: number, cy: number): void {
    const s = this.scene;
    const B = F.base;
    for (const sign of [-1, 1]) {
      const g = s.add.graphics();
      const holder = s.add.container(cx + sign * B.dx, cy);
      holder.add(g);
      body.add(holder);
      const r = B.size / 2;
      // a jagged crack path, revealed progressively (fraction 0..1 of its length)
      const crack = [
        [0, -r * 0.95],
        [-r * 0.2, -r * 0.5],
        [r * 0.18, -r * 0.2],
        [-r * 0.12, r * 0.15],
        [r * 0.25, r * 0.5],
        [0, r * 0.95],
      ] as const;
      const branch = [
        [r * 0.18, -r * 0.2],
        [r * 0.6, -r * 0.1],
        [r * 0.9, -r * 0.4],
      ] as const;
      const draw = (k: number): void => {
        g.clear();
        // octagon pad
        const oct = (rr: number, fill: number, stroke?: number): void => {
          g.fillStyle(fill, 1);
          g.beginPath();
          for (let i = 0; i < 8; i++) {
            const a = Math.PI / 8 + (i * Math.PI) / 4;
            const x = Math.cos(a) * rr;
            const y = Math.sin(a) * rr;
            if (i === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.closePath();
          g.fillPath();
          if (stroke !== undefined) {
            g.lineStyle(4, stroke, 1);
            g.strokePath();
          }
        };
        oct(r, 0x5b6a86, C.ink);
        oct(r * 0.72, 0x3a4660, C.ink);
        // core: dims from cyan to red as the base breaks
        const core = k < 0.35 ? 0x4fd6ff : 0xff5d5d;
        g.fillStyle(C.ink, 1);
        g.fillCircle(0, 0, r * 0.38);
        g.fillStyle(core, 1);
        g.fillCircle(0, 0, r * 0.28);
        g.fillStyle(0xffffff, 0.9);
        g.fillCircle(-r * 0.08, -r * 0.08, r * 0.08);
        // cracks
        const stroke = (pts: readonly (readonly [number, number])[], from: number, to: number) => {
          const segs = pts.length - 1;
          const a = Math.max(0, Math.min(1, (k - from) / (to - from)));
          if (a <= 0) return;
          for (const [w, col] of [
            [9, C.ink],
            [4, 0xff8a8a],
          ] as const) {
            g.lineStyle(w, col, 1);
            g.beginPath();
            g.moveTo(pts[0]![0], pts[0]![1]);
            const reach = a * segs;
            for (let i = 1; i <= segs; i++) {
              const f = Math.min(1, reach - (i - 1));
              if (f <= 0) break;
              const p0 = pts[i - 1]!;
              const p1 = pts[i]!;
              g.lineTo(p0[0] + (p1[0] - p0[0]) * f, p0[1] + (p1[1] - p0[1]) * f);
            }
            g.strokePath();
          }
        };
        stroke(crack, 0.1, 0.8);
        stroke(branch, 0.55, 1);
      };
      if (this.still) {
        draw(1);
        continue;
      }
      draw(0);
      const sh = B.shakePx;
      this.tweens.push(
        s.tweens.addCounter({
          from: 0,
          to: 1,
          duration: B.crackMs,
          delay: B.startMs,
          ease: 'Sine.easeIn',
          onUpdate: (tw) => {
            const k = tw.getValue() ?? 0;
            draw(k);
            holder.x = cx + sign * B.dx + (k < 1 ? Math.sin(k * 90) * sh * k : 0);
          },
          onComplete: () => {
            draw(1);
            holder.x = cx + sign * B.dx;
          },
        }),
      );
    }
  }
}
