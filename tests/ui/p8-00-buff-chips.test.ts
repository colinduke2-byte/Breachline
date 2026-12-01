/**
 * P8-00: the port side of Wave 8 buff visibility (src/game/ui/buffChips.ts via SimUiPort):
 * `SelectedTowerVM.buffs / stats / recipients` and `previewPlacement`, on the standard content.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { RESEARCH_BUFF_COLOR } from '@game/ui/buffChips';
import { SimUiPort } from '@game/ui/simPort';
import { accentForDef } from '@game/render/accents';
import { createWorld } from '@sim/world';
import { RANGE_MAP } from '../sim/combat-helpers';

const raw = JSON.parse(JSON.stringify(standardContent)) as typeof standardContent;
raw.maps!.push(JSON.parse(JSON.stringify(RANGE_MAP)));
const content = loadContent(raw, { partial: true });

function makePort(research: string[] = []) {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld(
        {
          content,
          mapId: 'range',
          difficultyId: 'medium',
          rules: { infiniteCash: true },
          research,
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
  const exec = (c: Parameters<typeof port.world.enqueue>[0]): void => {
    port.world.enqueue(c);
    tick();
  };
  return { port, tick, place, exec };
}

describe('selected tower buff chips', () => {
  it('two Signal Boost Radars: ONE range chip from the first, buffed range, recipients', () => {
    const { port, place, exec, tick } = makePort();
    const r1 = place('radar', 400, 350);
    const r2 = place('radar', 560, 350);
    exec({ type: 'upgradeTower', towerId: r1, path: 1 });
    exec({ type: 'upgradeTower', towerId: r2, path: 1 });
    const gun = place('pulse-turret', 480, 350);
    port.selectTower(gun);
    tick();
    const sel = port.getViewModel().selected!;
    expect(sel.buffs).toHaveLength(1);
    expect(sel.buffs[0]).toMatchObject({
      stat: 'range',
      label: '+10% range',
      sourceId: r1,
      sourceKind: 'tower',
      sourceName: 'Radar Array',
      sourceDetail: 'Signal Boost',
      sourceX: 400,
      sourceY: 350,
      color: accentForDef('radar'),
    });
    const base = sel.stats.range[0];
    expect(sel.stats.range[1]).toBeCloseTo(base * 1.1, 9);
    expect(sel.stats.rateMul).toBe(1);
    expect(sel.stats.damage).toBeDefined();
    expect(sel.recipients).toEqual([]);
    port.selectTower(r1);
    tick();
    expect(port.getViewModel().selected!.recipients).toEqual([{ id: gun, x: 480, y: 350 }]);
    port.selectTower(r2);
    tick();
    expect(port.getViewModel().selected!.recipients).toEqual([]);
  });

  it('research chips: merged per stat, gold, node names as detail', () => {
    const { port, place, tick } = makePort(['kinetic-1', 'kinetic-2']);
    const gun = place('pulse-turret', 480, 350);
    port.selectTower(gun);
    tick();
    const chips = port.getViewModel().selected!.buffs;
    expect(chips.map((c) => [c.stat, c.label, c.sourceKind, c.sourceName])).toEqual([
      ['range', '+5% range', 'research', 'Research'],
      ['rate', '+5% attack speed', 'research', 'Research'],
    ]);
    expect(chips[0]!.sourceId).toBe(-1);
    expect(chips[0]!.color).toBe(RESEARCH_BUFF_COLOR);
    expect(chips[0]!.sourceDetail).toBe('Calibrated Barrels, Quick Cycling');
    expect(chips[0]!.sourceX).toBeUndefined();
  });

  it('timed ability chip with a countdown that refreshes, then disappears', () => {
    const { port, place, exec, tick } = makePort();
    port.beginPlacement('juno');
    port.setGhost(400, 350);
    port.confirmPlacement();
    tick();
    const juno = port.world.towerList().at(-1)!.state.id;
    const gun = place('pulse-turret', 480, 350);
    while (port.world.getTower(juno)!.state.hero!.level < 3)
      exec({ type: 'buyHeroXp', towerId: juno });
    exec({ type: 'useAbility', towerId: juno, abilityId: 'overclock', x: 486, y: 352 });
    port.selectTower(gun);
    tick();
    const find = () => port.getViewModel().selected!.buffs.find((c) => c.sourceKind === 'ability');
    const c0 = find()!;
    expect(c0).toMatchObject({
      stat: 'rate',
      label: '+100% attack speed',
      sourceId: juno,
      sourceName: 'Overclock (ability)',
      sourceDetail: 'Juno',
      color: accentForDef('juno'),
    });
    expect(c0.remainingSec).toBeGreaterThan(9);
    // the aura chip is there too (+1 pierce from Juno)
    expect(port.getViewModel().selected!.buffs.some((c) => c.label === '+1 pierce')).toBe(true);
    exec({ type: 'startRound' });
    tick(120);
    expect(find()!.remainingSec!).toBeLessThan(c0.remainingSec! - 1.5);
    tick(60 * 12);
    expect(find()).toBeUndefined();
  });
});

describe('previewPlacement', () => {
  it('a Pulse ghost near a Signal Boost Radar: effective range and one chip', () => {
    const { port, place, exec } = makePort();
    const r = place('radar', 400, 350);
    exec({ type: 'upgradeTower', towerId: r, path: 1 });
    const pv = port.previewPlacement('pulse-turret', 480, 350)!;
    expect(pv.effectiveRange).toBeCloseTo(pv.baseRange * 1.1, 9);
    expect(pv.buffs.map((c) => [c.label, c.sourceId])).toEqual([['+10% range', r]]);
    expect(pv.recipients).toEqual([]);
    const far = port.previewPlacement('pulse-turret', 1200, 800)!;
    expect(far.effectiveRange).toBe(far.baseRange);
    expect(far.buffs).toEqual([]);
    expect(port.previewPlacement('nope', 0, 0)).toBeNull();
  });

  it('a hero ghost lists the towers it would buff, with chips naming the ghost', () => {
    const { port, place } = makePort();
    const gun = place('pulse-turret', 480, 350);
    const pv = port.previewPlacement('juno', 400, 350)!;
    expect(pv.recipients.map((r) => [r.id, r.x, r.y])).toEqual([[gun, 480, 350]]);
    expect(pv.recipients[0]!.chips[0]).toMatchObject({
      stat: 'pierce',
      label: '+1 pierce',
      sourceKind: 'hero',
      sourceName: 'Juno',
      sourceX: 400,
      sourceY: 350,
    });
  });
});
