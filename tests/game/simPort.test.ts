import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent } from '@game/matchContent';
import { SimUiPort, type UiSound } from '@game/ui/simPort';
import type { RuleModifiersInput } from '@data/schemas';
import { createWorld, type Unlocks } from '@sim/world';

const content = buildMatchContent(standardContent, { finalRound: 10 });
const SPOT = { x: 300, y: 265 };

function makePort(opts: { rules?: RuleModifiersInput; unlocks?: Partial<Unlocks> } = {}) {
  const sounds: UiSound[] = [];
  let seed = 1;
  let created = 0;
  const port = new SimUiPort({
    createWorld: () => {
      created++;
      return createWorld(
        {
          content,
          mapId: 'dustfall-mine',
          difficultyId: 'medium',
          ...(opts.rules ? { rules: opts.rules } : {}),
          ...(opts.unlocks ? { unlocks: opts.unlocks } : {}),
        },
        seed++,
      );
    },
    toastMs: 1000,
    softRefreshMs: 100,
    popsRefreshMs: 500,
    playSound: (s) => sounds.push(s),
  });
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) port.world.tick();
    port.afterTicks();
    port.update(16);
  };
  const place = (x = SPOT.x, y = SPOT.y): number => {
    port.beginPlacement('pulse-turret');
    port.setGhost(x, y);
    port.confirmPlacement();
    tick();
    return port.world.towerList().at(-1)!.state.id;
  };
  return { port, tick, place, sounds, created: () => created };
}

