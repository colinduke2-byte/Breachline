# Wave 8: buff visibility, BTD6-style (Colin 2026-12-01 09:34)
**Ask:** "when there is a range/fire rate buff or any others it shows on the other towers range. and when you place a tower you can see what buffs will affect it before placing just like btd6."
**Answers:** buff info appears **only when selecting or placing** (no always-on map icons). Start now.

**Today:**
- Buffs apply in the sim (`src/sim/buffs.ts`, aura behavior, `world.stepBuffs`: research → auras → timed ability buffs), but none are visible.
- The selected range ring draws `t.loadout.range` (`TowerViews.drawRange`); the ghost draws `def.base.range` (`GhostView`).
- The HUD shows no buffs.

**Deliverables:**
1. Range rings (selected and ghost) show the effective, buffed range. When buffed, a faint dashed base ring plus a small "+N%" tag.
2. Placement preview: buff icons above the ghost, faint link lines to each source tower whose aura would cover the spot (plus research as an icon only). If the ghost is a support tower, the towers it would buff light up with link lines.
3. Tower panel buff chips ("+40% range · Radar", "+15% attack speed · Overcharge", "Camo detection · Uplink", "Research", timed ability buffs with a countdown). Tap or hover highlights the source on the map.
4. Buffed stats shown base → effective in green.
5. Selecting a support tower highlights its current recipients with link lines.

**Rules:**
- The sim's behaviour must not change: queries are read-only and additive, and the golden hash stays the same.
- The UI never re-implements buff math: it asks the sim.

## Shared contract (P8-00 implements it; P8-01 and P8-02 code against it now)
In `src/game/ui/port.ts` (additive):
```ts
export type BuffStat = 'range' | 'rate' | 'damage' | 'pierce' | 'camo';
export interface BuffChipVM {
  stat: BuffStat;
  label: string;            // "+40% range", "+15% attack speed", "+1 damage", "Camo detection"
  sourceId: number;         // tower/hero id; -1 research/global
  sourceKind: 'tower' | 'hero' | 'research' | 'ability' | 'drop';
  sourceName: string;       // "Radar Array", "Research", "Overclock (ability)"
  sourceX?: number; sourceY?: number; // when the source is on the map
  remainingSec?: number;    // timed buffs
  color: number;            // accent of the source (render/accents.ts), research gold
}
export interface BuffedStatsVM { range: [number, number]; rateMul: number; damage?: [number, number]; pierce?: [number, number]; camo: boolean }
export interface PlacementPreviewVM {
  type: string; x: number; y: number;
  baseRange: number; effectiveRange: number;
  buffs: BuffChipVM[];                       // what this tower WOULD get here
  recipients: { id: number; x: number; y: number; chips: BuffChipVM[] }[]; // towers this one WOULD buff (support ghosts)
}
// SelectedTowerVM gains: buffs: BuffChipVM[]; stats: BuffedStatsVM; recipients: { id, x, y }[] (towers it buffs now)
// UiPort gains: previewPlacement(type: string, x: number, y: number): PlacementPreviewVM | null
```
Labels merge per stat: one chip per (source, stat). Percentages are rounded. A buff that loses its stackKey contest is not shown (it doesn't apply).
