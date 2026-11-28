/**
 * P3-02 additive events for audio/FX (docs/requests.md G2b-F2): `statusApplied` (new or stronger
 * applications only, never a refresh) and `projectileImpact` (every detonation of a projectile
 * with splash / sub-munitions, hit or lifetime expiry, even when nothing pops).
 */
import { describe, expect, it } from 'vitest';
import { collect, gun, placeAt, spawn } from './combat-helpers';
import { run } from './helpers';
import { internals } from '@sim/testing';
import { roundPhase, testTower } from './p2-01-helpers';
import { p3World } from './p3-02-helpers';

describe('statusApplied', () => {
  const freezer = (duration: number, slow?: number) =>
    testTower('freezer', [
      {
        kind: 'burst',
        id: 'main',
        interval: 0.5,
        range: 150,
        status:
          slow === undefined
            ? { status: 'freeze', duration }
            : { status: 'slow', duration, factor: slow },
        visualKey: 'fx-ring',
      },
    ]);

  it('fires once per unit on application, not on the refreshes that follow', () => {
    const w = p3World({ rules: { infiniteCash: true } }, (raw) => raw.towers!.push(freezer(3)));
    const t = placeAt(w, 'freezer', 300, 380);
    for (let i = 0; i < 3; i++) spawn(w, 'spark', 280 + i * 10);
    const ev = collect(w, 'statusApplied');
    roundPhase(w);
    run(w, 31); // two pulses (t = 0 and 0.5 s): the second only refreshes
    expect(ev).toHaveLength(3);
    expect(ev[0]).toMatchObject({ status: 'freeze', towerId: t, y: 450 });
  });

  it('a stronger status replacing a weaker one fires again; a weaker one does not', () => {
    const w = p3World({ rules: { infiniteCash: true } }, (raw) => {
      const weak = freezer(3, 0.8);
      weak.id = 'weak';
      const strong = freezer(3, 0.4);
      strong.id = 'strong';
      raw.towers!.push(weak, strong);
    });
    spawn(w, 'spark', 300);
    const ev = collect(w, 'statusApplied');
    placeAt(w, 'weak', 300, 380);
    roundPhase(w);
    run(w, 2);
    expect(ev).toHaveLength(1);
    placeAt(w, 'strong', 345, 380);
    run(w, 2);
    expect(ev.map((e) => e.status)).toEqual(['slow', 'slow']);
    placeAt(w, 'weak', 390, 380); // another weak one: refresh only
    run(w, 40);
    expect(ev).toHaveLength(2);
  });
});

describe('projectileImpact', () => {
  const missile = gun('boomer', (t) => {
    const b = t.base.behaviors![0]!;
    if (b.kind === 'projectile') {
      b.projectile.visualKey = 'proj-missile';
      b.projectile.lifetime = 0.5;
      b.projectile.splash = { radius: 40, pierce: 5 };
    }
  });

  it('one per direct hit at the unit, even when the hit pops nothing (immune)', () => {
    const w = p3World({ rules: { infiniteCash: true } }, (raw) => raw.towers!.push(missile));
    const t = placeAt(w, 'boomer', 300, 380);
    spawn(w, 'shell', 300); // 3 HP: the first hit pops nothing
    const ev = collect(w, 'projectileImpact');
    const pops = collect(w, 'layerPopped');
    let n = 0;
    while (ev.length === 0 && n++ < 120) w.tick();
    expect(pops).toEqual([]);
    expect(ev[0]).toMatchObject({ towerId: t, visual: 'proj-missile', expired: false, y: 450 });
  });

  it('an expiring shell detonates (expired: true); plain projectiles never emit', () => {
    const w = p3World({ rules: { infiniteCash: true } }, (raw) => raw.towers!.push(missile));
    const t = placeAt(w, 'boomer', 300, 380);
    placeAt(w, 'pulse-turret', 700, 380);
    const target = spawn(w, 'spark', 320);
    spawn(w, 'spark', 700);
    const fired = collect(w, 'projectileFired');
    const ev = collect(w, 'projectileImpact');
    let n = 0;
    while (!fired.some((f) => f.towerId === t) && n++ < 120) w.tick();
    // the missile's target vanishes mid-flight: the shell flies on and its lifetime runs out
    internals(w).hit(
      w.units.indexOf(target),
      {
        amount: 9,
        type: 'kinetic',
        bypassImmunity: [],
        vsBoss: 1,
        vsFlying: 1,
        ignoreFortified: false,
      },
      9,
      -1,
    );
    run(w, 60);
    expect(ev).toMatchObject([{ towerId: t, visual: 'proj-missile', expired: true }]);
  });
});
