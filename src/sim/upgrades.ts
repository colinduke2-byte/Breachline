/**
 * The 2×4 upgrade rule, enforced in the sim (CLAUDE.md golden rule 5).
 * Either path may go to T4, but once one path is past T2 the other is capped at T2
 * (4/2 allowed, 3/3 not). Cash / XP / challenge checks happen in `world.check`.
 */
import { MAX_TIER, SECONDARY_PATH_CAP } from '@data/schemas';
import type { Tiers } from '@data/patch';

export type UpgradeCheck = { ok: true } | { ok: false; reason: 'maxTier' | 'pathCapped' };

const OK: UpgradeCheck = Object.freeze({ ok: true }) as UpgradeCheck;
const MAX: UpgradeCheck = Object.freeze({ ok: false, reason: 'maxTier' }) as UpgradeCheck;
const CAPPED: UpgradeCheck = Object.freeze({ ok: false, reason: 'pathCapped' }) as UpgradeCheck;

/** Can a tower at `tiers` buy the next tier of `path`? Pure, allocation-free. */
export function canUpgrade(tiers: Tiers, path: 0 | 1): UpgradeCheck {
  const next = tiers[path] + 1;
  if (next > MAX_TIER) return MAX;
  const a = path === 0 ? next : tiers[0];
  const b = path === 1 ? next : tiers[1];
  return Math.min(a, b) <= SECONDARY_PATH_CAP ? OK : CAPPED;
}
