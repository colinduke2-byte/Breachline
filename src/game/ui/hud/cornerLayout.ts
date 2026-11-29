/**
 * G6-fix-ui (Colin's r72 screenshot): the bottom-left corner stack, bottom to top:
 *   1. the abilities bar (ABILITY_BAR: up to 6 round 72 px buttons),
 *   2. "Collect all $X" (only while something is waiting),
 *   3. the Support Drop buttons (one 64 px square each).
 * Before, the drops row and Collect all were both placed "just above the abilities row" and
 * overlapped. Pure (no Phaser): `Hud.renderAbilities / renderCollectAll / renderDrops` read it.
 */
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { ABILITY_BAR, abilityButtonX } from './abilityBar';
import { DROP_SIZE } from './theme';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Corner geometry (presentation). */
export const CORNER = {
  /** Vertical gap between the rows. */
  rowGap: 12,
  collectW: 300,
  collectH: 52,
  collectFont: 24,
  dropGap: 12,
} as const;

export interface CornerLayout {
  abilities: Rect[];
  collect: Rect | null;
  drops: Rect[];
}

/** Rects of `abilities` bar buttons, the Collect all button (if `collect`) and `drops` drops. */
export function cornerLayout(abilities: number, collect: boolean, drops: number): CornerLayout {
  const size = ABILITY_BAR.size;
  const rowY = GAME_HEIGHT - ABILITY_BAR.margin - size;
  const out: CornerLayout = { abilities: [], collect: null, drops: [] };
  for (let i = 0; i < abilities; i++) {
    out.abilities.push({ x: abilityButtonX(i) - size / 2, y: rowY, w: size, h: size });
  }
  // Every row is reserved even when empty, so buttons never jump when Collect all comes and goes.
  const collectY = rowY - CORNER.rowGap - CORNER.collectH;
  if (collect) {
    out.collect = { x: ABILITY_BAR.margin, y: collectY, w: CORNER.collectW, h: CORNER.collectH };
  }
  const dy = collectY - CORNER.rowGap - DROP_SIZE;
  for (let i = 0; i < drops; i++) {
    out.drops.push({
      x: ABILITY_BAR.margin + i * (DROP_SIZE + CORNER.dropGap),
      y: dy,
      w: DROP_SIZE,
      h: DROP_SIZE,
    });
  }
  return out;
}

/** True when two rects share any area (touching edges do not count). */
export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * G6-polish: the boss HP bar over the top of the play area (`Hud.renderBoss` draws it at this
 * size), exported so placement can keep towers out from under it.
 */
export const BOSS_BAR_RECT: Readonly<Rect> = Object.freeze({
  x: PLAY_AREA.w / 2 - 520 / 2,
  y: 14,
  w: 520,
  h: 40,
});
