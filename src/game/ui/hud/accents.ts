/**
 * P7-20: per-tower accent colors (docs/art/STYLE-v2.md "Accent colors") for HUD chrome, and the
 * lookup from an ability id to the accent of the tower (or hero) that grants it. Pure (no Phaser).
 *
 * The ability tray tints each slot with its owner's accent, so a Cryo ability reads ice-blue and
 * a Missile one orange instead of every slot being the same orange. Ability ids are unique across
 * the content (checked in tests/ui/p7-20-tray.test.ts), so the id alone names the owner.
 */
import { standardContent } from '@data/standard';

/** STYLE-v2 accent table, by tower def id (0xRRGGBB). */
export const TOWER_ACCENTS: Readonly<Record<string, number>> = Object.freeze({
  'pulse-turret': 0x4fd8ff, // cyan
  'laser-lance': 0xff4f8b, // magenta
  'cryo-emitter': 0x9ef0ff, // ice
  'rail-sniper': 0xc8ff4f, // lime
  'scatter-node': 0xffd54a, // yellow
  'drone-bay': 0x5ea8ff, // blue
  'missile-battery': 0xff7a3d, // orange
  'arc-coil': 0xb98cff, // violet
  inferno: 0xffb02e, // flame
  'gravity-well': 0x7d5cff, // indigo
  radar: 0x5effc2, // mint
  'ore-extractor': 0xffcf6b, // gold
});

/** Heroes have no STYLE-v2 accent: they use the gold hero trim (the shop's hero frame color). */
export const HERO_ACCENT = 0xffd54a;
/** Unknown owner (test ports, future content without a table entry). */
export const DEFAULT_ACCENT = 0x4fd6ff;

/** Accent of a tower def id (DEFAULT_ACCENT when the table has none). */
export function towerAccent(defId: string): number {
  return TOWER_ACCENTS[defId] ?? DEFAULT_ACCENT;
}

type Owner = { id: string; hero: boolean };
let owners: Map<string, Owner> | null = null;

/** Every `addAbility` / `abilities` entry (objects with `id` + `iconKey`) under `node`. */
function collectAbilityIds(node: unknown, out: string[], depth = 0): void {
  if (depth > 24 || node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const v of node) collectAbilityIds(v, out, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
    if ((k === 'addAbility' || k === 'abilities') && Array.isArray(v)) {
      for (const a of v) {
        const ab = a as { id?: unknown; iconKey?: unknown };
        if (typeof ab?.id === 'string' && typeof ab.iconKey === 'string') out.push(ab.id);
      }
    }
    collectAbilityIds(v, out, depth + 1);
  }
}

/** Built once from the content bundle: ability id -> owning tower / hero def id. */
export function abilityOwners(): ReadonlyMap<string, Owner> {
  if (owners) return owners;
  const m = new Map<string, Owner>();
  const add = (defs: readonly unknown[] | undefined, hero: boolean): void => {
    for (const d of defs ?? []) {
      const id = (d as { id: string }).id;
      const ids: string[] = [];
      collectAbilityIds(d, ids);
      for (const a of ids) if (!m.has(a)) m.set(a, { id, hero });
    }
  };
  add(standardContent.towers as readonly unknown[], false);
  add(standardContent.heroes as readonly unknown[] | undefined, true);
  owners = m;
  return m;
}

/** Accent for an ability slot: its tower's accent, the hero gold, else DEFAULT_ACCENT. */
export function abilityAccent(abilityId: string): number {
  const o = abilityOwners().get(abilityId);
  if (!o) return DEFAULT_ACCENT;
  return o.hero ? HERO_ACCENT : towerAccent(o.id);
}

/** `color` mixed toward `toward` by `t` (0..1), for darker slot fills of an accent. */
export function mixColor(color: number, toward: number, t: number): number {
  const k = t < 0 ? 0 : t > 1 ? 1 : t;
  const ch = (shift: number): number => {
    const a = (color >> shift) & 0xff;
    const b = (toward >> shift) & 0xff;
    return Math.round(a + (b - a) * k) & 0xff;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
