/**
 * RBE (total layers inside a unit, children included). Derived from data, never authored.
 *   rbe(u) = hp(u) × (fortified ? 2 : 1) + shieldRbe(u) + Σ count × rbe(child)
 * `fortified` is not inherited, so children always use their unfortified RBE.
 *
 * P5-00 conventions:
 *  - shield: a layer's `shield.hp` counts as round(hp × 0.5) layers (`shieldRbe`), half because a
 *    shield pops nothing and pays no cash, but it does soak damage and costs lives if it leaks.
 *  - spawnTrail: units a spawner (Hive Queen) spawns are NOT part of its RBE. They are new units
 *    that cost lives only if THEY leak (each with its own RBE), and they pay no pop cash.
 *  - phase / healAura add nothing (healing regrows layers already inside the unit's origin).
 */
import type { UnitDef } from './schemas';

export class RbeError extends Error {
  override name = 'RbeError';
}

/** RBE of every unit id, unfortified. Throws RbeError on a missing child or a cycle. */
export function computeRbe(units: readonly UnitDef[]): Map<string, number> {
  const byId = new Map(units.map((u) => [u.id, u]));
  const memo = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (id: string, chain: string[]): number => {
    const cached = memo.get(id);
    if (cached !== undefined) return cached;
    const u = byId.get(id);
    if (!u) throw new RbeError(`unknown unit "${id}" (via ${chain.join(' → ')})`);
    if (visiting.has(id)) throw new RbeError(`cycle: ${[...chain, id].join(' → ')}`);
    visiting.add(id);
    let total = u.hp + shieldRbe(u); // P5-00
    for (const c of u.children) total += c.count * visit(c.unit, [...chain, id]);
    visiting.delete(id);
    memo.set(id, total);
    return total;
  };
  for (const u of units) visit(u.id, []);
  return memo;
}

/** RBE of one unit with its own modifiers applied. */
export function unitRbe(
  rbe: ReadonlyMap<string, number>,
  unit: UnitDef,
  fortified: boolean,
): number {
  const base = rbe.get(unit.id);
  if (base === undefined) throw new RbeError(`unknown unit "${unit.id}"`);
  return fortified ? base + unit.hp : base;
}

/** P5-00: layers a layer's shield counts as in RBE: round(shield.hp × 0.5), 0 without a shield. */
export function shieldRbe(unit: Pick<UnitDef, 'shield'>): number {
  return unit.shield ? Math.round(unit.shield.hp * 0.5) : 0;
}
