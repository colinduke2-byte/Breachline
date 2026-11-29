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

/** Full-size card (pre-G5 numbers) at/above `full`, the compact layout at/below `compact`. */
export const SHOP_CARD_FIT = { full: 150, compact: 100 } as const;

/**
 * Card content that scales with the card: the full layout (icon 52, 2 name lines, 22 px) for tall
 * cards, a compact layout (small icon, 18 px name, tight cost line) when Sandbox's hero rows
 * squeeze the grid. Everything lies inside `[0, h]` and the parts never overlap (unit-tested).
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
  const t = Math.min(
    1,
    Math.max(0, (h - SHOP_CARD_FIT.compact) / (SHOP_CARD_FIT.full - SHOP_CARD_FIT.compact)),
  );
  const iconSize = Math.round(28 + 24 * t);
  const nameFont = 18;
  const iconY = 3 + iconSize / 2;
  const nameY = Math.round(iconY + iconSize / 2 + 1);
  const costY = h - 10;
  const costFont = 18;
  const room = costY - costFont / 2 - nameY;
  const nameLines = Math.max(1, Math.min(2, Math.floor(room / (nameFont + 2))));
  return { iconSize, iconY, nameY, nameFont, nameLines, costY, costFont };
}
