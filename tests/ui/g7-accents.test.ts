/** G7 F10: one accent table; the views (by visualKey) and the HUD (by def id) agree. */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { TOWER_ACCENTS as SHARED } from '../../src/game/render/accents';
import { TOWER_ACCENT, towerAccent as viewAccent } from '../../src/game/render/towerStyle';
import { TOWER_ACCENTS, abilityAccent, abilityOwners, towerAccent } from '@game/ui/hud/accents';

describe('G7 F10 accents: one table', () => {
  it('the HUD re-exports the shared table itself', () => {
    expect(TOWER_ACCENTS).toBe(SHARED);
  });

  it('every tower and hero: view accent (visualKey) === HUD accent (def id)', () => {
    const defs = [...(standardContent.towers ?? []), ...(standardContent.heroes ?? [])];
    expect(defs.length).toBeGreaterThanOrEqual(15);
    for (const d of defs) {
      expect(SHARED[d.id], d.id).toBeDefined();
      expect(viewAccent(d.visualKey), d.id).toBe(towerAccent(d.id));
      expect(TOWER_ACCENT[d.visualKey], d.id).toBe(SHARED[d.id]);
    }
  });

  it('every ability slot uses its owner accent (heroes included)', () => {
    for (const [abilityId, o] of abilityOwners()) {
      expect(abilityAccent(abilityId), abilityId).toBe(SHARED[o.id]);
    }
  });
});
