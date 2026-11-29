/**
 * P5-53: "Collect all". Three ore towers hold cash; one `collectAll()` on the real SimUiPort
 * collects every one of them, shows one "+$X collected" toast, and the view model's total drops to 0.
 */
import { describe, expect, it } from 'vitest';
import { SimUiPort } from '@game/ui/simPort';
import type { World } from '@sim/world';
import { placeAt } from '../sim/combat-helpers';
import { exec, run } from '../sim/helpers';
import { arenaWith, oreDef } from '../sim/p2-02-helpers';

function world(): World {
  return arenaWith([oreDef()], (raw) => {
    raw.units!.push({
      id: 'walker',
      name: 'Walker',
      layerColor: '#123123',
      speed: 1280 / 60 / 30,
      size: 10,
      visualKey: 'u-walker',
    });
    raw.roundSets![0]!.rounds = [
      { round: 1, groups: [{ unit: 'walker', count: 1, spacing: 0 }] },
      { round: 2, groups: [{ unit: 'walker', count: 1, spacing: 0 }] },
    ];
  });
}

function playRound(w: World): void {
  exec(w, { type: 'startRound' });
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

describe('P5-53 collect all', () => {
  it('one call collects from all 3 ore towers and toasts the total', () => {
    const w = world();
    placeAt(w, 'ore-extractor', 500, 300);
    placeAt(w, 'ore-extractor', 600, 300);
    placeAt(w, 'ore-extractor', 700, 300);
    playRound(w);
    const port = new SimUiPort({
      createWorld: () => w,
      toastMs: 1000,
      softRefreshMs: 0,
      popsRefreshMs: 0,
    });
    const waiting = port.getViewModel().collectAllTotal ?? 0;
    expect(waiting).toBe(3 * 80); // 4 payouts of $20 each
    const before = w.state.cash;

    port.collectAll();
    run(w, 1);
    port.update(16);

    expect(w.state.cash).toBe(before + waiting);
    const vm = port.getViewModel();
    expect(vm.collectAllTotal).toBe(0);
    expect(vm.toasts.map((t) => t.text)).toContain(`+$${waiting} collected`);
  });

  it('with nothing waiting it does nothing (no toast, no cash)', () => {
    const w = world();
    placeAt(w, 'ore-extractor', 500, 300);
    const port = new SimUiPort({
      createWorld: () => w,
      toastMs: 1000,
      softRefreshMs: 0,
      popsRefreshMs: 0,
    });
    const before = w.state.cash;
    port.collectAll();
    run(w, 1);
    expect(w.state.cash).toBe(before);
    expect(port.getViewModel().toasts).toHaveLength(0);
    expect(port.getViewModel().collectAllTotal).toBe(0);
  });
});
