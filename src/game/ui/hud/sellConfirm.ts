/** P5-53: "tap Sell twice" guard for valuable towers. Pure; the HUD feeds it `now` (ms). */
import { SELL_CONFIRM } from './qolConfig';

export function needsSellConfirm(sellValue: number): boolean {
  return sellValue > SELL_CONFIRM.aboveCash;
}

export class SellGuard {
  private armedId: number | null = null;
  private armedAt = 0;

  /** True when the sell should go ahead now; false when it only armed the confirm. */
  tap(towerId: number, sellValue: number, now: number): boolean {
    if (!needsSellConfirm(sellValue)) return true;
    if (this.isArmed(towerId, now)) {
      this.armedId = null;
      return true;
    }
    this.armedId = towerId;
    this.armedAt = now;
    return false;
  }

  isArmed(towerId: number, now: number): boolean {
    return this.armedId === towerId && now - this.armedAt <= SELL_CONFIRM.windowMs;
  }

  /** True when an armed confirm has just run out (the HUD redraws the button). */
  expire(now: number): boolean {
    if (this.armedId === null || now - this.armedAt <= SELL_CONFIRM.windowMs) return false;
    this.armedId = null;
    return true;
  }

  clear(): void {
    this.armedId = null;
  }

  get armed(): number | null {
    return this.armedId;
  }
}
