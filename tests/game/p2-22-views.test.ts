/**
 * P2-22: render views for drones, ore pickups, modifier overlays and boss visuals. Pure helpers
 * are tested directly; the views run against a fake Phaser scene.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { MOD_CAMO, MOD_FLYING, MOD_REGEN } from '@sim/masks';
import { internals } from '@sim/testing';
import { createWorld } from '@sim/world';
import { SimUiPort } from '@game/ui/simPort';
import { bossBelowTable, bossSegments } from '@game/views/bossBar';
import { explosionFrame } from '@game/views/BossExplosions';
import { DroneViews } from '@game/views/DroneView';
import { pickupSlot } from '@game/views/PickupViews';
import { bossDamageStage, overlayMask } from '@game/views/UnitOverlays';
import { STATUS_BIT, VIEWS } from '@game/views/viewsConfig';

const content = loadContent(standardContent, { partial: true });
const newWorld = () => createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 3);

describe('boss damage stages', () => {
  const t = VIEWS.boss.damageThresholds;
  it('maps HP fraction to dmg-0..2', () => {
    expect(bossDamageStage(1, t)).toBe(-1);
    expect(bossDamageStage(0.76, t)).toBe(-1);
    expect(bossDamageStage(0.75, t)).toBe(0);
    expect(bossDamageStage(0.5, t)).toBe(1);
    expect(bossDamageStage(0.1, t)).toBe(2);
  });
  it('explosion frames run 0..3', () => {
    expect([0, 0.26, 0.5, 0.99].map((x) => explosionFrame(x, 4))).toEqual([0, 1, 2, 3]);
  });
});

describe('overlay mask', () => {
  it('has no overlays for a plain unit and one bit per tell otherwise', () => {
    expect(overlayMask(0, 0, -1)).toBe(0);
    const camo = overlayMask(MOD_CAMO, 0, -1);
    const regen = overlayMask(MOD_REGEN, 0, -1);
    const fly = overlayMask(MOD_FLYING, 0, -1); // thrusters + shadow
    expect(new Set([camo, regen, fly]).size).toBe(3);
    expect(overlayMask(MOD_CAMO | MOD_REGEN | MOD_FLYING, 0, -1)).toBe(camo | regen | fly);
    expect(overlayMask(0, STATUS_BIT.frozen | STATUS_BIT.burn | STATUS_BIT.stun, -1)).not.toBe(0);
    expect(overlayMask(0, 0, 1)).not.toBe(0);
  });
});

describe('pickup ring', () => {
  it('spreads pickups around the tower at the ring radius', () => {
    const out = { x: 0, y: 0 };
    for (let k = 0; k < 4; k++) {
      pickupSlot(100, 200, k, 4, out);
      expect(Math.hypot(out.x - 100, out.y - 200)).toBeCloseTo(VIEWS.pickup.ring);
    }
    pickupSlot(100, 200, 0, 4, out);
    expect(out.y).toBeLessThan(200); // first one on top
  });
  it('tap targets are finger-sized', () => {
    expect(VIEWS.pickup.hit).toBeGreaterThanOrEqual(44);
  });
});

describe('boss bar segments', () => {
  it('dividers sit where each boss generation is gone', () => {
    const units = newWorld().content.units;
    const idx = (id: string) => units.findIndex((u) => u.def.id === id);
    const below = bossBelowTable(units);
    const seg = bossSegments(units, idx('titan'));
    expect(seg.length).toBeGreaterThanOrEqual(1);
    for (let i = 1; i < seg.length; i++) expect(seg[i]).toBeLessThan(seg[i - 1] as number);
    const titan = units[idx('titan')]!.def;
    expect(seg[0]).toBeCloseTo(
      (below[idx('titan')] as number) / ((below[idx('titan')] as number) + titan.hp),
    );
    expect(bossSegments(units, idx('carrier'))).toEqual([]); // children are not bosses
  });

  it('the port feeds total boss HP and dividers through UiViewModel.boss', () => {
    const port = new SimUiPort({
      createWorld: newWorld,
      toastMs: 1000,
      softRefreshMs: 0,
      popsRefreshMs: 0,
    });
    const cheat = internals(port.world);
    const id = cheat.spawn('titan', 100);
    port.world.tick();
    port.afterTicks();
    port.update(16);
    const b = port.getViewModel().boss!;
    expect(b.name).toBe('Titan');
    expect(b.hp).toBe(b.maxHp);
    expect(b.segments!.length).toBeGreaterThan(0);
    const i = port.world.units.indexOf(id);
    const hpBefore = port.world.units.hp[i] as number;
    cheat.hit(
      i,
      {
        amount: 1,
        type: 'kinetic',
        bypassImmunity: [],
        vsBoss: 1,
        vsFlying: 1,
        ignoreFortified: false,
      },
      hpBefore / 2,
      -1,
    );
    port.update(16);
    port.update(16);
    const b2 = port.getViewModel().boss!;
    expect(b2.hp).toBeLessThan(b2.maxHp);
    expect(b2.maxHp).toBe(b.maxHp);
  });
});

describe('DroneViews', () => {
  it('pools a sprite per drone key and frees it when the key disappears', () => {
    const images: { visible: boolean; x: number }[] = [];
    const scene = {
      textures: { exists: () => true },
      add: {
        image: () => {
          const im = {
            visible: true,
            x: 0,
            setTexture: () => im,
            setDisplaySize: () => im,
            setPosition: (x: number) => ((im.x = x), im),
            setRotation: () => im,
            setDepth: () => im,
            setVisible: (v: boolean) => ((im.visible = v), im),
            destroy: () => {},
          };
          images.push(im);
          return im;
        },
      },
    };
    let keys = [1, 2, 3];
    const world = {
      droneVisualKeys: ['drone-scout'],
      get drones() {
        const n = keys.length;
        return {
          count: n,
          key: keys,
          visual: keys.map(() => 0),
          x: keys.map((k) => k * 10),
          y: keys.map(() => 0),
          prevX: keys.map((k) => k * 10 - 10),
          prevY: keys.map(() => 0),
          dirX: keys.map(() => 1),
          dirY: keys.map(() => 0),
          tower: keys.map(() => 1), // P5-58: the owning tower (variant art)
        };
      },
      getTower: () => undefined, // P5-58
    };
    const v = new DroneViews(scene as never);
    v.setWorld(world as never);
    v.draw(world as never, 0.5);
    expect(images.length).toBe(3);
    expect(images.map((i) => i.x)).toEqual([5, 15, 25]); // interpolated
    keys = [1, 3];
    v.draw(world as never, 1);
    expect(images.filter((i) => i.visible).length).toBe(2);
    keys = [1, 3, 7];
    v.draw(world as never, 1);
    expect(images.length).toBe(3); // the freed sprite was reused
    expect(v.drawn).toBe(3);
  });
});
