/**
 * G7-D7: UnitFx squash bookkeeping is preallocated (direct-mapped id slots), so thousands of
 * child spawns a second allocate nothing; lookups stay O(1) and settle to "not squashing".
 */
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { createWorld, type World } from '@sim/world';
import { UnitFx } from '../../src/game/views/UnitFx';
import { UNIT_FX } from '../../src/game/views/unitFxConfig';

const content = loadContent(standardContent, { partial: true });

function setup() {
  const g = (): unknown => {
    const p: unknown = new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : () => p) });
    return p;
  };
  const scene = { add: { graphics: g } } as unknown as Phaser.Scene;
  const w: World = createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, 3);
  const fx = new UnitFx(scene);
  let now = 1000;
  fx.setWorld(w, () => now);
  return { w, fx, setNow: (n: number) => (now = n) };
}

function spawnChild(w: World, unitId: number): void {
  const e = w.events.push('unitSpawned');
  e.unitId = unitId;
  e.unitType = 'spark';
  e.lane = 'ground-0';
  e.modifiers = 0;
  e.parentId = 1;
  e.x = 0;
  e.y = 0;
  w.events.flush();
}

describe('G7-D7 squash slots', () => {
  it('slots are a power of two and the storage never grows', () => {
    const S = UNIT_FX.squash.slots;
    expect(S & (S - 1)).toBe(0);
    const { w, fx } = setup();
    const store = (fx as unknown as { squashId: Float64Array }).squashId;
    for (let id = 0; id < 20_000; id++) spawnChild(w, id);
    expect((fx as unknown as { squashId: Float64Array }).squashId).toBe(store);
    expect(store.length).toBe(S);
  });

  it('a burst of child spawns all squash (ids within one slot span), then settle', () => {
    const { w, fx, setNow } = setup();
    const base = 50_000;
    const n = Math.min(500, UNIT_FX.squash.slots);
    for (let k = 0; k < n; k++) spawnChild(w, base + k);
    expect(fx.squashing).toBe(true);
    setNow(1010);
    for (let k = 0; k < n; k++) expect(fx.squash(base + k, 1010)).not.toBe(0);
    expect(fx.squash(base + n + 7, 1010)).toBe(0); // never spawned
    const end = 1000 + UNIT_FX.squash.ms + 1;
    for (let k = 0; k < n; k++) expect(fx.squash(base + k, end)).toBe(0);
    expect(fx.squashing).toBe(false);
  });

  it('two ids on the same slot: the newer one wins, the older stops early', () => {
    const { w, fx } = setup();
    const S = UNIT_FX.squash.slots;
    spawnChild(w, 7);
    spawnChild(w, 7 + S);
    expect(fx.squash(7 + S, 1010)).not.toBe(0);
    expect(fx.squash(7, 1010)).toBe(0);
  });
});
