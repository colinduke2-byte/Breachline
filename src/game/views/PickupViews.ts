/**
 * Ore pickups (P2-22): for every tower with an economy behavior, one `proj-ore-pickup` sprite per
 * waiting pickup (capped at `VIEWS.pickup.maxShown`) on a ring around the tower. Tapping one calls
 * `onCollect(towerId)` (the port's `collect`); the floating "+$N" comes from Effects on
 * `towerCash`. Pooled per tower; sprites are only touched when a tower's pickup count changes
 * or to bob. Cash from auto-collect towers never leaves pickups, so nothing shows for them.
 */
import type Phaser from 'phaser';
import { economyCollectable } from '@sim/behaviors/economy';
import type { World } from '@sim/world';
import { VIEWS } from './viewsConfig';

const P = VIEWS.pickup;
type Img = Phaser.GameObjects.Image;

interface TowerPickups {
  towerId: number;
  x: number;
  y: number;
  sprites: Img[];
  zones: Phaser.GameObjects.Zone[];
  shown: number;
  seen: number;
}

/** Position of pickup `k` of `n` on the ring around (cx, cy). Pure. */
export function pickupSlot(
  cx: number,
  cy: number,
  k: number,
  n: number,
  out: { x: number; y: number },
): { x: number; y: number } {
  const a = -Math.PI / 2 + (k / Math.max(1, n)) * Math.PI * 2;
  out.x = cx + Math.cos(a) * P.ring;
  out.y = cy + Math.sin(a) * P.ring;
  return out;
}

function destroyTower(v: TowerPickups): void {
  for (const s of v.sprites) s.destroy();
  for (const z of v.zones) z.destroy();
}

export class PickupViews {
  private readonly towers = new Map<number, TowerPickups>();
  private frame = 0;
  private readonly tmp = { x: 0, y: 0 };
  private texKey = '__MISSING';
  private bobBase = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly onCollect: (towerId: number) => void,
  ) {}

  setWorld(): void {
    this.reset();
    this.texKey = this.scene.textures.exists('proj-ore-pickup') ? 'proj-ore-pickup' : '__MISSING';
  }

  /** Sprites currently visible (tests / debug). */
  get drawn(): number {
    let n = 0;
    for (const t of this.towers.values()) n += t.shown;
    return n;
  }

  draw(world: World, nowMs: number): void {
    this.frame++;
    this.bobBase = nowMs / P.bobMs;
    const list = world.towerList();
    for (let i = 0; i < list.length; i++) {
      const t = list[i]!;
      const st = t.state;
      const behaviors = t.loadout.behaviors;
      let hasEconomy = false;
      for (let b = 0; b < behaviors.length; b++) {
        if ((behaviors[b] as { kind: string }).kind === 'economy') hasEconomy = true;
      }
      if (!hasEconomy) continue;
      const count = Math.min(P.maxShown, economyCollectable(t.loadout, st.behaviors).pickups);
      let v = this.towers.get(st.id);
      if (!v) {
        v = { towerId: st.id, x: st.x, y: st.y, sprites: [], zones: [], shown: 0, seen: 0 };
        this.towers.set(st.id, v);
      }
      v.seen = this.frame;
      this.sync(v, count);
      for (let k = 0; k < v.shown; k++) {
        const s = v.sprites[k] as Img;
        pickupSlot(v.x, v.y, k, v.shown, this.tmp);
        s.setPosition(
          this.tmp.x,
          this.tmp.y + Math.sin((this.bobBase + k * 0.37) * Math.PI * 2) * P.bobPx,
        );
        (v.zones[k] as Phaser.GameObjects.Zone).setPosition(this.tmp.x, this.tmp.y);
      }
    }
    if (this.towers.size > 0) {
      for (const [id, v] of this.towers) {
        if (v.seen === this.frame) continue;
        destroyTower(v);
        this.towers.delete(id);
      }
    }
  }

  reset(): void {
    for (const v of this.towers.values()) destroyTower(v);
    this.towers.clear();
  }

  destroy(): void {
    this.reset();
  }

  private sync(v: TowerPickups, count: number): void {
    while (v.sprites.length < count) {
      const s = this.scene.add
        .image(v.x, v.y, this.texKey)
        .setDisplaySize(P.size, P.size)
        .setDepth(P.depth)
        .setVisible(false);
      // A zone gives a finger-sized (>= 44 px) hit box without a Geom import.
      const z = this.scene.add.zone(v.x, v.y, P.hit, P.hit).setDepth(P.depth + 1);
      z.setInteractive({ useHandCursor: true });
      z.on('pointerdown', () => this.onCollect(v.towerId));
      z.input!.enabled = false;
      v.sprites.push(s);
      v.zones.push(z);
    }
    if (v.shown === count) return;
    for (let k = 0; k < v.sprites.length; k++) {
      const on = k < count;
      (v.sprites[k] as Img).setVisible(on);
      const z = v.zones[k] as Phaser.GameObjects.Zone;
      if (z.input) z.input.enabled = on;
    }
    v.shown = count;
  }
}
