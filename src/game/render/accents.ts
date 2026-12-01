/**
 * G7 F10: THE accent table (docs/art/STYLE-v2.md "Accent colors (glow parts)"), one per tower and
 * hero, keyed by def id. Both sides read it:
 * - render / views (glow, combat lights, the T4 glow) look up by `visualKey` through
 *   `accentForVisualKey` (render/towerStyle.ts re-exports it as `towerAccent` / `TOWER_ACCENT`);
 * - the HUD (ability tray slots) looks up by def id through `accentForDef`
 *   (ui/hud/accents.ts re-exports `TOWER_ACCENTS`).
 * Presentation only, pure (no Phaser). A new tower or hero adds ONE row here.
 */
import { standardContent } from '@data/standard';

/** Accent by tower / hero def id (0xRRGGBB). */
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
  // heroes: each its own colour (G7 F10: the HUD used gold for all three, the views these)
  'commander-rook': 0x6fd0ff,
  vega: 0xff9a5c,
  juno: 0x8dff8a,
});

/** Accent of a def id, or undefined when the table has no row. */
export function accentForDef(defId: string): number | undefined {
  return TOWER_ACCENTS[defId];
}

let byVisualKey: Map<string, number> | null = null;

/** visualKey -> accent, derived once from the content bundle (towers and heroes). */
export function accentsByVisualKey(): ReadonlyMap<string, number> {
  if (byVisualKey) return byVisualKey;
  const m = new Map<string, number>();
  const defs = [...(standardContent.towers ?? []), ...(standardContent.heroes ?? [])] as readonly {
    id: string;
    visualKey?: string;
  }[];
  for (const d of defs) {
    const c = TOWER_ACCENTS[d.id];
    if (c !== undefined && d.visualKey !== undefined && !m.has(d.visualKey)) m.set(d.visualKey, c);
  }
  byVisualKey = m;
  return m;
}

/** Accent of a base `visualKey`, or undefined when no tower / hero with a row uses it. */
export function accentForVisualKey(visualKey: string): number | undefined {
  return accentsByVisualKey().get(visualKey);
}
