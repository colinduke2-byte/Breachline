/**
 * P5-56: the live tower-XP view model (selection panel bar, locked-button text, unlock toast).
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent } from '@game/matchContent';
import { towerXpBar, towerXpText, xpLockText } from '@game/ui/port';
import { SimUiPort } from '@game/ui/simPort';
import { createMockUiPort } from '@game/ui/mockPort';
import { createWorld, type Unlocks } from '@sim/world';

const content = buildMatchContent(standardContent, { finalRound: 10 });
const pulse = content.towers.find((t) => t.id === 'pulse-turret')!;
const T3 = pulse.paths[0].tiers[2]!;
const T3b = pulse.paths[1].tiers[2]!;
const T4 = pulse.paths[0].tiers[3]!;

function makePort(unlocks: Partial<Unlocks>) {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld(
        {
          content,
          mapId: 'dustfall-mine',
          difficultyId: 'medium',
          rules: { infiniteCash: true },
          unlocks,
        },
        1,
      ),
    toastMs: 60_000,
    softRefreshMs: 0,
    popsRefreshMs: 0,
  });
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) port.world.tick();
    port.afterTicks();
    port.update(16);
  };
  return { port, tick };
}

describe('P5-56 tower XP helpers', () => {
  it('towerXpBar: previous/next gate, fill and the names unlocked next', () => {
    const a = towerXpBar(pulse, 0, 0);
    expect(a.prevGate).toBe(0);
    expect(a.nextGate).toBe(Math.min(T3.xpRequired, T3b.xpRequired));
    expect(a.progress).toBe(0);
    const half = towerXpBar(pulse, Math.floor(T3.xpRequired / 2), 5);
    expect(half.progress).toBeCloseTo(Math.floor(T3.xpRequired / 2) / T3.xpRequired, 5);
    expect(half.earned).toBe(5);
    if (T3.xpRequired === T3b.xpRequired)
      expect(a.nextUnlocks.slice(0, 2)).toEqual([T3.name, T3b.name]); // + path C (P6-11)
    const past = towerXpBar(pulse, T4.xpRequired + 1e6, 0);
    expect(past).toMatchObject({ nextGate: null, progress: 1, nextUnlocks: [] });
  });

  it('towerXpText and xpLockText', () => {
    expect(
      towerXpText({
        xp: 40,
        earned: 40,
        prevGate: 0,
        nextGate: 300,
        progress: 0.13,
        nextUnlocks: ['A', 'B'],
      }),
    ).toEqual({
      label: 'Next unlock: A +1',
      bar: '40 / 300 XP',
    });
    expect(
      towerXpText({
        xp: 990,
        earned: 0,
        prevGate: 900,
        nextGate: null,
        progress: 1,
        nextUnlocks: [],
      }).label,
    ).toBe('All upgrades unlocked');
    expect(xpLockText(300, 180)).toBe('Needs 120 more XP');
    expect(xpLockText(300, 299.5)).toBe('Needs 1 more XP');
  });

  it('the mock port carries a tower XP bar (HUD builders can preview the widget)', () => {
    const m = createMockUiPort();
    const id = m.debugPlace('pulse-turret', 400, 300);
    m.selectTower(id);
    m.debugPops(id, 120);
    expect(m.getViewModel().selected!.xpBar).toMatchObject({ xp: 120, prevGate: 0 });
  });
});

describe('P5-56 SimUiPort', () => {
  it('shows the live bar, counts down the locked button, toasts the unlock and enables it', () => {
    const rates = { perPop: T3.xpRequired / 15, perCash: 0, maxPerMatch: 1_000_000 };
    const { port, tick } = makePort({
      unlockAll: false,
      playerLevel: 10,
      towerXp: {},
      xpRates: rates,
    });
    port.beginPlacement('pulse-turret');
    port.setGhost(1000, 265);
    port.confirmPlacement();
    tick();
    const id = port.world.towerList().at(-1)!.state.id;
    port.upgrade(id, 0);
    tick();
    port.upgrade(id, 0);
    tick();
    port.selectTower(id);
    port.update(16);
    let sel = port.getViewModel().selected!;
    expect(sel.xpBar).toMatchObject({ xp: 0, earned: 0, prevGate: 0 });
    expect(sel.paths[0].next).toMatchObject({
      lockReason: 'needsXp',
      lockDetail: `Needs ${T3.xpRequired} more XP`,
    });
    port.startOrFastForward();
    let guard = 0;
    while (port.world.towerXp('pulse-turret') < T3.xpRequired && guard++ < 60 * 120) tick();
    tick();
    const toasts = port.getViewModel().toasts.map((t) => t.text);
    expect(toasts).toContain(`${pulse.name}: ${T3.name} unlocked!`);
    sel = port.getViewModel().selected!;
    expect(sel.paths[0].next!.lockReason).toBeNull();
    expect(sel.xpBar!.xp).toBeGreaterThanOrEqual(T3.xpRequired);
  });

  it('"Unlock all": no bar', () => {
    const { port, tick } = makePort({ unlockAll: true, playerLevel: 1, towerXp: {} });
    port.beginPlacement('pulse-turret');
    port.setGhost(1000, 265);
    port.confirmPlacement();
    tick();
    port.selectTower(port.world.towerList().at(-1)!.state.id);
    port.update(16);
    expect(port.getViewModel().selected!.xpBar).toBeUndefined();
  });
});
