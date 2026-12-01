import { describe, expect, it } from 'vitest';
import { manifestKeys } from '../../src/game/assets/manifest';
import { DIORAMA } from '../../src/game/scenes/menuDioramaConfig';
import { MATCH_END_FX } from '../../src/game/ui/matchEnd/matchEndFxConfig';
import { GAME_WIDTH } from '../../src/game/layout';

describe('P7-21 menu diorama config', () => {
  it('stays within the 60-sprite budget (towers x2 + pools + star layers + planets)', () => {
    const p = DIORAMA.pool;
    const total =
      DIORAMA.towers.length * 2 +
      p.units +
      p.projectiles +
      p.bits +
      p.flashes +
      2 +
      DIORAMA.planets.length;
    expect(total).toBeLessThanOrEqual(60);
  });

  it('uses only atlas art that exists', () => {
    const keys = new Set(manifestKeys);
    for (const t of DIORAMA.towers) {
      expect(keys.has(t.base)).toBe(true);
      expect(keys.has(t.head)).toBe(true);
      expect(keys.has(t.proj)).toBe(true);
    }
    for (const u of DIORAMA.units) expect(keys.has(u.key)).toBe(true);
  });

  it('keeps towers out of the button column (x 580..1264) and on screen', () => {
    for (const t of DIORAMA.towers) {
      const clear = t.x + DIORAMA.towerSize / 2 < 580 || t.x - DIORAMA.towerSize / 2 > 1264;
      expect(clear).toBe(true);
      expect(t.x).toBeGreaterThan(0);
      expect(t.x).toBeLessThan(GAME_WIDTH);
    }
  });

  it('spawn order only references defined unit kinds', () => {
    for (const i of DIORAMA.spawnOrder) expect(i).toBeLessThan(DIORAMA.units.length);
  });
});

describe('P7-21 match-end fx config', () => {
  it('has confetti colours, a pool, and stars that fit inside the 1040 px panel', () => {
    expect(MATCH_END_FX.confettiColors.length).toBeGreaterThan(5);
    expect(MATCH_END_FX.confettiPool).toBeLessThanOrEqual(60);
    expect(MATCH_END_FX.confettiLowPool).toBe(0);
    for (const dx of MATCH_END_FX.stars.dx) expect(dx + MATCH_END_FX.stars.size).toBeLessThan(520);
    expect(MATCH_END_FX.base.dx + MATCH_END_FX.base.size).toBeLessThan(520);
  });
});
