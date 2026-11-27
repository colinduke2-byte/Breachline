/**
 * Status stacking comparison (G0 F10). The rule itself is documented on
 * `StatusApplicationSchema` in src/data/schemas.ts:
 *   same status + same stackKey → strictly stronger replaces wholesale (fields, duration, credited
 *   tower); otherwise keep the old one and extend its duration to max(remaining, new).
 * Pure, allocation-free. Phase 2's status engine calls this; tests pin it down.
 */
import type { StatusApplication } from '@data/schemas';

/** Compare two numbers where higher is stronger: 1 = a stronger, -1 = b stronger, 0 = equal. */
const cmp = (a: number, b: number): number => (a > b ? 1 : a < b ? -1 : 0);

/** The key used to group statuses that do not stack. */
export const statusStackKey = (s: StatusApplication): string => s.stackKey ?? s.status;

/**
 * True if `next` is STRICTLY stronger than `cur` (same status kind; different kinds → false).
 * freeze: bypassImmunity, then lower bossSlowFactor (absent = weakest); slow: lower factor;
 * stun: never; burn: higher damage per second; vulnerable: more removeImmunity, then bonusDamage.
 */
export function isStrongerStatus(next: StatusApplication, cur: StatusApplication): boolean {
  if (next.status !== cur.status) return false;
  switch (next.status) {
    case 'freeze': {
      const c = cur as typeof next;
      const byp = cmp(next.bypassImmunity ? 1 : 0, c.bypassImmunity ? 1 : 0);
      if (byp !== 0) return byp > 0;
      // lower factor = stronger slow on bosses; absent = no slow at all (factor 1)
      return cmp(1 - (next.bossSlowFactor ?? 1), 1 - (c.bossSlowFactor ?? 1)) > 0;
    }
    case 'slow':
      return next.factor < (cur as typeof next).factor;
    case 'stun':
      return false;
    case 'burn': {
      const c = cur as typeof next;
      return next.damage.amount / next.tickInterval > c.damage.amount / c.tickInterval;
    }
    case 'vulnerable': {
      const c = cur as typeof next;
      const imm = cmp(next.removeImmunity.length, c.removeImmunity.length);
      if (imm !== 0) return imm > 0;
      return next.bonusDamage > c.bonusDamage;
    }
  }
}
