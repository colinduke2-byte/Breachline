/** P7-53: pop confetti, speed trails, armour chips, steel plates, squash, overlay animation. */
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { UnitFx, hash01, popShardCount, popTier, squashWave } from '../../src/game/views/UnitFx';
import { UnitOverlays } from '../../src/game/views/UnitOverlays';
import { UNIT_FX } from '../../src/game/views/unitFxConfig';

const content = loadContent(standardContent, { partial: true });
const newWorld = (): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 3);

function fakeGfx() {
  const calls: Record<string, number> = {};
  const g: Record<string, unknown> = {};
  const proxy = new Proxy(g, {
    get: (_t, k: string) => {
      if (k === 'then') return undefined;
      return () => {
        calls[k] = (calls[k] ?? 0) + 1;
        return proxy;
      };
    },
  });
  return { calls, proxy };
}

function setup() {
  const a = fakeGfx();
  const b = fakeGfx();
  const list = [a.proxy, b.proxy];
  const scene = { add: { graphics: () => list.shift() } } as unknown as Phaser.Scene;
  const w = newWorld();
  const fx = new UnitFx(scene);
  let now = 1000;
  fx.setWorld(w, () => now);
  return { w, fx, main: a.calls, under: b.calls, setNow: (n: number) => (now = n) };
}

const cu = newWorld().content.units;

function pop(w: World, unitType: string, unitId = 5, childType = ''): void {
  const e = w.events.push('layerPopped');
  e.unitId = unitId;
  e.unitType = unitType;
  e.towerId = -1;
  e.x = 400;
  e.y = 300;
  e.cash = 1;
  e.childType = childType;
  w.events.flush();
}

