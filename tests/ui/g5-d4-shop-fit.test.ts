import { describe, expect, it } from 'vitest';
import {
  SHOP_CARD_FIT,
  shopCardMetrics,
  shopPageLayout,
  shopTextBoxH,
} from '../../src/game/ui/hud/shopLayout';
import type { ShopItemVM } from '../../src/game/ui/port';

/**
 * G5-D2 D4: in the Sandbox shop with three hero rows the grid cards are 91 px tall and two-line
 * names touched the price. The compact layout now keeps the measured text boxes apart; the e2e
 * check (tests/e2e/g5-d4-shop-fit.spec.ts) reads the real Phaser bounds.
 */

// Hud.ts shop geometry (PAD, MID_Y, INNER_W, MID_BOTTOM, CARD_W, CARD_H, CARD_GAP, HERO_ROW_H).
const GEOM = {
  x: 12,
  y: 108,
  innerW: 296,
  midBottom: 762,
  cardW: 93,
  cardH: 180,
  gap: 8,
  heroH: 96,
};

const item = (id: string, isHero = false): ShopItemVM =>
  ({
    defId: id,
    name: id,
    iconKey: id,
    cost: 100,
    affordable: true,
    locked: false,
    isHero,
  }) as ShopItemVM;

describe('G5-D2 D4: shop card text boxes', () => {
  it('the text box model matches Phaser in Chrome (14-22 px, 1 and 2 lines)', () => {
    // measured: Text.height for textStyle(f) with wordWrap, bold system-ui
    expect([14, 18, 22].map((f) => [shopTextBoxH(f, 1), shopTextBoxH(f, 2)])).toEqual([
      [22, 38],
      [27, 48],
      [32, 58],
    ]);
  });

  it('compact cards: icon, two-line name and cost boxes are inside the card and apart', () => {
    for (let h = 85; h < SHOP_CARD_FIT.full; h++) {
      const m = shopCardMetrics(h);
      const iconTop = m.iconY - m.iconSize / 2;
      const iconBottom = m.iconY + m.iconSize / 2;
      const nameBottom = m.nameY + shopTextBoxH(m.nameFont, m.nameLines);
      const costTop = m.costY - shopTextBoxH(m.costFont, 1) / 2;
      const costBottom = m.costY + shopTextBoxH(m.costFont, 1) / 2;
      expect(iconTop, `h ${h}`).toBeGreaterThanOrEqual(0);
      expect(iconBottom, `h ${h}`).toBeLessThanOrEqual(m.nameY);
      expect(nameBottom, `h ${h}`).toBeLessThanOrEqual(costTop);
      expect(costBottom, `h ${h}`).toBeLessThanOrEqual(h);
      expect(m.nameLines).toBe(2);
      expect(m.nameFont).toBeGreaterThanOrEqual(SHOP_CARD_FIT.minFont);
      expect(m.nameFont).toBeLessThanOrEqual(SHOP_CARD_FIT.maxFont);
    }
  });

  it('three hero rows (Sandbox): 91 px cards keep a readable icon and font', () => {
    const order = [
      item('h1', true),
      item('h2', true),
      item('h3', true),
      ...Array.from({ length: 15 }, (_, i) => item(`t${i}`)),
    ];
    const layout = shopPageLayout(order, GEOM, 0);
    const h = layout.rects[3]!.h;
    expect(h).toBe(91);
    const m = shopCardMetrics(h);
    expect(m.iconSize).toBeGreaterThanOrEqual(24);
    expect(m.nameFont).toBe(14);
    // one hero row (Standard, paged): the full layout is untouched
    const one = shopPageLayout([item('h1', true), ...order.slice(3)], GEOM, 0);
    expect(shopCardMetrics(one.rects[1]!.h)).toMatchObject({ iconSize: 52, nameFont: 22 });
  });

  it('font only shrinks when the icon would go under minIcon; taller cards get larger icons', () => {
    let prev = shopCardMetrics(85);
    for (let h = 86; h < SHOP_CARD_FIT.full; h++) {
      const m = shopCardMetrics(h);
      expect(m.nameFont).toBeGreaterThanOrEqual(prev.nameFont);
      if (m.nameFont === prev.nameFont) expect(m.iconSize).toBeGreaterThanOrEqual(prev.iconSize);
      prev = m;
    }
    expect(shopCardMetrics(SHOP_CARD_FIT.full - 1)).toMatchObject({ nameFont: 18, iconSize: 52 });
  });
});
