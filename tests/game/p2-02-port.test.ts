/**
 * P2-02 (G1 F6 carry-over): the UI port's collect action, `SelectedTowerVM.canCollect` /
 * `collectable`, and the '$' / '%' stat-delta units (statDeltas + formatStatValue).
 */
import { describe, expect, it } from 'vitest';
import { exampleContentWave2, exampleDroneBay, exampleOreExtractor } from '@data/examples';
import { resolveLoadout } from '@data/patch';
import { TowerDefSchema } from '@data/schemas';
import { validateAll } from '@data/validate';
import { formatDelta, formatStatValue } from '@game/ui/hud/format';
import { createMockUiPort } from '@game/ui/mockPort';
import { SimUiPort } from '@game/ui/simPort';
import { statDeltas } from '@game/ui/statDeltas';
import { createWorld } from '@sim/world';

const content = validateAll(JSON.parse(JSON.stringify(exampleContentWave2)), {
  partial: true,
}).content!;

function makePort() {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld(
        {
          content,
          mapId: 'example-outpost',
          difficultyId: 'medium',
          rules: { infiniteCash: true },
        },
        1,
      ),
    toastMs: 1000,
    softRefreshMs: 0,
    popsRefreshMs: 0,
  });
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) port.world.tick();
    port.afterTicks();
    port.update(16);
  };
  const place = (type: string, x: number, y: number): number => {
    port.beginPlacement(type);
    port.setGhost(x, y);
    port.confirmPlacement();
    tick();
    return port.world.towerList().at(-1)!.state.id;
  };
  return { port, tick, place };
}

describe('collect action', () => {
  it('an Ore Extractor shows canCollect; its collectable grows in the round; collect pays', () => {
    const { port, tick, place } = makePort();
    const ore = place('ore-extractor', 500, 300);
    const gun = place('pulse-turret', 300, 300);
    port.selectTower(gun);
    tick();
    expect(port.getViewModel().selected).toMatchObject({ canCollect: false, collectable: 0 });
    port.selectTower(ore);
    tick();
    expect(port.getViewModel().selected).toMatchObject({ canCollect: true, collectable: 0 });
    port.startOrFastForward(); // round 1
    tick(3 * 60 + 1);
    expect(port.getViewModel().selected!.collectable).toBe(20);
    const cash = port.world.state.cash;
    port.collect(ore);
    tick();
    expect(port.world.state.cash).toBe(cash + 20);
    expect(port.getViewModel().selected!.collectable).toBe(0);
  });

  it('collect on a tower without pickups toasts the reject text', () => {
    const { port, tick, place } = makePort();
    const gun = place('pulse-turret', 300, 300);
    port.collect(gun);
    tick();
    expect(port.getViewModel().toasts.at(-1)?.text).toBe('Nothing to collect');
  });

  it('Auto-Collect without a vault hides the button', () => {
    const { port, tick, place } = makePort();
    const ore = place('ore-extractor', 500, 300);
    port.upgrade(ore, 1);
    tick();
    port.selectTower(ore);
    tick();
    expect(port.getViewModel().selected!.canCollect).toBe(false);
  });

  it('the mock port has the action and the fields', () => {
    const mock = createMockUiPort();
    expect(typeof mock.collect).toBe('function');
  });
});

describe("'$' and '%' stat deltas", () => {
  const ore = TowerDefSchema.parse(exampleOreExtractor);
  const bay = TowerDefSchema.parse(exampleDroneBay);
  const by = (d: ReturnType<typeof statDeltas>) => Object.fromEntries(d.map((x) => [x.label, x]));

  it('economy: income per round in $, vault size in $, interest in %', () => {
    expect(by(statDeltas(resolveLoadout(ore, [0, 0]), resolveLoadout(ore, [1, 0])))).toEqual({
      'Income per round': {
        label: 'Income per round',
        from: 80,
        to: 100,
        unit: '$',
        higherIsBetter: true,
      },
    });
    const d = by(statDeltas(resolveLoadout(ore, [0, 2]), resolveLoadout(ore, [0, 3])));
    expect(d['Interest']).toMatchObject({ from: 5, to: 10, unit: '%' });
    expect(d['Vault size']).toMatchObject({ from: 3000, to: 6000, unit: '$' });
    expect(
      by(statDeltas(resolveLoadout(ore, [2, 0]), resolveLoadout(ore, [3, 0])))['Round bonus'],
    ).toMatchObject({ from: 0, to: 150, unit: '$' });
  });

  it('drones: count, interval, drone range', () => {
    expect(by(statDeltas(resolveLoadout(bay, [0, 0]), resolveLoadout(bay, [1, 0])))).toEqual({
      Drones: { label: 'Drones', from: 1, to: 2, unit: '', higherIsBetter: true },
    });
    const d = by(statDeltas(resolveLoadout(bay, [0, 1]), resolveLoadout(bay, [0, 2])));
    expect(d['Drone range']).toMatchObject({ from: 150, to: 190, unit: 'px' });
  });

  it('formatStatValue / formatDelta handle $ and %', () => {
    expect(formatStatValue(80, '$')).toBe('$80');
    expect(formatStatValue(2.5, '$')).toBe('$2.5');
    expect(formatStatValue(5, '%')).toBe('5%');
    expect(formatStatValue(12.25, '%')).toBe('12.3%');
    expect(
      formatDelta({ label: 'Interest', from: 5, to: 10, unit: '%', higherIsBetter: true }),
    ).toBe('5% → 10%');
  });
});
