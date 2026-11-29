/**
 * G5 F1: one pure layout for the selected-tower panel's variable rows (XP widget, Target button,
 * Collect row, upgrade cards). `Hud.renderTower` draws from it, `Tutorial.anchor` rings from it
 * and the tutorial e2e presses from it, so a new row can never shift one without the others.
 * Coordinates are panel-local (y from the panel top); add `panelX` for logical x.
 */
import type { SelectedTowerVM } from '../port';

export interface TowerPanelGeometry {
  midY: number;
  midBottom: number;
  pad: number;
  innerW: number;
  cardGap: number;
}

/** Layout numbers (UI geometry, not balance). */
export const TOWER_PANEL_ROWS = {
  /** y of the damage-type row, from the panel's mid top. */
  statsRowDy: 142,
  /** Gap from the stats row to the first variable row. */
  firstRowDy: 40,
  /** XP widget: label baseline offset, bar offset, bar height, gap under the bar. */
  xpLabelDy: -4,
  xpBarDy: 22,
  xpBarH: 26,
  xpGap: 8,
  targetH: 48,
  targetStep: 56,
  collectH: 48,
  collectStep: 52,
  sellH: 48,
  sellGap: 6,
} as const;

export interface TowerPanelRects {
  /** Top of the XP widget (label), or null when the tower has none. */
  xpY: number | null;
  target: { x: number; y: number; w: number; h: number } | null;
  /** y of the Collect row's top edge (the row sits 4 px above its slot), or null. */
  collectY: number | null;
  sellY: number;
  /** Upgrade cards area (panel-local), top to bottom, before the cards are split. */
  cardsTop: number;
  cardsBottom: number;
}

export type TowerPanelFlags = Pick<SelectedTowerVM, 'hasTargeting' | 'canCollect'> & {
  hasTargetModes: boolean;
  hasXp: boolean;
};

/** Flags from a selection VM (the XP widget shows when the VM has an `xpBar`). */
export function towerPanelFlags(sel: Readonly<SelectedTowerVM>): TowerPanelFlags {
  return {
    hasTargeting: sel.hasTargeting,
    canCollect: sel.canCollect,
    hasTargetModes: sel.hasTargeting && sel.targetingModes.length > 0,
    hasXp: sel.xpBar !== undefined,
  };
}

/** Rects of the rows of a (non-hero) tower panel. */
export function towerPanelRects(f: TowerPanelFlags, g: TowerPanelGeometry): TowerPanelRects {
  const R = TOWER_PANEL_ROWS;
  let uy = g.midY + R.statsRowDy + R.firstRowDy;
  let xpY: number | null = null;
  if (f.hasXp) {
    xpY = uy + R.xpLabelDy;
    uy = uy + R.xpBarDy + R.xpBarH + R.xpGap;
  }
  let target: TowerPanelRects['target'] = null;
  if (f.hasTargetModes) {
    target = { x: g.pad, y: uy, w: g.innerW, h: R.targetH };
    uy += R.targetStep;
  }
  let collectY: number | null = null;
  if (f.canCollect) {
    collectY = uy - 4;
    uy += R.collectStep;
  }
  const sellY = g.midBottom - R.sellH;
  return { xpY, target, collectY, sellY, cardsTop: uy, cardsBottom: sellY - R.sellGap };
}
