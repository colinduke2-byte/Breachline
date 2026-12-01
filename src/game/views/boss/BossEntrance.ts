/**
 * P7-52 boss entrance. When a round group spawns a boss (`unitSpawned`, parentId -1), once per
 * boss TYPE per round:
 * - a red siren banner slides in mid-screen ("▲ TITAN INBOUND", hazard stripes, flashing fill)
 *   with red screen-edge pulses and a reticle converging on the spawn point;
 * - a 0.4 s darken of the play area (under the HUD);
 * - a camera nudge toward the spawn (out and back, 1 s);
 * - a name card under the banner: boss icon, name, total HP (this layer and every boss layer
 *   inside it), "×N" when several of that type arrive.
 * Multi-boss rounds stack the cards (up to `card.max`, then a "+N" chip for the other types) and
 * never repeat the siren: the banner plays once per round, and a second boss type arriving while
 * it runs turns it into "N BOSSES INBOUND". G7-D5: cards are one line (icon, name, HP) on a
 * translucent fill; a boss arriving within `splashWindowMs` of the round start waits
 * `afterSplashDelayMs` so it does not land on the HUD round splash.
 * Outside a round (Sandbox build phase) the memory clears once every boss is gone.
 *
 * Graphics Low: no darken. Reduce motion: no slide, siren flashing, edge pulses or nudge (the
 * banner and cards fade). The camera nudge moves the scroll through `CameraOffset`, which yields to
 * the Effects shake instead of fighting it.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { PLAY_AREA } from '../../layout';
import { ensureVignette } from '../BossJuice';
import { BOSS_FX } from './bossFxConfig';
import { CameraOffset } from './cameraOffset';
import {
  bannerText,
  cardFrame,
  cardY,
  entranceFrame,
  formatHp,
  newEntranceFrame,
  nudgeDir,
  reticleRadiusAt,
} from './bossFxMath';

const E = BOSS_FX.entrance;
const C = E.card;

interface Card {
  type: number;
  count: number;
  added: number;
  icon: Phaser.GameObjects.Image;
  name: Phaser.GameObjects.Text;
  hp: Phaser.GameObjects.Text;
}

export class BossEntrance {
  private readonly banner: Phaser.GameObjects.Graphics;
  private readonly label: Phaser.GameObjects.Text;
  private readonly edge: Phaser.GameObjects.Image;
  private readonly darken: Phaser.GameObjects.Rectangle;
  private readonly reticle: Phaser.GameObjects.Graphics;
  private readonly cardG: Phaser.GameObjects.Graphics;
  private readonly cards: Card[] = [];
  private cardCount = 0;
  private lastAdd = -Infinity;
  private start = -Infinity;
  private bannerTypes = 0;
  /** G7-D5: boss types that got no card (more than `card.max`), shown as a "+N" chip. */
  private overflow = 0;
  private readonly more: Phaser.GameObjects.Text;
  /** G7-D5: scene time of the last round start, and the entrance hold (after the splash). */
  private roundAt = -Infinity;
  private holdUntil = -Infinity;
  private sx = 0;
  private sy = 0;
  private readonly dir = { x: 0, y: 0 };
  private readonly f = newEntranceFrame();
  private readonly cf = { alpha: 0, dy: 0, done: true };
  private readonly cam = new CameraOffset();
  private seen: Uint8Array = new Uint8Array(0);
  private sirenRound = -1;
  private world: World | null = null;
  private offs: (() => void)[] = [];
  private names: string[] = [];
  private keys: string[] = [];
  private isBoss: Uint8Array = new Uint8Array(0);
  private below: Float64Array = new Float64Array(0);
  private defHp: Float64Array = new Float64Array(0);
  private typeIndex = new Map<string, number>();
  /** Entrances (banner + siren) started since setWorld (tests / e2e). */
  entrances = 0;

  constructor(private readonly scene: Phaser.Scene) {
    const cx = PLAY_AREA.w / 2;
    this.darken = scene.add
      .rectangle(cx, PLAY_AREA.h / 2, PLAY_AREA.w, PLAY_AREA.h, 0x000000, 1)
      .setDepth(E.darkenDepth)
      .setScrollFactor(0)
      .setAlpha(0)
      .setVisible(false);
    this.edge = scene.add
      .image(cx, PLAY_AREA.h / 2, ensureVignette(scene))
      .setDisplaySize(PLAY_AREA.w, PLAY_AREA.h)
      .setDepth(E.depth - 1)
      .setScrollFactor(0)
      .setAlpha(0)
      .setVisible(false);
    this.reticle = scene.add
      .graphics()
      .setDepth(E.depth - 2)
      .setVisible(false);
    this.banner = scene.add.graphics().setDepth(E.depth).setScrollFactor(0).setVisible(false);
    this.label = scene.add
      .text(cx, E.bannerY + E.bannerH / 2, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: `${E.fontPx}px`,
        fontStyle: 'bold',
        color: E.textColor,
        stroke: '#0b1020',
        strokeThickness: 7,
      })
      .setOrigin(0.5)
      .setDepth(E.depth + 1)
      .setScrollFactor(0)
      .setVisible(false);
    this.cardG = scene.add.graphics().setDepth(E.depth).setScrollFactor(0).setVisible(false);
    const txt = (px: number, color: string): Phaser.GameObjects.Text =>
      scene.add
        .text(0, 0, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: `${px}px`,
          fontStyle: 'bold',
          color,
          stroke: '#0b1020',
          strokeThickness: 4,
        })
        .setOrigin(0, 0.5)
        .setDepth(E.depth + 1)
        .setScrollFactor(0)
        .setVisible(false);
    this.more = txt(C.namePx, C.nameColor).setOrigin(0.5, 0.5);
    for (let k = 0; k < C.max; k++) {
      this.cards.push({
        type: -1,
        count: 0,
        added: -Infinity,
        icon: scene.add
          .image(0, 0, '__MISSING')
          .setDepth(E.depth + 1)
          .setScrollFactor(0)
          .setVisible(false),
        name: txt(C.namePx, C.nameColor),
        hp: txt(C.hpPx, C.hpColor).setOrigin(1, 0.5), // G7-D5: right end of the one-line card
      });
    }
  }

  setWorld(world: World): void {
    for (const off of this.offs) off();
    this.world = world;
    const units = world.content.units;
    this.names = units.map((u) => u.def.name);
    this.keys = units.map((u) => u.def.visualKey);
    this.isBoss = Uint8Array.from(units, (u) => (u.def.boss ? 1 : 0));
    this.defHp = Float64Array.from(units, (u) => u.def.hp);
    this.typeIndex = new Map(units.map((u, i) => [u.def.id, i]));
    this.seen = new Uint8Array(units.length);
    this.sirenRound = -1;
    this.entrances = 0;
    this.roundAt = this.holdUntil = -Infinity;
    this.hideAll();
    this.offs = [
      world.events.on('unitSpawned', (e) => {
        if (e.parentId !== -1) return; // a child of a popped layer is not an entrance
        const t = this.typeIndex.get(e.unitType);
        if (t === undefined || this.isBoss[t] !== 1) return;
        this.onBoss(t, e.unitId, e.x, e.y);
      }),
      world.events.on('roundStarted', () => {
        this.seen.fill(0);
        this.sirenRound = -1;
        this.roundAt = this.scene.time.now; // G7-D5
      }),
    ];
  }

  /** Boss HP below each type (from the tracker, so both agree). */
  setBelow(below: Float64Array): void {
    this.below = below;
  }

  /** The banner / siren is running. */
  get active(): boolean {
    return this.start !== -Infinity;
  }

  /** Name cards on screen (tests / e2e). */
  get cardsShown(): number {
    return this.cardCount;
  }

  /** Tracker says no boss is alive: outside a round, forget who was seen (Sandbox). */
  noBosses(): void {
    if (this.world && this.world.state.phase !== 'round') {
      this.seen.fill(0);
      this.sirenRound = -1;
    }
  }

  private onBoss(type: number, unitId: number, x: number, y: number): void {
    const clock = this.scene.time.now;
    // G7-D5: right after the round start the HUD splash is up; hold the entrance until it clears
    if (
      this.sirenRound !== (this.world?.state.round ?? 0) &&
      clock - this.roundAt < E.splashWindowMs
    )
      this.holdUntil = Math.max(this.holdUntil, this.roundAt + E.afterSplashDelayMs);
    const now = Math.max(clock, this.holdUntil);
    const round = this.world?.state.round ?? 0;
    if (this.seen[type] === 1) {
      // same type again this round: count it on its card
      for (let k = 0; k < this.cardCount; k++) {
        const c = this.cards[k] as Card;
        if (c.type === type) {
          c.count++;
          c.name.setText(`${this.names[type] ?? 'Boss'}  ×${c.count}`);
          this.lastAdd = now;
        }
      }
      return;
    }
    this.seen[type] = 1;
    this.addCard(type, unitId, now);
    if (this.sirenRound !== round) {
      this.sirenRound = round;
      this.start = now;
      this.entrances++;
      this.bannerTypes = 1;
      this.sx = Math.min(PLAY_AREA.w - 40, Math.max(40, x));
      this.sy = Math.min(PLAY_AREA.h - 40, Math.max(40, y));
      nudgeDir(this.sx, this.sy, PLAY_AREA.w / 2, PLAY_AREA.h / 2, this.dir);
      this.label.setText(bannerText(this.names[type] ?? 'Boss', 1));
    } else if (this.active) {
      this.bannerTypes++;
      this.label.setText(bannerText('', this.bannerTypes));
    }
  }

  private addCard(type: number, unitId: number, now: number): void {
    if (this.cardCount > 0 && now - this.lastAdd >= C.holdMs + C.fadeMs) {
      this.cardCount = 0;
      this.overflow = 0;
    }
    if (this.cardCount >= C.max) {
      this.overflow++; // G7-D5: "+N" chip instead of dropping the type silently
      this.more.setText(`+${this.overflow}`);
      this.lastAdd = now;
      return;
    }
    const c = this.cards[this.cardCount++] as Card;
    c.type = type;
    c.count = 1;
    c.added = now;
    this.lastAdd = now;
    const key = this.keys[type] ?? '';
    c.icon.setTexture(this.scene.textures.exists(key) ? key : '__MISSING');
    c.name.setText(this.names[type] ?? 'Boss');
    let hp = this.defHp[type] as number;
    const w = this.world;
    if (w) {
      const i = w.units.indexOf(unitId);
      if (i >= 0) {
        const maxHp = w.units.maxHp[i] as number;
        hp = maxHp + (this.below[type] ?? 0) * (maxHp / Math.max(1, this.defHp[type] as number));
      }
    }
    c.hp.setText(`HP ${formatHp(hp)}`);
  }

  private hideAll(): void {
    this.start = -Infinity;
    this.banner.clear().setVisible(false);
    this.label.setVisible(false);
    this.edge.setVisible(false);
    this.darken.setVisible(false);
    this.reticle.clear().setVisible(false);
    this.cardG.clear().setVisible(false);
    for (const c of this.cards) {
      c.icon.setVisible(false);
      c.name.setVisible(false);
      c.hp.setVisible(false);
      c.type = -1;
    }
    this.cardCount = 0;
    this.overflow = 0;
    this.more.setVisible(false);
    this.releaseCamera();
  }

  /** "+N" boss types beyond the cards (tests / e2e). */
  get moreTypes(): number {
    return this.overflow;
  }

  /** G7-D5: the entrance is waiting for the HUD round splash to clear (tests / e2e). */
  waiting(now: number): boolean {
    return now < this.holdUntil;
  }

  update(now: number, reduce: boolean, low: boolean): void {
    if (now < this.holdUntil) return; // G7-D5: nothing shows until the splash has cleared
    if (this.active) this.updateBanner(now, reduce, low);
    if (this.cardCount > 0) this.updateCards(now, reduce);
  }

  private updateBanner(now: number, reduce: boolean, low: boolean): void {
    const ms = now - this.start;
    const f = entranceFrame(ms, reduce, low, this.f);
    if (f.done) {
      this.start = -Infinity;
      this.banner.clear().setVisible(false);
      this.label.setVisible(false);
      this.edge.setVisible(false);
      this.darken.setVisible(false);
      this.reticle.clear().setVisible(false);
      this.releaseCamera();
      return;
    }
    // banner
    const bx = PLAY_AREA.w / 2 - E.bannerW / 2;
    const by = E.bannerY;
    const g = this.banner;
    g.clear().setVisible(true).setAlpha(f.bannerAlpha).setX(f.bannerDx);
    g.fillStyle(0x000000, 0.35);
    g.fillRoundedRect(bx + 6, by + 8, E.bannerW, E.bannerH, 16);
    g.fillStyle(f.siren === 0 ? E.fillA : E.fillB, 1);
    g.fillRoundedRect(bx, by, E.bannerW, E.bannerH, 16);
    g.fillStyle(E.stripe, 1);
    for (let sx = bx + 14; sx < bx + E.bannerW - 36; sx += 44) {
      g.fillRect(sx, by + 5, 22, 7);
      g.fillRect(sx + 22, by + E.bannerH - 12, 22, 7);
    }
    g.fillStyle(0xffffff, 0.18);
    g.fillRect(bx + 10, by + 14, E.bannerW - 20, 4);
    g.lineStyle(5, E.ink, 1);
    g.strokeRoundedRect(bx, by, E.bannerW, E.bannerH, 16);
    // warning triangles either side of the text
    const half = Math.min(E.bannerW / 2 - 50, this.label.width / 2 + 40);
    for (const side of [-1, 1]) {
      const tx = PLAY_AREA.w / 2 + side * half;
      const ty = by + E.bannerH / 2;
      g.fillStyle(E.stripe, 1);
      g.fillTriangle(tx, ty - 20, tx - 22, ty + 17, tx + 22, ty + 17);
      g.lineStyle(4, E.ink, 1);
      g.strokeTriangle(tx, ty - 20, tx - 22, ty + 17, tx + 22, ty + 17);
      g.fillStyle(E.ink, 1);
      g.fillRect(tx - 2.5, ty - 8, 5, 13);
      g.fillCircle(tx, ty + 10, 3);
    }
    this.label
      .setVisible(true)
      .setAlpha(f.bannerAlpha)
      .setX(PLAY_AREA.w / 2 + f.bannerDx);
    // edge pulse, darken
    this.edge.setVisible(f.edgeAlpha > 0.005).setAlpha(f.edgeAlpha);
    this.darken.setVisible(f.darkenAlpha > 0.005).setAlpha(f.darkenAlpha);
    // reticle on the spawn point
    const rt = Math.min(1, ms / E.reticleMs);
    const r = this.reticle;
    r.clear();
    if (rt < 1) {
      const rad = reduce ? E.reticleEnd : reticleRadiusAt(rt);
      r.setVisible(true);
      r.lineStyle(4, E.reticleColor, reduce ? 1 - rt : 1 - rt * 0.3);
      r.strokeCircle(this.sx, this.sy, rad);
      for (let k = 0; k < 4; k++) {
        const ang = (k * Math.PI) / 2;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        r.lineBetween(
          this.sx + c * (rad - 14),
          this.sy + s * (rad - 14),
          this.sx + c * (rad + 14),
          this.sy + s * (rad + 14),
        );
      }
    } else r.setVisible(false);
    // camera nudge
    this.nudge(f.nudge);
  }

  private nudge(k: number): void {
    this.cam.apply(this.scene.cameras.main, this.dir.x * k * E.nudgePx, this.dir.y * k * E.nudgePx);
  }

  private releaseCamera(): void {
    if (this.cam.engaged) this.cam.release(this.scene.cameras.main);
  }

  private updateCards(now: number, reduce: boolean): void {
    const g = this.cardG;
    g.clear().setVisible(true);
    let any = false;
    const sinceLast = now - this.lastAdd;
    const x = PLAY_AREA.w / 2 - C.w / 2;
    for (let k = 0; k < this.cardCount; k++) {
      const c = this.cards[k] as Card;
      const f = cardFrame(now - c.added, sinceLast, reduce, this.cf);
      if (f.done || f.alpha <= 0) {
        c.icon.setVisible(false);
        c.name.setVisible(false);
        c.hp.setVisible(false);
        if (f.done) continue;
        any = true;
        continue;
      }
      any = true;
      const y = cardY(k) + f.dy;
      const a = f.alpha;
      g.fillStyle(0x000000, 0.35 * a);
      g.fillRoundedRect(x + 4, y + 6, C.w, C.h, 12);
      g.fillStyle(C.fill, C.fillAlpha * a); // G7-D5: translucent
      g.fillRoundedRect(x, y, C.w, C.h, 12);
      g.fillStyle(C.edge, a);
      g.fillRect(x + 6, y + 6, 6, C.h - 12);
      g.lineStyle(4, E.ink, a);
      g.strokeRoundedRect(x, y, C.w, C.h, 12);
      // G7-D5: one line: icon, name, HP at the right end
      const ix = x + 20 + C.iconPx / 2;
      g.fillStyle(0x2a2238, a);
      g.fillCircle(ix, y + C.h / 2, C.iconPx / 2 + 2);
      g.lineStyle(3, E.ink, a);
      g.strokeCircle(ix, y + C.h / 2, C.iconPx / 2 + 2);
      c.icon
        .setPosition(ix, y + C.h / 2)
        .setDisplaySize(C.iconPx, C.iconPx)
        .setAlpha(a)
        .setVisible(true);
      c.name
        .setPosition(ix + C.iconPx / 2 + 10, y + C.h / 2)
        .setAlpha(a)
        .setVisible(true);
      c.hp
        .setPosition(x + C.w - 14, y + C.h / 2)
        .setAlpha(a)
        .setVisible(true);
      if (this.overflow > 0 && k === this.cardCount - 1) this.drawMore(g, x + C.w + 8, y, a);
      else if (k === this.cardCount - 1) this.more.setVisible(false);
    }
    if (!any) {
      g.clear().setVisible(false);
      for (const c of this.cards) c.type = -1;
      this.cardCount = 0;
      this.overflow = 0;
      this.more.setVisible(false);
    }
  }

  /** G7-D5: the "+N" chip right of the last card (more boss types than cards). */
  private drawMore(g: Phaser.GameObjects.Graphics, x: number, y: number, a: number): void {
    const w = C.h + 12;
    g.fillStyle(C.fill, C.fillAlpha * a);
    g.fillRoundedRect(x, y, w, C.h, 12);
    g.lineStyle(4, E.ink, a);
    g.strokeRoundedRect(x, y, w, C.h, 12);
    this.more
      .setPosition(x + w / 2, y + C.h / 2)
      .setAlpha(a)
      .setVisible(true);
  }

  destroy(): void {
    for (const off of this.offs) off();
    this.releaseCamera();
    this.banner.destroy();
    this.label.destroy();
    this.edge.destroy();
    this.darken.destroy();
    this.reticle.destroy();
    this.cardG.destroy();
    this.more.destroy();
    for (const c of this.cards) {
      c.icon.destroy();
      c.name.destroy();
      c.hp.destroy();
    }
  }
}
