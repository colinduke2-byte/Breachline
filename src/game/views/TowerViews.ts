/**
 * Draws towers: a static base (`def.visualKey`) and a turret head keyed by tier
 * (`towerHeadKey`: `tower-pulse-head`, then the T3/T4 `visualKey`s), rotated toward the sim's aim
 * vector (`state.aimX/aimY`, tweened at `FEEL.headTurnRate`). Also the selection ring and range
 * circle of the selected tower.
 *
 * Towers change rarely: sprites are created on place, destroyed on sell (event-driven `dirty`
 * flag), and otherwise only rotated each frame.
 */
import type Phaser from 'phaser';
import type { World } from '@sim/world';
import { DEPTHS, FEEL } from '../config';
import { towerHeadKey } from '../input/placement';
import { heroHeadKey } from './supportFxMath';

interface TowerSprite {
  id: number;
  base: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  tierA: number;
  tierB: number;
  /** P3-32: hero level the head art was chosen for (0 = not a hero). */
  level: number;
  angle: number;
  seen: number;
}

const TWO_PI = Math.PI * 2;
const RANGE_FILL = 0xffffff;
const SELECT_RING = 0xffd84a;

export class TowerViews {
  private readonly views = new Map<number, TowerSprite>();
  private readonly rangeGfx: Phaser.GameObjects.Graphics;
  private frame = 0;
  private dirty = true;
  private rangeKey = '';

  constructor(private readonly scene: Phaser.Scene) {
    this.rangeGfx = scene.add.graphics().setDepth(DEPTHS.rangeUnder);
  }

  /** Call when towers were placed, sold or upgraded (from sim events). */
  markDirty(): void {
    this.dirty = true;
  }

  /** Drop every sprite (new world). */
  reset(): void {
    for (const v of this.views.values()) {
      v.base.destroy();
      v.head.destroy();
    }
    this.views.clear();
    this.rangeGfx.clear();
    this.rangeKey = '';
    this.dirty = true;
  }

  draw(world: World, frameMs: number, selectedId: number | null): void {
    const list = world.towerList();
    this.frame++;
    const sync = this.dirty || list.length !== this.views.size;
    const maxTurn = (FEEL.headTurnRate * frameMs) / 1000;
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!;
      const st = t.state;
      let v = this.views.get(st.id);
      if (!v) v = this.create(world, st.id, st.type, st.x, st.y, st.hero?.level ?? 0);
      v.seen = this.frame;
      if (st.hero) {
        // P3-32: hero head swaps at L4 / L7 / L10.
        if (v.level !== st.hero.level) {
          v.level = st.hero.level;
          const hd = world.content.heroes.get(st.type);
          if (hd) {
            v.head.setTexture(this.tex(heroHeadKey(hd.visualKey, v.level), `${hd.visualKey}-head`));
            v.head.setDisplaySize(FEEL.towerDisplay, FEEL.towerDisplay);
          }
        }
      } else if (v.tierA !== st.tiers[0] || v.tierB !== st.tiers[1]) {
        v.tierA = st.tiers[0] as number;
        v.tierB = st.tiers[1] as number;
        const def = world.content.towers.get(st.type)?.def;
        if (def) {
          const key = towerHeadKey(def.visualKey, def.paths, [v.tierA, v.tierB]);
          v.head.setTexture(this.tex(key, `${def.visualKey}-head`));
          v.head.setDisplaySize(FEEL.towerDisplay, FEEL.towerDisplay);
        }
      }
      // Tween toward the sim facing. (0, -1) before the first shot = pointing up.
      const target = Math.atan2(st.aimY, st.aimX);
      let d = target - v.angle;
      d -= Math.round(d / TWO_PI) * TWO_PI;
      v.angle += d > maxTurn ? maxTurn : d < -maxTurn ? -maxTurn : d;
      v.head.setRotation(v.angle);
    }
    if (sync) {
      for (const [id, v] of this.views) {
        if (v.seen !== this.frame) {
          v.base.destroy();
          v.head.destroy();
          this.views.delete(id);
        }
      }
      this.dirty = false;
    }
    this.drawRange(world, selectedId);
  }

  private drawRange(world: World, selectedId: number | null): void {
    const t = selectedId === null ? undefined : world.getTower(selectedId);
    const key = t ? `${t.state.id}:${t.loadout.range}` : '';
    if (key === this.rangeKey) return;
    this.rangeKey = key;
    const g = this.rangeGfx;
    g.clear();
    if (!t) return;
    const { x, y } = t.state;
    g.fillStyle(RANGE_FILL, 0.14);
    g.fillCircle(x, y, t.loadout.range);
    g.lineStyle(3, RANGE_FILL, 0.75);
    g.strokeCircle(x, y, t.loadout.range);
    g.lineStyle(4, SELECT_RING, 1);
    g.strokeCircle(x, y, FEEL.towerDisplay / 2 + 2);
  }

  private create(
    world: World,
    id: number,
    type: string,
    x: number,
    y: number,
    level: number,
  ): TowerSprite {
    // P3-32: a hero has no tower def; its art comes from the HeroDef.
    const def = world.content.towers.get(type)?.def ?? world.content.heroes.get(type);
    const baseKey = def ? this.tex(def.visualKey) : '__MISSING';
    const headKey = def
      ? this.tex(
          level > 0 ? heroHeadKey(def.visualKey, level) : `${def.visualKey}-head`,
          `${def.visualKey}-head`,
        )
      : '__MISSING';
    const size = FEEL.towerDisplay;
    const base = this.scene.add.image(x, y, baseKey).setDisplaySize(size, size);
    base.setDepth(DEPTHS.towers);
    const head = this.scene.add.image(x, y, headKey).setDisplaySize(size, size);
    head.setDepth(DEPTHS.towers + 1);
    const v: TowerSprite = {
      id,
      base,
      head,
      tierA: 0,
      tierB: 0,
      level,
      angle: -Math.PI / 2,
      seen: 0,
    };
    head.setRotation(v.angle);
    this.views.set(id, v);
    return v;
  }

  private tex(key: string, fallback = '__MISSING'): string {
    const t = this.scene.textures;
    return t.exists(key) ? key : t.exists(fallback) ? fallback : '__MISSING';
  }

  destroy(): void {
    this.reset();
    this.rangeGfx.destroy();
  }
}
