/** P5-53: paged shop layout and hotkeys. Pure (no Phaser), unit-tested in tests/ui. */
import type { ShopItemVM } from '../port';
import { SHOP } from './qolConfig';
import type { ShopGeometry, ShopRect } from './format';

export interface ShopPager {
  prev: ShopRect;
  next: ShopRect;
  /** Centre of the "1/2" label. */
  label: { x: number; y: number };
}

export interface ShopPageLayout {
  /** Heroes first, then this page's towers (same order as `rects`). */
  items: ShopItemVM[];
  rects: ShopRect[];
  page: number;
  pages: number;
  /** Null when everything fits on one page. */
  pager: ShopPager | null;
}

/**
 * Cards for one shop page. `order` is `shopDisplayOrder(...)` (hero first). Up to `SHOP.perPage`
 * towers share one page (identical to the pre-P5 grid); beyond that the grid keeps 3 equal rows
 * per page and a pager row is reserved under it. `page` is clamped.
 */
export function shopPageLayout(
  order: readonly ShopItemVM[],
  g: ShopGeometry,
  page: number,
  perPage: number = SHOP.perPage,
): ShopPageLayout {
  const heroes = order.filter((s) => s.isHero);
  const towers = order.filter((s) => !s.isHero);
  const pages = Math.max(1, Math.ceil(towers.length / perPage));
  const cur = Math.min(pages - 1, Math.max(0, Math.floor(Number.isFinite(page) ? page : 0)));
  const paged = pages > 1;
  const slice = towers.slice(cur * perPage, (cur + 1) * perPage);
  const items = [...heroes, ...slice];
  const top = g.y + heroes.length * (g.heroH + g.gap);
  const bottom = g.midBottom - (paged ? SHOP.pagerH : 0);
  const cols = 3;
  const rows = Math.max(1, Math.ceil((paged ? perPage : slice.length) / cols));
  const fit = Math.floor((bottom - top - (rows - 1) * g.gap) / rows);
  const h = Math.min(g.cardH, fit);
  const rects: ShopRect[] = [];
  heroes.forEach((_, i) =>
    rects.push({ x: g.x, y: g.y + i * (g.heroH + g.gap), w: g.innerW, h: g.heroH }),
  );
  slice.forEach((_, i) =>
    rects.push({
      x: g.x + (i % cols) * (g.cardW + g.gap),
      y: top + Math.floor(i / cols) * (h + g.gap),
      w: g.cardW,
      h,
    }),
  );
  let pager: ShopPager | null = null;
  if (paged) {
    const by = g.midBottom - SHOP.pagerBtnH - 2;
    pager = {
      prev: { x: g.x, y: by, w: SHOP.pagerBtnW, h: SHOP.pagerBtnH },
      next: { x: g.x + g.innerW - SHOP.pagerBtnW, y: by, w: SHOP.pagerBtnW, h: SHOP.pagerBtnH },
      label: { x: g.x + g.innerW / 2, y: by + SHOP.pagerBtnH / 2 },
    };
  }
  return { items, rects, page: cur, pages, pager };
}

/** The page (0-based) that holds `defId` among the non-hero cards, or 0. */
export function shopPageOf(
  order: readonly ShopItemVM[],
  defId: string,
  perPage: number = SHOP.perPage,
): number {
  const i = order.filter((s) => !s.isHero).findIndex((s) => s.defId === defId);
  return i < 0 ? 0 : Math.floor(i / perPage);
}

/**
 * Hotkey of every shop card by defId. The port's own `hotkey` wins; items without one (the
 * port only labels 1-9) fall back to `SHOP.hotkeys` by position in the port's list.
 */
export function shopHotkeys(shop: readonly ShopItemVM[]): Map<string, string> {
  const out = new Map<string, string>();
  shop.forEach((it, i) => {
    const key = it.hotkey ?? SHOP.hotkeys[i];
    if (key !== undefined) out.set(it.defId, key);
  });
  return out;
}

/** Upgrade path index a key buys on the selected tower (`,` `.` `/` = A, B, C), or null. */
export function upgradeHotkeyPath(key: string): 0 | 1 | 2 | null {
  return key === ',' ? 0 : key === '.' ? 1 : key === '/' ? 2 : null;
}

