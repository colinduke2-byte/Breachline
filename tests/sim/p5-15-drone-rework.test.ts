/** P5-15: Drone Bay rework guard rails (cheaper, wider patrol, felt T1/T2, still capped). */
import { describe, expect, it } from 'vitest';
import { droneBay } from '@data/towers/drone';

const main = droneBay.base.behaviors?.[0] as unknown as {
  kind: string;
  count: number;
  patrolRadius: number;
  range: number;
  interval: number;
  airPriority: boolean;
};

describe('P5-15 Drone Bay rework', () => {
  const swarm = droneBay.paths[0].tiers;
  const ordnance = droneBay.paths[1].tiers;

  it('is cheaper to place than the G4 nerf ($850)', () => {
    expect(droneBay.cost).toBeLessThanOrEqual(700);
    expect(droneBay.cost).toBeGreaterThanOrEqual(600);
  });

  it('base drone patrols wider and sees further, and still prefers air', () => {
    expect(main.kind).toBe('drone');
    expect(main.patrolRadius).toBeGreaterThanOrEqual(120);
    expect(main.range).toBeGreaterThanOrEqual(160);
    expect(main.airPriority).toBe(true);
  });

  it('T1 Twin Drones doubles the drone count', () => {
    expect(swarm[0].patch.set?.['behaviors.main.count']).toBe(2);
  });

  it('Spectre Swarm stays capped at 3 drones (G4 cap; no return to the 6-drone swarm)', () => {
    expect(swarm[3].patch.set?.['behaviors.main.count']).toBe(3);
    expect(swarm[3].patch.set?.['behaviors.main.patrol']).toBe('hunt');
  });

  it('Path B keeps its anti-air and boss identity', () => {
    expect(
      ordnance[0].patch.set?.['behaviors.main.projectile.damage.vsBoss'],
    ).toBeGreaterThanOrEqual(3);
    expect(
      ordnance[1].patch.set?.['behaviors.main.projectile.damage.vsFlying'],
    ).toBeGreaterThanOrEqual(2);
  });

  it('keeps the original four tiers per path (P6-12 adds a T5 to each)', () => {
    expect(swarm.slice(0, 4)).toHaveLength(4);
    expect(ordnance.slice(0, 4)).toHaveLength(4);
    expect([4, 5]).toContain(swarm.length);
    expect([4, 5]).toContain(ordnance.length);
  });
});
