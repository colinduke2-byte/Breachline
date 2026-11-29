/** P5-53: HUD scale-up and quality-of-life tuning (presentation constants, not balance data). */

export const SHOP = {
  /** Towers per shop page (3 columns x 3 rows). The hero card sits above the grid on every page. */
  perPage: 9,
  /** Height reserved under the grid for the page buttons (each button is >= 44 px tall). */
  pagerH: 52,
  /** Page button size (logical px). */
  pagerBtnW: 72,
  pagerBtnH: 46,
  /** Hotkeys by shop position: 1-9 then `0`, `-`, `=` for towers 10-12. */
  hotkeys: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='],
} as const;

/** Hold-to-repeat upgrade: after `delayMs` held, buy again every `intervalMs`. */
export const HOLD_REPEAT = { delayMs: 450, intervalMs: 160 } as const;

/** Selling a tower worth more than `aboveCash` asks for a second tap within `windowMs`. */
export const SELL_CONFIRM = { aboveCash: 1000, windowMs: 3000 } as const;

/** localStorage key of the remembered game speed (1, 2 or 3). */
export const SPEED_MEMORY_KEY = 'breachline.hud.speed.v1';
