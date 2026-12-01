/**
 * P8-01: the WAVE8 buff-visibility contract as the map views consume it (docs/tasks/WAVE8.md,
 * "Shared contract", implemented by P8-00 in `src/game/ui/port.ts` / `SimUiPort`). The views
 * import from here: the port's types plus the narrow slices they read.
 */
import type { SelectedTowerVM, UiPort } from '../../ui/port';

export type { BuffChipVM, BuffStat, BuffedStatsVM, PlacementPreviewVM } from '../../ui/port';

/** The buff fields of the selection the map views read (a slice of `SelectedTowerVM`). */
export type SelectedBuffVM = Pick<
  SelectedTowerVM,
  'towerId' | 'defId' | 'buffs' | 'stats' | 'recipients'
>;

/** What the map views ask the port for: the placement preview (read-only, sim-backed). */
export type BuffVizSource = Pick<UiPort, 'previewPlacement'>;
