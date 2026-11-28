/**
 * `economy` behavior (Ore Extractor): cash per round, as pickups, auto-collected cash, or vault
 * deposits with interest. Data and the full rules: `EconomyBehaviorSchema` in
 * src/data/schemas.ts; reference content: src/data/examples/ore-extractor.ts.
 *
 * Timeline of one round (rule 7: nothing accrues in the build phase):
 *   onRoundStart  timer = 0, paid = 0, late = -1
 *   update        in round only: timer += dt × rateFactor; one payout each time it reaches
 *                 `interval`, until `payouts` were made this round
 *   onRoundEnd    the payouts still owed this round, then `roundEndBonus`, then vault interest
 *
 * Mid-round placement (G2a F7, orchestrator decision: pro-rata). A tower whose economy behavior
 * first runs DURING a round (placed mid-round, or an upgrade that adds the behavior mid-round)
 * records `late` = `ctx.roundTime` at that moment and makes no timed payouts that round. At the
 * round end, with T = the round's length (`ctx.roundTime`), it is owed
 *     round(payouts × (T − late) / T)   payouts   and   round(roundEndBonus × (T − late) / T)
 * (round = half up), i.e. the fraction of the round it was standing. From the next round on it
 * is a normal extractor. A tower placed in the build phase is never late.
 * A payout goes to the vault (if any), else to the player (`delivery: 'auto'`), else to a pickup.
 *
 * Cash to the player always goes through `ctx.grantCash` (one `cashChanged` reason 'economy'
 * plus one `towerCash` with the tower's position for the floating "+$N"). Pickups and vault
 * deposits don't pay yet, so they emit nothing: the UI reads them with `economyCollectable`.
 *
 * Signals:
 *   SIGNAL_COLLECT  (the `collectTower` command; the world also sends it when the tower is sold)
 *                   pays every pickup and the whole vault
 *   'withdraw'      (Central Reserve ability) pays the vault × (1 + withdrawBonus), rounded down
 */
import type { BehaviorDefOf, TowerLoadout } from '@data/schemas';
import { rateFactor } from '../buffs';
import { SIGNAL_COLLECT, type BehaviorContext, type BehaviorModule, type TowerSelf } from './types';

type Def = BehaviorDefOf<'economy'>;

/** Signal for Central Reserve (`signalBehavior { behaviorId, signal: 'withdraw' }`). */
export const SIGNAL_WITHDRAW = 'withdraw';

export type EconomyState = {
  /** Seconds of (rate-scaled) round time since the last payout. */
  timer: number;
  /**
   * G2a F7: round time (s) when this behavior joined the current round mid-round; -1 = it was
   * there from the round start (or it is the build phase); -2 = not run yet (set on the first
   * `update`).
   */
  late: number;
  /** Payouts made this round. */
  paid: number;
  /** Uncollected pickups and the cash they hold. */
  pickups: number;
  pickupCash: number;
  /** Cash in the vault. */
  stored: number;
};

function payout(def: Def, s: EconomyState, self: TowerSelf, ctx: BehaviorContext): void {
  s.paid++;
  if (def.vault) s.stored = Math.min(def.vault.capacity, s.stored + def.amount);
  else if (def.delivery === 'auto') ctx.grantCash(self, def.amount);
  else {
    s.pickups++;
    s.pickupCash += def.amount;
  }
}

export const economyBehavior: BehaviorModule<'economy', EconomyState> = {
  kind: 'economy',
  signals: [SIGNAL_COLLECT, SIGNAL_WITHDRAW],

  init: () => ({ timer: 0, late: -2, paid: 0, pickups: 0, pickupCash: 0, stored: 0 }),

  update(def, s, self, ctx) {
    if (s.late === -2) s.late = ctx.inRound ? ctx.roundTime : -1; // F7: joined mid-round?
    if (!ctx.inRound || s.late >= 0 || s.paid >= def.payouts) return;
    const f = rateFactor(self.buffs);
    if (f <= 0) return;
    s.timer += ctx.dt * f;
    while (s.timer >= def.interval && s.paid < def.payouts) {
      s.timer -= def.interval;
      payout(def, s, self, ctx);
    }
  },

  onRoundStart(_def, s) {
    s.timer = 0;
    s.paid = 0;
    s.late = -1;
  },

  onRoundEnd(def, s, self, ctx) {
    let owed = def.payouts;
    let bonus = def.roundEndBonus;
    if (s.late >= 0) {
      // F7: pro-rata for the part of the round the tower stood
      const t = ctx.roundTime;
      const frac = t > s.late ? (t - s.late) / t : 0;
      owed = Math.floor(def.payouts * frac + 0.5);
      bonus = Math.floor(def.roundEndBonus * frac + 0.5);
    }
    s.late = -1;
    while (s.paid < owed) payout(def, s, self, ctx);
    if (bonus > 0) ctx.grantCash(self, bonus);
    const v = def.vault;
    if (v && s.stored > 0) {
      s.stored = Math.min(v.capacity, s.stored + Math.floor(s.stored * v.interest));
    }
  },

  /** A smaller vault (never in v1.0 content) clamps what it holds. */
  onDefChanged(_prev, next, s) {
    if (next.vault && s.stored > next.vault.capacity) s.stored = next.vault.capacity;
    return s;
  },

  onSignal(def, s, self, ctx, signal) {
    let pay = 0;
    if (signal === SIGNAL_COLLECT) {
      pay = s.pickupCash + s.stored;
      s.pickups = 0;
      s.pickupCash = 0;
      s.stored = 0;
    } else if (signal === SIGNAL_WITHDRAW) {
      pay = Math.floor(s.stored * (1 + (def.vault ? def.vault.withdrawBonus : 0)));
      s.stored = 0;
    }
    if (pay > 0) ctx.grantCash(self, pay);
  },
};

/** UI: does this loadout have anything the player collects by hand (pickups or a vault)? */
export function hasCollectable(loadout: TowerLoadout): boolean {
  for (const b of loadout.behaviors) {
    if (b.kind === 'economy' && (b.delivery === 'pickup' || b.vault)) return true;
  }
  return false;
}

/**
 * UI/render: cash waiting at a tower (pickups + vault) and the pickup count, summed over its
 * economy behaviors. `slots` is `TowerState.behaviors` (parallel to `loadout.behaviors`).
 * Read-only. Returns a new small object: call it from the UI, not from sim hot paths.
 */
export function economyCollectable(
  loadout: TowerLoadout,
  slots: readonly { readonly state: unknown }[],
): { cash: number; pickups: number; stored: number } {
  let cash = 0;
  let pickups = 0;
  let stored = 0;
  for (let i = 0; i < loadout.behaviors.length; i++) {
    if ((loadout.behaviors[i] as { kind: string }).kind !== 'economy') continue;
    const st = slots[i]?.state as Readonly<EconomyState> | undefined;
    if (!st) continue;
    cash += st.pickupCash + st.stored;
    pickups += st.pickups;
    stored += st.stored;
  }
  return { cash, pickups, stored };
}
