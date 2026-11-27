/**
 * Unit modifier tables (P2-02), built once per world from the compiled units.
 *
 * Modifier runtime summary (where each rule lives):
 *   camo       targeting only: `targetable` in src/sim/world.ts needs `loadout.camoDetection` or a
 *              `grantCamo` buff. Projectiles still collide with camo units (G1 ruling).
 *   regen      src/sim/world.ts `stepRegen` (tick step 7, round phase): a unit below its ORIGIN
 *              type (the type its round spawned it as; children inherit it) grows one layer every
 *              `rules.regenInterval` s without being popped, to `regenParent(origin, type)`.
 *              Every pop restarts the countdown. Emits `unitRegrew`.
 *   flying     spawns on the air lane; ground-only towers can't target it and their projectiles
 *              pass under it; children stay on the air lane (they spawn on the parent's lane).
 *   fortified  layer HP × 2 at spawn (`layerHp`); NOT inherited by children.
 *   camo, regen and flying are inherited by children (`INHERITED_MODS`).
 */
import type { CompiledUnit } from './content';

/**
 * Regen growth table: `table[origin * n + type]` = the type a regen unit of `origin` currently at
 * `type` grows back into, or -1 (type is the origin, or not inside it).
 *
 * The parent is found by a pre-order depth-first walk from the origin, children in data order;
 * the FIRST layer found that has `type` as a child wins. So when two layers inside the origin
 * both split into `type` (Void and Cryo both make Swarmers inside a Hybrid), the growth path is
 * deterministic and follows the data order (Void first).
 */
export function buildRegenTable(units: readonly CompiledUnit[]): Int32Array {
  const n = units.length;
  const table = new Int32Array(n * n).fill(-1);
  for (let o = 0; o < n; o++) {
    const visit = (p: number): void => {
      for (const c of (units[p] as CompiledUnit).children) {
        if (c.type === o || table[o * n + c.type] !== -1) continue;
        table[o * n + c.type] = p;
        visit(c.type);
      }
    };
    visit(o);
  }
  return table;
}

/** Lookup in a table from `buildRegenTable`. */
export const regenParent = (table: Int32Array, n: number, origin: number, type: number): number =>
  table[origin * n + type] as number;
