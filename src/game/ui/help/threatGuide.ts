/**
 * Threat guide (P4-25): everything the "How to play" panel says about damage types, immunities,
 * camo detection and flying is DERIVED from the content data here, so it stays correct after
 * tuning. Pure: no Phaser, no DOM (unit-tested in tests/ui/p4-25-help.test.ts).
 */
import { DAMAGE_TYPES, HeroDefSchema, TowerDefSchema, UnitDefSchema } from '@data/schemas';
import type {
  DamageType,
  HeroDefInput,
  TowerDef,
  TowerDefInput,
  TowerLoadout,
  UnitDef,
  UnitDefInput,
} from '@data/schemas';
import { resolveLoadout } from '@data/patch';

export interface GuideContent {
  towers: readonly TowerDefInput[];
  heroes: readonly HeroDefInput[];
  units: readonly UnitDefInput[];
}

/** One tower (or hero) that can do a thing, and from which tier on. */
export interface TowerSource {
  /** Display name, e.g. "Rail Sniper". */
  tower: string;
  /** `null` = from the start; otherwise the tier, e.g. "A2 Thermal Scope". */
  tier: string | null;
  hero: boolean;
}

export interface ImmuneUnit {
  id: string;
  name: string;
  immune: readonly DamageType[];
}

export interface ThreatGuide {
  damageTypes: readonly DamageType[];
  /** Units with at least one immunity, in roster order. */
  immuneUnits: readonly ImmuneUnit[];
  /** Per immune unit id: towers that hit it from the start, and upgrades that unlock it. */
  counters: Record<string, { base: TowerSource[]; upgrades: TowerSource[] }>;
  /** Per damage type: towers dealing it (base, or from an upgrade). */
  dealers: Record<DamageType, TowerSource[]>;
  /** Towers/heroes with their own camo detection. */
  camoDetectors: TowerSource[];
  /** Towers/heroes whose aura gives nearby towers camo detection. */
  camoAuras: TowerSource[];
  /** Every non-economy tower with a weapon, in roster order. */
  attackTowers: string[];
  /** Attack towers that can hit flying units (`targets` is `air` or `both`). */
  antiAir: string[];
  /** Attack towers that are ground-only. */
  groundOnly: string[];
  /** Boss units: name and hit points of the outer layer. */
  bosses: { name: string; hp: number }[];
}

const TIER_LETTER = ['A', 'B', 'C'] as const; // P6-00: path C

/** Every damage type found in a loadout (`{ amount, type }` specs, at any depth). */
function damageTypesIn(l: TowerLoadout): Set<DamageType> {
  const out = new Set<DamageType>();
  walk(l, (key, v, parent) => {
    if (
      key === 'type' &&
      typeof v === 'string' &&
      (DAMAGE_TYPES as readonly string[]).includes(v) &&
      parent &&
      'amount' in parent
    ) {
      out.add(v as DamageType);
    }
  });
  return out;
}

/** Immunities a loadout can ignore: `bypassImmunity` lists, `removeImmunity` lists, Glacier Core. */
function bypassesIn(l: TowerLoadout): Set<DamageType> {
  const out = new Set<DamageType>();
  walk(l, (key, v, parent) => {
    if ((key === 'bypassImmunity' || key === 'removeImmunity') && Array.isArray(v)) {
      for (const t of v)
        if ((DAMAGE_TYPES as readonly string[]).includes(t)) out.add(t as DamageType);
    } else if (key === 'bypassImmunity' && v === true && parent?.['status'] === 'freeze') {
      out.add('cryo'); // a freeze that also works on cryo-immune units
    }
  });
  return out;
}

function walk(
  node: unknown,
  fn: (key: string, value: unknown, parent: Record<string, unknown> | null) => void,
  parent: Record<string, unknown> | null = null,
): void {
  if (Array.isArray(node)) {
    for (const n of node) walk(n, fn, parent);
  } else if (node && typeof node === 'object') {
    const obj = node as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      fn(k, v, obj);
      walk(v, fn, obj);
    }
  }
}

const grantsCamo = (l: TowerLoadout): boolean =>
  l.behaviors.some((b) => b.kind === 'aura' && b.buff.grantCamo);

interface Stage {
  /** `null` = the base loadout. */
  tier: string | null;
  loadout: TowerLoadout;
  /** Upgrade path index of this stage (-1 for the base loadout). P6-12: paths can be 4 or 5 tiers. */
  path: number;
}

/**
 * The base loadout, then every upgrade tier of each path applied alone (A1..A4, B1..B4; P6-00:
 * any path count and tier count, e.g. A1..A5, B1..B5, C1..C5).
 */
