/**
 * P2-01 (CARRYOVER-G1): point-targeted abilities through the UI port (pick-a-point mode reusing
 * the placement flow), and Storm Gatling end to end on the real Pulse Turret data (no more
 * "Coming soon").
 */
import { describe, expect, it } from 'vitest';
import { exampleContentP2 } from '@data/examples';
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import { buildMatchContent } from '@game/matchContent';
import { SimUiPort } from '@game/ui/simPort';
import { createWorld, type World } from '@sim/world';

function portOver(make: () => World) {
  const port = new SimUiPort({
    createWorld: make,
    toastMs: 1000,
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

describe('point-targeted abilities through the port', () => {
  const c = loadContent(JSON.parse(JSON.stringify(exampleContentP2)), { partial: true });
  const make = () =>
    createWorld(
      {
        content: c,
        mapId: 'example-outpost',
        difficultyId: 'medium',
        rules: { infiniteCash: true },
      },
      1,
    );

  it('beginAbilityTarget → aiming VM + ghost; confirm fires useAbility with the point', () => {
    const { port, tick } = portOver(make);
    port.beginPlacement('ability-example');
    port.setGhost(300, 300);
    port.confirmPlacement();
    tick();
    const id = port.world.towerList()[0]!.state.id;
    const used: { hasPoint: boolean; x: number; y: number }[] = [];
    port.world.events.on('abilityUsed', (e) => used.push({ ...e }));
    const ab = port.getViewModel().abilities.find((a) => a.abilityId === 'orbital')!;
    expect(ab.needsPoint).toBe(true);
    port.beginAbilityTarget(id, 'orbital');
    tick();
    expect(port.getViewModel().aiming).toMatchObject({
      towerId: id,
      abilityId: 'orbital',
      radius: 80,
    });
    expect(port.pendingPlacementValid()).toBe(false); // no point yet
    port.setGhost(500, 420);
    expect(port.ghost()).toEqual({ x: 500, y: 420 });
    expect(port.pendingPlacementValid()).toBe(true);
    port.confirmPlacement();
    tick();
    expect(used).toEqual([expect.objectContaining({ hasPoint: true, x: 500, y: 420 })]);
    expect(port.getViewModel().aiming).toBeNull();
  });

  it('cancelPlacement leaves aiming mode without using the ability', () => {
    const { port, tick } = portOver(make);
    port.beginPlacement('ability-example');
    port.setGhost(300, 300);
    port.confirmPlacement();
    tick();
    const id = port.world.towerList()[0]!.state.id;
    port.beginAbilityTarget(id, 'orbital');
    port.setGhost(400, 400);
    port.cancelPlacement();
    tick();
    expect(port.getViewModel().aiming).toBeNull();
    expect(port.world.getTower(id)!.state.abilityCooldowns.every((v) => v === 0)).toBe(true);
  });
});

describe('Storm Gatling end to end on the real Pulse Turret', () => {
  it('the ability is accepted and buffs the tower (no "Coming soon")', () => {
    const content = buildMatchContent(standardContent, { finalRound: 'authored' });
    const { port, tick } = portOver(() =>
      createWorld(
        {
          content,
          mapId: 'dustfall-mine',
          difficultyId: 'medium',
          rules: { infiniteCash: true },
        },
        1,
      ),
    );
    port.beginPlacement('pulse-turret');
    port.setGhost(300, 265);
    port.confirmPlacement();
    tick();
    const id = port.world.towerList()[0]!.state.id;
    for (let i = 0; i < 4; i++) {
      port.upgrade(id, 0);
      tick();
    }
    port.useAbility(id, 'storm');
    tick();
    expect(port.getViewModel().toasts.map((t) => t.text)).not.toContain('Coming soon');
    expect(port.world.getTower(id)!.buffs.rateMul).toBe(3);
  });
});
