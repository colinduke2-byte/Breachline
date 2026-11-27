/**
 * G1 review fixes on the game side (docs/reviews/G1.md):
 *   F5  the leak flash plays at the exit of the lane the unit leaked from (`unitLeaked` x/y/lane)
 *   F6  `SelectedTowerVM.targetingModes` from the tower data; the HUD cycles through it
 */
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { standardContent } from '@data/standard';
import { buildMatchContent } from '@game/matchContent';
import { SimUiPort } from '@game/ui/simPort';
import { createMockUiPort } from '@game/ui/mockPort';
import { nextTargetingMode } from '@game/ui/hud/format';
import { Effects } from '@game/views/Effects';
import { FEEL } from '@game/config';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';

const content = buildMatchContent(standardContent, { finalRound: 'authored' });
const newWorld = (seed = 1): World =>
  createWorld({ content, mapId: 'dustfall-mine', difficultyId: 'medium' }, seed);

describe('F6: targetingModes on the selected tower', () => {
  it('the adapter copies the tower def’s targetingModes (data order)', () => {
    const port = new SimUiPort({
      createWorld: () => newWorld(),
      toastMs: 1000,
      softRefreshMs: 100,
      popsRefreshMs: 500,
      playSound: () => {},
    });
    port.beginPlacement('pulse-turret');
    port.setGhost(300, 265);
    port.confirmPlacement();
    port.world.tick();
    port.afterTicks();
    const id = port.world.towerList().at(-1)!.state.id;
    port.selectTower(id);
    port.update(16);
    const sel = port.getViewModel().selected!;
    const def = port.world.content.towers.get('pulse-turret')!.def;
    expect(def.targetingModes.length).toBeGreaterThan(0);
    expect(sel.targetingModes).toEqual(def.targetingModes);
    expect(sel.hasTargeting).toBe(def.targetingModes.length > 0);
  });

  it('the mock port carries the field too', () => {
    const mock = createMockUiPort();
    const id = mock.debugPlace('pulse-turret', 300, 265);
    mock.selectTower(id);
    mock.update(16);
    expect(mock.getViewModel().selected!.targetingModes).toEqual([
      'first',
      'last',
      'strong',
      'close',
    ]);
  });

  it('nextTargetingMode cycles within the allowed list only', () => {
    expect(nextTargetingMode(['first', 'last', 'strong', 'close'], 'first')).toBe('last');
    expect(nextTargetingMode(['first', 'strong'], 'strong')).toBe('first');
    expect(nextTargetingMode(['first', 'strong'], 'first')).toBe('strong');
    expect(nextTargetingMode(['strong', 'close'], 'first')).toBe('strong'); // not in list
    expect(nextTargetingMode([], 'close')).toBe('close');
  });
});

/** Minimal Phaser stand-in: records leak circles drawn per frame. */
function fakeScene() {
  const circles: [number, number][] = [];
  const chain = (): Record<string, (...a: unknown[]) => unknown> => {
    const o: Record<string, (...a: unknown[]) => unknown> = {};
    for (const k of ['setDepth', 'setVisible', 'setTexture', 'setPosition', 'setRotation']) {
      o[k] = () => o;
    }
    for (const k of ['setDisplaySize', 'setAlpha', 'destroy']) o[k] = () => o;
    return o;
  };
  const gfx: Record<string, (...a: unknown[]) => unknown> = {
    setDepth: () => gfx,
    destroy: () => gfx,
    clear: () => {
      circles.length = 0;
      return gfx;
    },
    fillStyle: () => gfx,
    fillCircle: (x: unknown, y: unknown) => {
      circles.push([x as number, y as number]);
      return gfx;
    },
  };
  const scene = {
    add: { image: () => chain(), graphics: () => gfx },
    textures: { exists: () => false },
    cameras: { main: { shake: () => {} } },
  };
  return { scene: scene as unknown as Phaser.Scene, circles };
}

describe('F5: the leak flash plays only at the exit the unit leaked from', () => {
  it('a leak on one lane pulses that lane’s exit, not every ground exit', () => {
    const w = newWorld();
    const lanes = w.content.lanes;
    const ground = lanes.filter((l) => l.kind === 'ground');
    const { scene, circles } = fakeScene();
    const fx = new Effects(scene, false);
    fx.setWorld(w);
    fx.update(1000);
    const lane = ground.at(-1)!;
    const li = lanes.indexOf(lane);
    w.enqueue({ type: 'startRound' });
    w.tick();
    internals(w).spawn('spark', lane.length - 0.5, [], li);
    for (let i = 0; i < 5; i++) w.tick();
    fx.update(1000 + FEEL.leakMs / 2);
    expect(circles).toEqual([[lane.xs[lane.segments], lane.ys[lane.segments]]]);
    fx.update(1000 + FEEL.leakMs * 2);
    expect(circles).toEqual([]); // cleared after the pulse
    fx.destroy();
  });
});
