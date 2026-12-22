/** 1.4.1 review fixes in the UI port: Freeplay round label, Camo badge from buffs, resumed pops. */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent } from '@game/matchContent';
import { upgradeHotkeyPath } from '@game/ui/hud/shopLayout';
import { SimUiPort } from '@game/ui/simPort';
import { createWorld, type World } from '@sim/world';

const content = buildMatchContent(standardContent, { finalRound: 2 });
const make = (mode: 'standard' | 'sandbox' = 'standard'): World =>
  createWorld(
    {
      content,
      mapId: 'dustfall-mine',
      difficultyId: 'easy',
      mode,
      unlocks: { unlockAll: true },
      rules: { infiniteCash: true, infiniteLives: true },
    },
    7,
  );
const portOf = (createWorld: () => World): SimUiPort =>
  new SimUiPort({ createWorld, toastMs: 1000, softRefreshMs: 100, popsRefreshMs: 100 });

function clearRound(w: World): void {
  w.enqueue({ type: 'startRound' });
  w.tick();
  for (let i = 0; i < 60_000 && w.state.phase === 'round'; i++) w.tick();
}

describe('1.4.1 port fixes', () => {
  it('between Freeplay rounds the label shows the next round, not the final one', () => {
    const w = make();
    const port = portOf(() => w);
    clearRound(w);
    clearRound(w);
    port.update(200);
    expect(port.getViewModel()).toMatchObject({ phase: 'won', round: 2 });
    port.continueFreeplay();
    w.tick();
    port.update(200);
    expect(port.getViewModel()).toMatchObject({ phase: 'build', round: 3 });
    clearRound(w);
    port.update(200);
    expect(port.getViewModel()).toMatchObject({ phase: 'build', round: 4 });
  });

  it('a tower that gets camo sight from a buff shows it can hit camo', () => {
    const w = make();
    const port = portOf(() => w);
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 265 });
    w.tick();
    const t = w.towerList()[0]!;
    port.selectTower(t.state.id);
    port.update(200);
    expect(port.getViewModel().selected?.canHitCamo).toBe(false);
    (t.buffs as { grantCamo: boolean }).grantCamo = true; // as a Command Relay aura would
    port.toast('refresh');
    port.update(200);
    expect(port.getViewModel().selected?.canHitCamo).toBe(true);
  });

  it('a resumed match keeps the pops made before the save; a restart starts at 0', () => {
    const w = make();
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 265 });
    w.tick();
    clearRound(w);
    const before = w.towerList()[0]!.state.pops;
    expect(before).toBeGreaterThan(0);
    const resumed = make();
    resumed.restore(w.snapshot());
    const worlds = [resumed, make()];
    const port = portOf(() => worlds.shift()!);
    const pops = (): number => (port as unknown as { totalPops: number }).totalPops;
    expect(pops()).toBe(before);
    port.restart();
    expect(pops()).toBe(0);
  });

  it(', . and / buy from paths A, B and C', () => {
    expect([',', '.', '/', 'x'].map(upgradeHotkeyPath)).toEqual([0, 1, 2, null]);
  });
});
