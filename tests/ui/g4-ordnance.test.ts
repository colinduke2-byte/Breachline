/**
 * G4-fix-2 ordnance-5 ("Heavy Warheads"): the capstone was `mul damage 1.1`, which on the Missile
 * Battery's 1-damage hits mostly leaves a 0.1 chip on the next layer. It is now `mul pierce 1.1`
 * (research buffs stay within 10%, P3-21): pierce rounds half up, so each blast catches one more
 * unit (splash pierce 8 → 9, Shockwave 14 → 15; Cluster bomblets 4 and the direct hit 1 stay). A blast-radius buff is not expressible in research
 * (validate.ts: research towerBuff may not use pathMods), so pierce is the "bigger blast" lever.
 */
import { describe, expect, it } from 'vitest';
import { research } from '@data/research';
import { standardContent } from '@data/standard';
import { validateAll } from '@data/validate';
import { buffedDamage, buffedPierce } from '@sim/buffs';
import { createWorld } from '@sim/world';
import { placeAt, spawn } from '../sim/combat-helpers';
import { copy } from '../sim/helpers';
import { SPOTS } from '../sim/standard-harness';

const content = () => validateAll(copy(standardContent), { partial: true }).content!;

function world(withNode: boolean) {
  return createWorld(
    {
      content: content(),
      mapId: 'dustfall-mine',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
      research: withNode ? ['ordnance-5'] : [],
    },
    7,
  );
}

/** Layers popped by one Missile Battery's first blast into a pack of 20 Sparks (1 layer each). */
function firstBlastPops(withNode: boolean): number {
  const w = world(withNode);
  const id = placeAt(w, 'missile-battery', SPOTS[0].x, SPOTS[0].y);
  w.tick();
  let pops = 0;
  let first = -1;
  let t = 0;
  w.events.on('layerPopped', (e) => {
    if (e.towerId !== id) return;
    pops++;
    if (first < 0) first = t;
  });
  for (let k = 0; k < 20; k++) spawn(w, 'spark', 1000); // path distance 1000 is in range
  for (t = 0; t < 120; t++) {
    w.tick();
    if (first >= 0 && t > first + 2) break; // the one blast has resolved; no second shot yet
  }
  return pops;
}

describe('G4-fix-2 ordnance-5 Heavy Warheads', () => {
  const node = research.find((n) => n.id === 'ordnance-5')!;

  it('buffs Missile Battery pierce by 10% and leaves damage alone', () => {
    expect(node.effects).toMatchObject([
      {
        effect: 'towerBuff',
        selector: { scope: 'global', towerIds: ['missile-battery'] },
        buff: { stackKey: 'research-ordnance-5', add: {}, mul: { pierce: 1.1 } },
      },
    ]);
    expect(node.effects[0]).not.toHaveProperty('buff.mul.damage');
  });

  it('a researched battery gets the multiplier; blast pierce rounds up to more targets', () => {
    const w = world(true);
    const id = placeAt(w, 'missile-battery', SPOTS[0].x, SPOTS[0].y);
    w.tick();
    const b = w.getTower(id)!.buffs;
    expect(b.pierceMul).toBeCloseTo(1.1, 9);
    expect(buffedDamage(1, b)).toBe(1);
    // base splash 8, Shockwave 14, Cluster bomblets 4, direct hit 1
    expect([8, 14, 4, 1].map((p) => buffedPierce(p, b))).toEqual([9, 15, 4, 1]);
  });

  it('one blast pops one more unit with the node (direct hit 1 + splash 8 → 9)', () => {
    expect(firstBlastPops(false)).toBe(9);
    expect(firstBlastPops(true)).toBe(10);
  });
});
