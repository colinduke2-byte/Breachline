/**
 * RBE (total layers inside a unit, children included). Derived from data, never authored.
 *   rbe(u) = hp(u) × (fortified ? 2 : 1) + Σ count × rbe(child)
 * `fortified` is not inherited, so children always use their unfortified RBE.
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
    let total = u.hp;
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
