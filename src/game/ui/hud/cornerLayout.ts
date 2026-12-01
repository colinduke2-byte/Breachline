/**
 * G6-fix-ui (Colin's r72 screenshot): the bottom-left corner stack, bottom to top:
 *   1. the ability tray (P7-20, `trayLayout`: a slim plate of up to 6 slots, paging beyond),
 *   2. "Collect all $X" (only while something is waiting),
 *   3. the Support Drop buttons (one 64 px square each).
 * Before, the drops row and Collect all were both placed "just above the abilities row" and
 * overlapped. Pure (no Phaser): `Hud.renderAbilities / renderCollectAll / renderDrops` read it.
 */
import { GAME_HEIGHT, PLAY_AREA } from '../../layout';
import { ABILITY_TRAY, TRAY_H, trayLayout } from './abilityBar';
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
  /** Visible ability slots (page 0). */
  abilities: Rect[];
  /** P7-20: the tray plate around the slots (null with no abilities); placement rejects it whole. */
  tray: Rect | null;
  /** P7-20: the pager slot when the tray pages (more types than slots); else null. */
  pager: Rect | null;
  collect: Rect | null;
  drops: Rect[];
}

/**
 * Rects of the ability tray for `abilities` ability GROUPS (page `page`), the Collect all button
 * (if `collect`) and `drops` drops. The tray row is reserved even when empty, so the rows above
 * never jump when abilities come and go.
 */
export function cornerLayout(
  abilities: number,
  collect: boolean,
  drops: number,
  page = 0,
): CornerLayout {
  const t = trayLayout(abilities, page);
  const left = ABILITY_TRAY.margin;
  const rowY = GAME_HEIGHT - ABILITY_TRAY.margin - TRAY_H;
  const out: CornerLayout = {
    abilities: t.slots,
    tray: t.tray,
    pager: t.pager,
    collect: null,
    drops: [],
  };
  const collectY = rowY - CORNER.rowGap - CORNER.collectH;
  if (collect) {
    out.collect = { x: left, y: collectY, w: CORNER.collectW, h: CORNER.collectH };
  }
  const dy = collectY - CORNER.rowGap - DROP_SIZE;
  for (let i = 0; i < drops; i++) {
    out.drops.push({
      x: left + i * (DROP_SIZE + CORNER.dropGap),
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