describe('SimUiPort view model', () => {
  it('starts from content: cash, lives, round 1/10, shop with price and hotkey', () => {
    const { port } = makePort();
    const vm = port.getViewModel();
    expect(vm).toMatchObject({ cash: 650, lives: 150, round: 1, finalRound: 10, phase: 'build' });
    // Shop grows as towers are added (Wave 2.1); assert Pulse is first with exact fields
    // and every entry has a unique sequential hotkey.
    // Hero cards (P3-30) have no hotkey, so only the tower cards are checked.
    const towers = vm.shop.filter((s) => s.hotkey !== undefined);
    expect(towers.map((s) => s.hotkey)).toEqual(towers.map((_, i) => String(i + 1)));
    expect(vm.shop.slice(0, 1)).toEqual([
      {
        defId: 'pulse-turret',
        name: 'Pulse Turret',
        iconKey: 'tower-pulse',
        cost: 200,
        affordable: true,
        locked: false,
        hotkey: '1',
      },
    ]);
  });

  it('placement: invalid ghost toasts the issue and stays placing; valid ghost places', () => {
    const { port, tick, sounds } = makePort();
    port.beginPlacement('pulse-turret');
    port.update(16);
    expect(port.getViewModel().placing).toBe('pulse-turret');
    port.setGhost(500, 150); // on the path
    expect(port.pendingPlacementValid()).toBe(false);
    port.confirmPlacement();
    port.update(16);
    expect(port.getViewModel().toasts.at(-1)?.text).toBe("Can't build on the path");
    expect(sounds).toContain('uiError');
    port.setGhost(SPOT.x, SPOT.y);
    expect(port.pendingPlacementValid()).toBe(true);
    port.confirmPlacement();
    tick();
    expect(port.world.towerList()).toHaveLength(1);
    expect(port.getViewModel()).toMatchObject({ placing: null, cash: 450 });
  });

  it('selected tower VM: badges, sell value (undo vs normal), deltas, targeting', () => {
    const { port, tick, place } = makePort();
    const id = place();
    port.selectTower(id);
    port.update(16);
    const sel = port.getViewModel().selected!;
    expect(sel).toMatchObject({
      towerId: id,
      name: 'Pulse Turret',
      damageType: 'kinetic',
      canHitCamo: false,
      canHitAir: true,
      canHitGround: true,
      sellValue: 200, // unused + same build phase = undo refund
      targeting: 'first',
      hasTargeting: true,
    });
    expect(sel.paths[0].next).toMatchObject({ name: 'Overclock', cost: 150, lockReason: null });
    expect(sel.paths[0].next!.deltas[0]).toMatchObject({ label: 'Fire interval' });
    expect(sel.paths[1].next!.deltas).toEqual([
      { label: 'Range', from: 160, to: 200, unit: 'px', higherIsBetter: true },
    ]);
    port.cycleTargeting();
    tick();
    expect(port.getViewModel().selected!.targeting).toBe('last');
    // After a round starts the undo window is gone: 70%.
    port.startOrFastForward();
    tick();
    expect(port.getViewModel().selected!.sellValue).toBe(140);
  });

  it('lock reasons: pathCapped, needsXp, maxed (null next)', () => {
    const rich = makePort({ rules: { infiniteCash: true } });
    const id = rich.place();
    for (const p of [0, 0, 0, 1, 1] as const) {
      rich.port.upgrade(id, p);
      rich.tick();
    }
    rich.port.selectTower(id);
    rich.port.update(16);
    let sel = rich.port.getViewModel().selected!;
    expect(sel.paths[0].owned).toBe(3);
    expect(sel.paths[1].next!.lockReason).toBe('pathCapped');
    // P6-11: 5-tier paths now (the standard Pulse Turret has T5)
    for (let i = 0; i < 2; i++) {
      rich.port.upgrade(id, 0);
      rich.tick();
    }
    sel = rich.port.getViewModel().selected!;
    expect(sel.paths[0]).toMatchObject({ owned: 5, nextTier: 5, next: null });

    const locked = makePort({
      rules: { infiniteCash: true },
      unlocks: { unlockAll: false, playerLevel: 1, towerXp: {} },
    });
    const t = locked.place();
    locked.port.upgrade(t, 0);
    locked.tick();
    locked.port.upgrade(t, 0);
    locked.tick();
    locked.port.selectTower(t);
    locked.port.update(16);
    expect(locked.port.getViewModel().selected!.paths[0].next).toMatchObject({
      lockReason: 'needsXp',
      lockDetail: 'Needs 250 more XP', // P5-56: remaining XP (Pulse T3 = 250)
    });
    locked.port.upgrade(t, 0);
    locked.port.update(16);
    expect(locked.port.getViewModel().toasts.at(-1)?.text).toBe('Needs 250 more XP');
  });

  it('upgrade without cash toasts "Not enough cash"', () => {
    const { port, place } = makePort();
    const id = place();
    place(950, 265);
    place(300, 500);
    port.upgrade(id, 0); // $50 left, costs $150
    port.update(16);
    expect(port.getViewModel().toasts.at(-1)).toMatchObject({
      text: 'Not enough cash',
      kind: 'error',
    });
  });

  it('start, then speed cycles 1 → 2 → 3 → 1; toasts expire', () => {
    const { port, tick } = makePort();
    port.startOrFastForward();
    tick();
    expect(port.getViewModel().phase).toBe('round');
    const speeds: number[] = [];
    for (let i = 0; i < 3; i++) {
      port.startOrFastForward();
      tick();
      speeds.push(port.getViewModel().speed);
    }
    expect(speeds).toEqual([2, 3, 1]);
    port.toast('hello');
    port.update(0);
    expect(port.getViewModel().toasts).toHaveLength(1);
    port.update(1001);
    expect(port.getViewModel().toasts).toHaveLength(0);
  });

  it('sell deselects and refunds', () => {
    const { port, tick, place } = makePort();
    const id = place();
    port.selectTower(id);
    port.sell(id);
    tick();
    expect(port.getViewModel()).toMatchObject({ selected: null, cash: 650 });
  });

  it('a loss produces the result, restart rebuilds the world and notifies', () => {
    const { port, tick, created } = makePort({ rules: { livesOverride: 1 } });
    const seen: unknown[] = [];
    port.onWorld((w) => seen.push(w));
    port.startOrFastForward();
    for (let i = 0; i < 60 * 120 && !port.world.isOver; i++) tick();
    const vm = port.getViewModel();
    expect(vm.phase).toBe('lost');
    expect(vm.result).toMatchObject({ won: false, roundReached: 1 });
    const before = port.world;
    port.restart();
    expect(created()).toBe(2);
    expect(port.world).not.toBe(before);
    expect(seen).toEqual([before, port.world]);
    expect(port.getViewModel()).toMatchObject({ phase: 'build', result: null, cash: 650 });
  });

  it('wins after the authored final round (rounds 1-10) with enough towers', () => {
    const { port, tick, place } = makePort({ rules: { infiniteCash: true } });
    for (const [x, y] of [
      [300, 265],
      [950, 265],
      [300, 495],
      [950, 495],
      [640, 700],
    ])
      place(x, y);
    port.setAutoStart(true);
    port.startOrFastForward();
    for (let i = 0; i < 60 * 60 * 20 && !port.world.isOver; i++) tick();
    expect(port.getViewModel().result).toMatchObject({ won: true, roundReached: 10 });
  });

  it('soft fields refresh at most every softRefreshMs', () => {
    const { port } = makePort();
    let n = 0;
    port.subscribe(() => n++);
    port.update(16); // nothing changed
    expect(n).toBe(0);
    port.toast('x');
    port.update(16);
    expect(n).toBe(1);
  });
});
