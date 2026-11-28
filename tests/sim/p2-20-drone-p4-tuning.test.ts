/** P4-22: Drone Bay Hard-balance guard rails (numbers were tuned against the drone-air bot). */
import { describe, expect, it } from 'vitest';
import { droneBay } from '@data/towers/drone';
import { research } from '@data/research';

describe('P4-22 drone tuning', () => {
  const swarm = droneBay.paths[0].tiers;
  const ordnance = droneBay.paths[1].tiers;

  it('Spectre Swarm is capped at 4 drones and costs at least 8000', () => {
    const t4 = swarm[3];
    expect(t4.patch.set?.['behaviors.main.count']).toBe(3);
    expect(t4.cost).toBeGreaterThanOrEqual(8000);
  });

  it('Gunship fire-rate bonus stays modest', () => {
    expect(swarm[2].patch.mul?.['behaviors.main.interval']).toBeGreaterThanOrEqual(0.8);
  });

  it('stays the anti-air pick: Interceptor AI keeps x2 vs flying', () => {
    expect(ordnance[1].patch.set?.['behaviors.main.projectile.damage.vsFlying']).toBe(2);
  });

  it('Quick Bays research gives at most +3% drone rate', () => {
    const node = research.find((n) => n.id === 'ordnance-3');
    const e = node?.effects[0];
    expect(e && e.effect === 'towerBuff' ? e.buff.mul?.rate : undefined).toBeLessThanOrEqual(1.03);
  });
});
