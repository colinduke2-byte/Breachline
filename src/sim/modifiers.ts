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
 *              P4-03 (no runaway): regen never undoes a SPLIT. When a regen layer pops into 2+
 *              children (in total), every resulting unit's ceiling (`origin`) becomes its own
 *              spawned type: the in-place child's and each extra child's. A single-child pop
 *              keeps the ceiling, so regen still restores a unit's own lost layers. Invariant:
 *              Σ RBE(origin) over the live units of a spawn tree only goes down (a split turns
 *              RBE(P) into Σ RBE(children) = RBE(P) − hp(P)), and each unit holds at most
 *              RBE(origin), so a tree never holds more RBE than its round spawn, however long
 *              it is held in range (tests/sim/p4-03-regen.test.ts). Before P4-03 every child
 *              kept the round's origin and regrew into its own full copy: exponential growth.
 *              G5-D1: healAura growth (any unit, regen or not) obeys the same rule through
 *              `buildSplitTable`: a heal never grows a unit into a split layer.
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

// G5-D1
/**
 * Split table: `table[type]` = 1 when popping a layer of `type` yields 2+ children in total (a
 * SPLIT), else 0. Built once per world.
 *
 * Used by healAura growth (src/sim/world.ts `healPulse`): a heal may grow a unit into its regen
 * parent only when that parent is NOT a split layer, i.e. heal restores a unit's own lost
 * single-child layers but never undoes a split. This is the P4-03 invariant (see the header)
 * applied to heals, which must hold for every unit, not only `regen` ones: P4-03 resets the
 * regen ceiling (`origin`) at splits of regen units only, so a non-regen child still carries its
 * round spawn's origin. Before G5-D1 a Mender grew the Prism children of a popped Mender back
 * into a full Mender (origin = mender), which then healed its neighbours the same way: the pack
 * replicated itself (Hard r78: 10k+ live units in 4 s). With this rule a heal never adds a live
 * unit's worth of RBE beyond its single-child chain, so Σ RBE of a spawn tree only goes down.
 */
export function buildSplitTable(units: readonly CompiledUnit[]): Uint8Array {
  const table = new Uint8Array(units.length);
  units.forEach((u, t) => {
    let total = 0;
    for (const c of u.children) total += c.count;
    table[t] = total >= 2 ? 1 : 0;
  });
  return table;
}
// end G5-D1