/** G5 F6: where the parts of a (non-wide) shop card sit for a card of height `h`. */
export interface ShopCardMetrics {
  iconSize: number;
  iconY: number;
  nameY: number;
  nameFont: number;
  nameLines: number;
  /** Centre y of the cost / lock line. */
  costY: number;
  costFont: number;
}

/** Full-size card (pre-G5 numbers) at/above `full`, the compact layout below it. */
export const SHOP_CARD_FIT = {
  full: 150,
  compact: 100,
  /** G5-D2 D4: compact name / cost font range (px) and the icon size the font shrinks for. */
  maxFont: 18,
  minFont: 14,
  minIcon: 28,
  maxIcon: 52,
  /** Gaps: card top to icon, icon to name, cost box to card bottom. */
  padTop: 3,
  iconGap: 1,
  padBottom: 2,
} as const;

/**
 * G5-D2 D4: height (px) of a HUD `textStyle(font)` Text box with `lines` lines (stroke 4,
 * lineSpacing -6). Matches Phaser's measured box in Chrome for 14-22 px bold system-ui
 * (one line = ceil(1.2 × font) + 5, each further line adds that minus 6), so a layout that keeps
 * these boxes apart cannot overlap on screen.
 */
export function shopTextBoxH(font: number, lines: number): number {
  const one = Math.ceil(1.2 * font) + 5;
  return lines * one - (lines - 1) * 6;
}

/**
 * Card content that scales with the card: the full layout (icon 52, 2 name lines, 22 px) for tall
 * cards (>= `SHOP_CARD_FIT.full`) and hero rows; below that a compact layout built from the text
 * box model (`shopTextBoxH`): the cost box sits on the card bottom, a two-line name box right above
 * it, the icon fills what is left. When the icon would drop under `minIcon`, the name and cost
 * fonts shrink (down to `minFont`) to give it room. Everything lies inside `[0, h]` and the boxes
 * never overlap (unit-tested in tests/ui/g5-d4-shop-fit.test.ts; Sandbox's three hero rows give
 * h = 91).
 */
export function shopCardMetrics(h: number, hero = false): ShopCardMetrics {
  if (h >= SHOP_CARD_FIT.full || hero) {
    return {
      iconSize: hero ? 60 : 52,
      iconY: hero ? 58 : 46,
      nameY: hero ? 90 : 78,
      nameFont: 22,
      nameLines: 2,
      costY: h - 18,
      costFont: 22,
    };
  }
  const F = SHOP_CARD_FIT;
  // Largest font in [minFont, maxFont] that leaves the icon at least minIcon (else minFont).
  const iconRoom = (f: number): number =>
    h - F.padBottom - shopTextBoxH(f, 1) - shopTextBoxH(f, 2) - F.iconGap - F.padTop;
  let font: number = F.maxFont;
  while (font > F.minFont && iconRoom(font) < F.minIcon) font--;
  const costTop = h - F.padBottom - shopTextBoxH(font, 1);
  const nameY = costTop - shopTextBoxH(font, 2);
  const icon = iconRoom(font);
  const iconSize = Math.max(0, Math.min(F.maxIcon, icon));
  // A capped icon leaves spare room: the name follows the icon, the cost stays on the bottom.
  const iconY = F.padTop + iconSize / 2;
  const nameTop = Math.min(nameY, F.padTop + iconSize + F.iconGap);
  const costY = costTop + shopTextBoxH(font, 1) / 2;
  return { iconSize, iconY, nameY: nameTop, nameFont: font, nameLines: 2, costY, costFont: font };
}

/**
 * P7-20: shop cards draw the tower's real base + head (`makeTowerArt`) instead of the small
 * icon. Tower art fills ~86% of its 96 px canvas (transparent rim), so the art is drawn larger
 * than the icon box: in full cards by `full` (the visible art grows ~30% and stays inside the
 * icon box's gap to the name), in compact cards by `compact` (the visible art just fills the box).
 */
export const SHOP_ART = { full: 1.3, compact: 96 / 83 } as const;

/** Edge (px) of the tower art for a card whose metrics have `iconSize` (`full`: full layout). */
export function shopArtSize(iconSize: number, full: boolean): number {
  return Math.round(iconSize * (full ? SHOP_ART.full : SHOP_ART.compact));
}
