/**
 * Upgrade stat deltas for the tower panel ("Fire interval 0.95s → 0.76s"). Pure: compares the
 * current effective loadout with the next tier's (both resolved by the sim's content compiler,
 * `CompiledTower.loadouts[tierIndex(tiers)]`), so the numbers always match what the sim runs.
 * Unit-tested in tests/game/statDeltas.test.ts.
 *
 * Covered: range, and for each projectile behavior present in both loadouts: fire interval,
 * shots per volley, pierce, damage. Unchanged stats are omitted. With more than one projectile
 * behavior, labels are prefixed with the behavior id.
 * P2-02: `drone` behaviors (drones, fire interval, pierce, damage, drone range) and `economy`
 * behaviors (income per round in $, round bonus in $, vault capacity in $, interest in %).
 */
import type { BehaviorDef, TowerLoadout } from '@data/schemas';
import type { StatDeltaVM } from './port';

type ProjectileBehavior = Extract<BehaviorDef, { kind: 'projectile' }>;

function projectiles(l: TowerLoadout): ProjectileBehavior[] {
  return l.behaviors.filter((b): b is ProjectileBehavior => b.kind === 'projectile');
}

export function statDeltas(cur: TowerLoadout, next: TowerLoadout): StatDeltaVM[] {
  const out: StatDeltaVM[] = [];
  const push = (
    label: string,
    from: number,
    to: number,
    unit: StatDeltaVM['unit'],
    higherIsBetter: boolean,
  ): void => {
    if (from !== to) out.push({ label, from, to, unit, higherIsBetter });
  };

  push('Range', cur.range, next.range, 'px', true);

  const nextList = projectiles(next);
  const curList = projectiles(cur);
  const prefix = nextList.length > 1;
  for (const nb of nextList) {
    const cb = curList.find((b) => b.id === nb.id);
    if (!cb) continue;
    const p = prefix ? `${nb.id} ` : '';
    const cap = (s: string): string => (prefix ? s.toLowerCase() : s);
    if (nb.range !== undefined || cb.range !== undefined) {
      push(`${p}${cap('Range')}`, cb.range ?? cur.range, nb.range ?? next.range, 'px', true);
    }
    push(`${p}${cap('Fire interval')}`, cb.interval, nb.interval, 's', false);
    push(`${p}${cap('Shots')}`, cb.count, nb.count, '', true);
    push(`${p}${cap('Pierce')}`, cb.projectile.pierce, nb.projectile.pierce, '', true);
    push(
      `${p}${cap('Damage')}`,
      cb.projectile.damage.amount,
      nb.projectile.damage.amount,
      '',
      true,
    );
  }
  // P2-02: drones and economy (matched by behavior id and kind)
  for (const nb of next.behaviors) {
    const cb = cur.behaviors.find((b) => b.id === nb.id && b.kind === nb.kind);
    if (!cb) continue;
    if (nb.kind === 'drone' && cb.kind === 'drone') {
      push('Drones', cb.count, nb.count, '', true);
      push('Drone fire interval', cb.interval, nb.interval, 's', false);
      push('Drone range', cb.range, nb.range, 'px', true);
      push('Pierce', cb.projectile.pierce, nb.projectile.pierce, '', true);
      push('Damage', cb.projectile.damage.amount, nb.projectile.damage.amount, '', true);
    } else if (nb.kind === 'economy' && cb.kind === 'economy') {
      push('Income per round', cb.amount * cb.payouts, nb.amount * nb.payouts, '$', true);
      push('Round bonus', cb.roundEndBonus, nb.roundEndBonus, '$', true);
      push('Vault size', cb.vault?.capacity ?? 0, nb.vault?.capacity ?? 0, '$', true);
      const pct = (v: number | undefined): number => Math.round((v ?? 0) * 1000) / 10;
      push('Interest', pct(cb.vault?.interest), pct(nb.vault?.interest), '%', true);
    }
  }
  return out;
}