describe('pure helpers', () => {
  it('pop tier rises with RBE and stays in 0..1; shard count 5..8 (Low 3)', () => {
    expect(popTier(0)).toBe(0);
    expect(popTier(1)).toBeLessThan(popTier(23));
    expect(popTier(23)).toBeLessThan(popTier(616));
    expect(popTier(1e12)).toBe(1);
    expect(popShardCount(0, false)).toBe(UNIT_FX.pop.minShards);
    expect(popShardCount(1, false)).toBe(UNIT_FX.pop.maxShards);
    expect(popShardCount(1, true)).toBe(UNIT_FX.pop.lowShards);
  });

  it('squash wave starts non-zero, decays and ends at exactly 0', () => {
    expect(Math.abs(squashWave(0))).toBeCloseTo(UNIT_FX.squash.amp);
    expect(squashWave(1)).toBe(0);
    expect(squashWave(-1)).toBe(0);
    for (let t = 0; t < 1; t += 0.05)
      expect(Math.abs(squashWave(t))).toBeLessThanOrEqual(UNIT_FX.squash.amp + 1e-9);
  });

  it('hash01 is deterministic and in [0, 1)', () => {
    expect(hash01(3, 4)).toBe(hash01(3, 4));
    for (let i = 0; i < 100; i++) {
      const v = hash01(i, 7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('pop confetti', () => {
  it('a layer pop starts a burst that ends after pop.ms; bosses are left to BossExplosions', () => {
    const { w, fx } = setup();
    pop(w, 'spark');
    expect(fx.activePops(1000)).toBe(1);
    expect(fx.activePops(1000 + UNIT_FX.pop.ms + 1)).toBe(0);
    const boss = cu.find((u) => u.def.boss)!.def.id;
    pop(w, boss);
    expect(fx.activePops(1000)).toBe(1);
  });

  it('draws shards (triangles via paths) and a ring on High; 3 shards and no ring on Low', () => {
    const hi = setup();
    pop(hi.w, 'plated');
    hi.fx.draw(hi.w, [], [], [], 0, 1100);
    expect(hi.main.fillPath).toBeGreaterThanOrEqual(UNIT_FX.pop.minShards);
    expect(hi.main.strokeCircle).toBe(1);
    const lo = setup();
    lo.fx.setReducedEffects(true);
    pop(lo.w, 'plated');
    lo.fx.draw(lo.w, [], [], [], 0, 1100);
    expect(lo.main.fillPath).toBe(UNIT_FX.pop.lowShards);
    expect(lo.main.strokeCircle ?? 0).toBe(0);
  });

  it('the pool is capped: more pops than slots recycle the oldest', () => {
    const { w, fx } = setup();
    for (let i = 0; i < UNIT_FX.pop.pool * 2; i++) pop(w, 'spark', i);
    expect(fx.activePops(1000)).toBe(UNIT_FX.pop.pool);
  });
});

describe('squash and stretch', () => {
  it('a popped unit with a child and a spawned child squash, then settle', () => {
    const { w, fx, setNow } = setup();
    pop(w, 'drone', 9, 'spark');
    expect(fx.squashing).toBe(true);
    setNow(1000);
    expect(fx.squash(9, 1000)).not.toBe(0);
    expect(fx.squash(12345, 1000)).toBe(0);
    expect(fx.squash(9, 1000 + UNIT_FX.squash.ms + 1)).toBe(0);
    expect(fx.squashing).toBe(false);
    const e = w.events.push('unitSpawned');
    e.unitId = 20;
    e.unitType = 'spark';
    e.lane = 'ground-0';
    e.modifiers = 0;
    e.parentId = 9;
    e.x = 0;
    e.y = 0;
    w.events.flush();
    expect(fx.squash(20, 1000)).not.toBe(0);
  });

  it('Reduce motion and Low skip it', () => {
    const rm = setup();
    rm.fx.setReduceMotion(true);
    pop(rm.w, 'drone', 9, 'spark');
    expect(rm.fx.squashing).toBe(false);
    const lo = setup();
    lo.fx.setReducedEffects(true);
    pop(lo.w, 'drone', 9, 'spark');
    expect(lo.fx.squashing).toBe(false);
  });
});

const hurt = (w: World): void => {
  (w.units.hp as unknown as number[])[0] = (w.units.hp[0] as number) - 1;
};

describe('unit tells', () => {
  const draw = (s: ReturnType<typeof setup>, w: World, now: number) => {
    const n = w.units.count;
    const xs = Array.from({ length: n }, (_, i) => w.units.x[i] as number);
    const ys = Array.from({ length: n }, (_, i) => w.units.y[i] as number);
    s.fx.draw(w, xs, ys, new Array(n).fill(30), n, now, new Array(n).fill(0));
  };

  it('fast layer types get a speed trail under the unit; slow ones do not', () => {
    expect(cu.find((u) => u.def.id === 'racer')!.def.speed).toBeGreaterThanOrEqual(
      UNIT_FX.trail.minSpeed,
    );
    const s = setup();
    internals(s.w).spawn('spark', 1, [], 0);
    draw(s, s.w, 1000);
    const slow = s.under.fillTriangle ?? 0;
    internals(s.w).spawn('racer', 2, [], 0);
    s.under.fillTriangle = 0;
    draw(s, s.w, 1016);
    expect(slow).toBe(0);
    expect(s.under.fillTriangle).toBe(2);
    const lo = setup();
    lo.fx.setReducedEffects(true);
    internals(lo.w).spawn('racer', 2, [], 0);
    draw(lo, lo.w, 1000);
    expect(lo.under.fillTriangle ?? 0).toBe(0);
  });

  it('fortified units wear steel plates (arcs); Low does not draw them', () => {
    const s = setup();
    internals(s.w).spawn('bulwark', 1, ['fortified'], 0);
    draw(s, s.w, 1000);
    expect(s.main.arc).toBeGreaterThanOrEqual(UNIT_FX.plates.count * 3);
    const lo = setup();
    lo.fx.setReducedEffects(true);
    internals(lo.w).spawn('bulwark', 1, ['fortified'], 0);
    draw(lo, lo.w, 1000);
    expect(lo.main.arc ?? 0).toBe(0);
  });

  it('armour chips spark when a multi-HP layer loses HP, rate-limited, none for unarmoured', () => {
    const s = setup();
    internals(s.w).spawn('bulwark', 1, [], 0);
    internals(s.w).spawn('spark', 2, [], 0);
    draw(s, s.w, 1000);
    expect(s.fx.activeChips(1000)).toBe(0);
    hurt(s.w);
    draw(s, s.w, 1016);
    expect(s.fx.activeChips(1016)).toBe(1);
    hurt(s.w);
    draw(s, s.w, 1032); // inside minGapMs
    expect(s.fx.activeChips(1032)).toBe(1);
    hurt(s.w);
    draw(s, s.w, 1032 + UNIT_FX.chip.minGapMs + 1);
    expect(s.fx.activeChips(1032 + UNIT_FX.chip.minGapMs + 1)).toBe(2);
    expect(s.fx.activeChips(1032 + UNIT_FX.chip.minGapMs + 1 + UNIT_FX.chip.ms)).toBe(0);
  });
});

describe('overlay animation', () => {
  function overlayScene() {
    const images: Record<string, unknown>[] = [];
    const image = () => {
      const o: Record<string, unknown> = { visible: false, depth: 0, rot: 0, alpha: 1, w: 0, h: 0 };
      const self = () => o;
      Object.assign(o, {
        setVisible: (v: boolean) => ((o.visible = v), o),
        setDepth: (d: number) => ((o.depth = d), o),
        setDisplaySize: (w: number, h: number) => ((o.w = w), (o.h = h), o),
        setPosition: (x: number, y: number) => ((o.x = x), (o.y = y), o),
        setRotation: (r: number) => ((o.rot = r), o),
        setAlpha: (a: number) => ((o.alpha = a), o),
        setFlipY: self,
        setTint: self,
        setTexture: self,
        destroy: self,
      });
      images.push(o);
      return o;
    };
    const scene = { add: { image }, textures: { exists: () => true } };
    return { scene: scene as unknown as Phaser.Scene, images };
  }
  const K_STUN = 1 << 6;
  const K_BURN = 1 << 5;
  const K_FROZEN = 1 << 4;

  function run(still: boolean, nowMs: number, want: number) {
    const { scene, images } = overlayScene();
    const o = new UnitOverlays(scene);
    o.setWorld(newWorld());
    o.setReduceMotion(still);
    o.update(0, 0, want, -1, 100, 100, 0.3, false, 30, 20, 'unit-spark', nowMs);
    return images.filter((i) => i.visible);
  }

  it('stun sparks orbit over time and hold still under Reduce motion', () => {
    const a = run(false, 0, K_STUN)[0]!;
    const aRot = a.rot;
    const b = run(false, 400, K_STUN)[0]!;
    expect(b.rot).not.toBe(aRot);
    const c = run(true, 400, K_STUN)[0]!;
    expect(c.rot).toBe(0);
  });

  it('burn flames flicker (size changes) and rise upright; frozen shell keeps its light upright', () => {
    const sizes = new Set<number>();
    for (const t of [0, 40, 80, 120]) sizes.add(run(false, t, K_BURN)[0]!.h as number);
    expect(sizes.size).toBeGreaterThan(1);
    expect(run(false, 40, K_BURN)[0]!.rot).toBe(0);
    expect(run(false, 40, K_FROZEN)[0]!.rot).toBe(0);
    const still = new Set<number>();
    for (const t of [0, 40, 80]) still.add(run(true, t, K_BURN)[0]!.h as number);
    expect(still.size).toBe(1);
  });
});
