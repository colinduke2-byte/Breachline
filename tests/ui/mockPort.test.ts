import { describe, expect, it } from 'vitest';
import { createMockUiPort } from '../../src/game/ui/mockPort';

describe('mock port state machine', () => {
  it('places, selects, upgrades with the 2x4 cap, and sells', () => {
    const p = createMockUiPort();
    p.debugGrantCash(100000);
    const id = p.debugPlace('pulse-turret', 100, 100);
    p.debugPops(id, 1000);
    p.selectTower(id);
    for (let i = 0; i < 3; i++) p.upgrade(id, 0);
    p.debugGrantCash(0);
    expect(p.getViewModel().selected?.paths[0].owned).toBe(3);
    // other path is now capped at tier 2
    p.upgrade(id, 1);
    p.upgrade(id, 1);
    expect(p.getViewModel().selected?.paths[1].next?.lockReason).toBe('pathCapped');
    const before = p.getViewModel().cash;
    p.sell(id);
    expect(p.getViewModel().cash).toBeGreaterThan(before);
    expect(p.getViewModel().selected).toBeNull();
  });

  it('versions bump on every change and listeners fire', () => {
    const p = createMockUiPort();
    const seen: number[] = [];
    const off = p.subscribe((vm) => seen.push(vm.version));
    p.setAutoStart(true);
    off();
    p.setAutoStart(false);
    expect(seen.length).toBe(1);
  });

  it('cycles speed only during a round', () => {
    const p = createMockUiPort();
    p.startOrFastForward();
    expect(p.getViewModel().phase).toBe('round');
    p.startOrFastForward();
    p.startOrFastForward();
    p.startOrFastForward();
    expect(p.getViewModel().speed).toBe(1);
  });
});
