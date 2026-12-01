/**
 * G8 F7: `BuffChipVM.durationSec` (the countdown ring's total) comes from the effect that cast
 * the timed buff, so a tower selected mid-buff shows the right fraction.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { SimUiPort, timedBuffDuration } from '@game/ui/simPort';
import { createWorld, type World } from '@sim/world';
import type { BuffBreakdownEntry } from '@sim/buffs';
import { RANGE_MAP } from '../sim/combat-helpers';

const raw = JSON.parse(JSON.stringify(standardContent)) as typeof standardContent;
raw.maps!.push(JSON.parse(JSON.stringify(RANGE_MAP)));
const content = loadContent(raw, { partial: true });

function makePort() {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld(
        { content, mapId: 'range', difficultyId: 'medium', rules: { infiniteCash: true } },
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
  const exec = (c: Parameters<typeof port.world.enqueue>[0]): void => {
    port.world.enqueue(c);
    tick();
  };
  return { port, tick, exec };
}

describe('G8 F7: timed buff chip durationSec', () => {
  it('a tower selected mid-buff: durationSec = the effect duration, remaining below it', () => {
    const { port, tick, exec } = makePort();
    port.beginPlacement('juno');
    port.setGhost(400, 350);
    port.confirmPlacement();
    tick();
    const juno = port.world.towerList().at(-1)!.state.id;
    port.beginPlacement('pulse-turret');
    port.setGhost(480, 350);
    port.confirmPlacement();
    tick();
    const gun = port.world.towerList().at(-1)!.state.id;
    while (port.world.getTower(juno)!.state.hero!.level < 3)
      exec({ type: 'buyHeroXp', towerId: juno });
    exec({ type: 'useAbility', towerId: juno, abilityId: 'overclock', x: 486, y: 352 });
    exec({ type: 'startRound' });
    tick(60 * 4); // 4 s into the buff, THEN select
    port.selectTower(gun);
    tick();
    const sel = port.getViewModel().selected!;
    const chip = sel.buffs.find((c) => c.sourceKind === 'ability')!;
    const juno0 = port.world.getTower(juno)!;
    const ab = juno0.loadout.abilities.find((a) => a.id === 'overclock')!;
    const fx = ab.effects.find((f) => f.effect === 'buffTowers') as { duration: number };
    expect(chip.durationSec).toBe(fx.duration);
    expect(chip.remainingSec!).toBeLessThan(chip.durationSec! - 3.5);
    expect(chip.remainingSec! / chip.durationSec!).toBeLessThan(0.7);
    // permanent chips (Juno's aura) carry no duration
    for (const c of sel.buffs)
      if (c.remainingSec === undefined) expect(c.durationSec).toBeUndefined();
  });

  it('Support Drop buffs (source -1) look the duration up in the drop defs', () => {
    const buff = { stackKey: 'x', priority: 0, add: {}, mul: { rate: 2 }, grantCamo: false };
    const w = {
      getTower: () => undefined,
      content: {
        supportDrops: new Map([['d', { effects: [{ effect: 'buffTowers', buff, duration: 7 }] }]]),
      },
    } as unknown as World;
    const e: BuffBreakdownEntry = { sourceId: -1, kind: 'timed', buff, remaining: 3 };
    expect(timedBuffDuration(w, e)).toBe(7);
    expect(timedBuffDuration(w, { ...e, kind: 'aura' })).toBeUndefined();
    expect(timedBuffDuration(w, { ...e, buff: { ...buff } })).toBeUndefined();
  });
});
