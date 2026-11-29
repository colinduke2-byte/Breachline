/**
 * Bestiary view models (P5-65): every unit (sprite, layers, children, immunities, speed) and every
 * tower (role, upgrade names), straight from the content data, so wave-5 additions appear on their
 * own. Units the player has not met (`seen` list in the extras) are silhouettes: no name, no stats.
 */
import { computeRbe } from '@data/rbe';
import type { UnitDef } from '@data/schemas';

export const UNKNOWN_NAME = '???';

export interface UnitEntry {
  id: string;
  /** Real name, or '???' while unseen. */
  name: string;
  spriteKey: string;
  seen: boolean;
  boss: boolean;
  /** Total layers including children (RBE); 0 while unseen. */
  layers: number;
  /** HP of the outer layer. */
  hp: number;
  speed: number;
  immunities: string[];
  /** "2 x Drone" lines; child names are hidden while that child is unseen. */
  children: string[];
  /** Short traits: "Energy shield 8", "Phases", "Heals nearby units", ... */
  traits: string[];
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** One-line trait texts of a unit def (all numbers come from the def). */
export function unitTraits(u: UnitDef): string[] {
  const t: string[] = [];
  if (u.boss) t.push('Boss');
  if (u.fortifiable && !u.boss) t.push('Can be fortified');
  if (u.shield) t.push(`Energy shield (${u.shield.hp} HP)`);
  if (u.phase)
    t.push(u.phase.mode === 'timed' ? 'Phases in and out' : 'Burrows underground in stretches');
  if (u.healAura) t.push(`Heals ${u.healAura.layers} layer every ${u.healAura.interval}s nearby`);
  if (u.spawnTrail) t.push(`Spawns ${u.spawnTrail.count} units every ${u.spawnTrail.interval}s`);
  return t;
}

/** Entries for every unit in content order. `seen` = unit ids met so far. */
export function unitEntries(units: readonly UnitDef[], seen: ReadonlySet<string>): UnitEntry[] {
  const rbe = computeRbe(units);
  const byId = new Map(units.map((u) => [u.id, u]));
  return units.map((u): UnitEntry => {
    const known = seen.has(u.id);
    return {
      id: u.id,
      name: known ? u.name : UNKNOWN_NAME,
      spriteKey: u.visualKey,
      seen: known,
      boss: u.boss,
      layers: known ? (rbe.get(u.id) ?? 0) : 0,
      hp: known ? u.hp : 0,
      speed: known ? u.speed : 0,
      immunities: known ? u.immunities.map(cap) : [],
      children: known
        ? u.children.map((c) => {
            const child = byId.get(c.unit);
            const nm = child && seen.has(child.id) ? child.name : UNKNOWN_NAME;
            return `${c.count} x ${nm}`;
          })
        : [],
      traits: known ? unitTraits(u) : [],
    };
  });
}

/** "Speed 1.3x" with a word: Slow / Normal / Fast / Very fast (relative to 1.0 = base). */
export function speedLabel(speed: number): string {
  const word = speed < 0.9 ? 'Slow' : speed < 1.2 ? 'Normal' : speed < 1.8 ? 'Fast' : 'Very fast';
  return `${word} (${speed.toFixed(2).replace(/\.?0+$/, '')}x)`;
}

export interface TowerLikeFull {
  id: string;
  name: string;
  flavor: string;
  category: string;
  cost: number;
  visualKey: string;
  paths: readonly { name: string; tiers: readonly { name: string }[] }[];
}

export interface TowerEntry {
  id: string;
  name: string;
  iconKey: string;
  role: string;
  flavor: string;
  cost: number;
  /** Per path: the path name and its four tier names. */
  paths: { name: string; tiers: string[] }[];
}

const ROLE: Record<string, string> = {
  attack: 'Attack tower',
  support: 'Support tower',
  economy: 'Economy tower',
};

export function towerEntries(towers: readonly TowerLikeFull[]): TowerEntry[] {
  return towers.map((t) => ({
    id: t.id,
    name: t.name,
    iconKey: t.visualKey,
    role: ROLE[t.category] ?? cap(t.category),
    flavor: t.flavor,
    cost: t.cost,
    paths: t.paths.map((p) => ({ name: p.name, tiers: p.tiers.map((x) => x.name) })),
  }));
}

/** Items on page `page` (0-based) and the page count (at least 1). Page is clamped. */
export function paginate<T>(
  items: readonly T[],
  page: number,
  size: number,
): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const p = Math.min(Math.max(0, page), pages - 1);
  return { items: items.slice(p * size, p * size + size), page: p, pages };
}

/** "Met 12 of 19" */
export const seenSummary = (entries: readonly UnitEntry[]): string =>
  `Met ${entries.filter((e) => e.seen).length} of ${entries.length}`;