function stages(def: TowerDef): Stage[] {
  const zero = def.paths.map(() => 0);
  const out: Stage[] = [{ tier: null, loadout: resolveLoadout(def, zero), path: -1 }];
  for (let p = 0; p < def.paths.length; p++) {
    const path = def.paths[p]!;
    for (let t = 1; t <= path.tiers.length; t++) {
      const tiers = zero.slice();
      tiers[p] = t;
      const name = path.tiers[t - 1]!.name;
      out.push({
        tier: `${TIER_LETTER[p]}${t} ${name}`,
        loadout: resolveLoadout(def, tiers),
        path: p,
      });
    }
  }
  return out;
}

/** The first stage of each path (and the base) at which `has` turns true. */
function firstSources(
  name: string,
  hero: boolean,
  st: readonly Stage[],
  has: (l: TowerLoadout) => boolean,
): TowerSource[] {
  const base = st[0]!;
  if (has(base.loadout)) return [{ tower: name, tier: null, hero }];
  const out: TowerSource[] = [];
  const paths = Math.max(...st.map((s) => s.path)) + 1; // P6-12: was a hardcoded 2 paths x 4 tiers
  for (let p = 0; p < paths; p++) {
    const hit = st.find((s) => s.path === p && has(s.loadout));
    if (hit) out.push({ tower: name, tier: hit.tier, hero });
  }
  return out;
}

export function buildThreatGuide(content: GuideContent): ThreatGuide {
  const towers = content.towers.map((t) => TowerDefSchema.parse(t));
  const heroes = content.heroes.map((h) => HeroDefSchema.parse(h));
  const units: UnitDef[] = content.units.map((u) => UnitDefSchema.parse(u));

  const immuneUnits: ImmuneUnit[] = units
    .filter((u) => u.immunities.length > 0)
    .map((u) => ({ id: u.id, name: u.name, immune: u.immunities }));

  const dealers = Object.fromEntries(DAMAGE_TYPES.map((t) => [t, [] as TowerSource[]])) as Record<
    DamageType,
    TowerSource[]
  >;
  const counters: ThreatGuide['counters'] = {};
  for (const iu of immuneUnits) counters[iu.id] = { base: [], upgrades: [] };
  const camoDetectors: TowerSource[] = [];
  const camoAuras: TowerSource[] = [];
  const attackTowers: string[] = [];
  const antiAir: string[] = [];
  const groundOnly: string[] = [];

  for (const def of towers) {
    const st = stages(def);
    const base = st[0]!.loadout;
    const attack = def.category !== 'economy' && base.behaviors.length > 0;
    for (const type of DAMAGE_TYPES) {
      dealers[type].push(...firstSources(def.name, false, st, (l) => damageTypesIn(l).has(type)));
    }
    for (const iu of immuneUnits) {
      const hitsAtBase = [...damageTypesIn(base)].some((t) => !iu.immune.includes(t));
      const target = counters[iu.id]!;
      if (hitsAtBase && attack) {
        target.base.push({ tower: def.name, tier: null, hero: false });
        continue;
      }
      // An upgrade that adds a type the unit is not immune to, or bypasses its immunity.
      target.upgrades.push(
        ...firstSources(def.name, false, st, (l) => {
          const types = damageTypesIn(l);
          const bypass = bypassesIn(l);
          return (
            iu.immune.every((i) => bypass.has(i) || !types.has(i)) &&
            [...types].some((t) => !iu.immune.includes(t) || bypass.has(t))
          );
        }),
      );
    }
    camoDetectors.push(...firstSources(def.name, false, st, (l) => l.camoDetection));
    camoAuras.push(...firstSources(def.name, false, st, grantsCamo));
    if (attack) {
      attackTowers.push(def.name);
      const can = st.some((s) => s.loadout.targets !== 'ground');
      if (can || base.targets !== 'ground') antiAir.push(def.name);
      else groundOnly.push(def.name);
    }
  }
  for (const h of heroes) {
    const l = h.base;
    if (l.camoDetection) camoDetectors.push({ tower: h.name, tier: null, hero: true });
    if (grantsCamo(l)) camoAuras.push({ tower: h.name, tier: null, hero: true });
  }

  return {
    damageTypes: DAMAGE_TYPES,
    immuneUnits,
    counters,
    dealers,
    camoDetectors,
    camoAuras,
    attackTowers,
    antiAir,
    groundOnly,
    bosses: units.filter((u) => u.boss).map((u) => ({ name: u.name, hp: u.hp })),
  };
}

/** "Rail Sniper (A2 Thermal Scope)", "Pulse Turret", "Commander Rook (hero)". */
export function sourceLabel(s: TowerSource): string {
  if (s.hero) return `${s.tower} (hero)`;
  return s.tier ? `${s.tower} ${s.tier}` : s.tower;
}

/** Title-case a damage type for display. */
export function typeName(t: DamageType): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}
