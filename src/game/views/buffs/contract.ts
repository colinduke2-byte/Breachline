/**
 * P8-01: the WAVE8 buff-visibility contract as the map views consume it (docs/tasks/WAVE8.md,
 * "Shared contract"). P8-00 implements it in `src/game/ui/port.ts` / `SimUiPort`.
 * STUB until P8-00 merges: these mirror the contract verbatim; after the merge this file
 * re-exports the port's types instead.
 */
export type BuffStat = 'range' | 'rate' | 'damage' | 'pierce' | 'camo';
export interface BuffChipVM {
  stat: BuffStat;
  label: string;
  sourceId: number;
  sourceKind: 'tower' | 'hero' | 'research' | 'ability' | 'drop';
  sourceName: string;
  sourceX?: number;
  sourceY?: number;
  remainingSec?: number;
  color: number;
}
export interface BuffedStatsVM {
  range: [number, number];
  rateMul: number;
  damage?: [number, number];
  pierce?: [number, number];
  camo: boolean;
}
export interface PlacementPreviewVM {
  type: string;
  x: number;
  y: number;
  baseRange: number;
  effectiveRange: number;
  buffs: BuffChipVM[];
  recipients: { id: number; x: number; y: number; chips: BuffChipVM[] }[];
}

/** The buff fields of the selection the map views read (a slice of `SelectedTowerVM`). */
export interface SelectedBuffVM {
  towerId: number;
  defId: string;
  buffs?: BuffChipVM[];
  stats?: BuffedStatsVM;
  recipients?: { id: number; x: number; y: number }[];
}

/** What the map views ask the port for: the placement preview (read-only, sim-backed). */
export interface BuffVizSource {
  previewPlacement(type: string, x: number, y: number): PlacementPreviewVM | null;
}
