/** P5-61: the "New threats" help page is correct against the real content. */
import { describe, expect, it } from 'vitest';
import { standardContent } from '../../src/data/standard';
import { buildHelpPages } from '../../src/game/ui/help/helpPages';
import { HELP_TEXT } from '../../src/game/ui/help/helpContent';

// P5-58: the mechanics are split over 'mechanics' (units) and 'mechanics-towers'
const text = buildHelpPages()
  .filter((p) => p.id.startsWith('mechanics'))
  .flatMap((p) => p.blocks)
  .flatMap((b) => (b.kind === 'text' || b.kind === 'heading' ? [b.text] : []))
  .join('\n');

describe('P5-61 help: new threats', () => {
  it('every mechanic references a unit or tower that exists', () => {
    const unitIds = new Set((standardContent.units ?? []).map((u) => u.id));
    const towerIds = new Set((standardContent.towers ?? []).map((t) => t.id));
    const m = HELP_TEXT.mechanics;
    for (const e of [m.shields, m.phasing, m.healers, m.burrowers, m.hive])
      expect(unitIds.has(e.unitId)).toBe(true);
    for (const e of [m.gravity, m.radar, m.inferno]) expect(towerIds.has(e.towerId)).toBe(true);
  });

  it('names all 5 new units and the 3 new towers from the real data', () => {
    for (const n of [
      'Aegis',
      'Phantom',
      'Mender',
      'Burrower',
      'Hive Queen',
      'Gravity Well',
      'Radar Array',
      'Inferno Projector',
    ])
      expect(text).toContain(n);
  });

  it('the Hive Queen entry matches her data: a boss with a spawn trail', () => {
    const q = (standardContent.units ?? []).find((u) => u.id === 'hive-queen')!;
    expect(q.boss).toBe(true);
    expect(q.spawnTrail?.unit).toBe('swarmer');
    expect(text).toContain('lays Swarmers');
  });

  it('Mender and Burrower claims match their data', () => {
    const u = (id: string) => (standardContent.units ?? []).find((x) => x.id === id)!;
    expect(u('mender').healAura).toBeDefined();
    expect(u('burrower').phase).toMatchObject({ mode: 'segments' });
    expect((u('burrower').phase as { ranges: unknown[] }).ranges).toHaveLength(3); // "three times"
  });
});
