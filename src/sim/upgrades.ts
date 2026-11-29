/**
 * The upgrade-path rule, enforced in the sim (CLAUDE.md golden rule 5).
 *
 * P6-00 (Colin, Wave 6): crosspath rule for 2 or 3 paths of 4 or 5 tiers. With tiers `t`
 * and each path's tier count `shape[i]`:
 *   - `t[i] ≤ shape[i]`                         → else `maxTier`
 *   - at most 2 paths above T0 (`MAX_OPEN_PATHS`) → else `pathCapped` (the third path is closed)
 *   - at most 1 path above T2 (`SECONDARY_PATH_CAP`) → else `pathCapped`
 * Examples (3×5): 5-2-0, 2-0-5, 0-2-4 legal; 3-3-0, 1-1-1 not. For the original 2×4 towers this
 * is exactly the old rule (4/2, 2/4 legal, 3/3 not), so their behaviour is unchanged.
 * Cash / XP / challenge checks and the one-T5-per-type rule (`rules.maxT5PerType`, reason
 * `tierLimit`, G6) happen in `world.check`.
 */
import { MAX_OPEN_PATHS, SECONDARY_PATH_CAP } from '@data/schemas';
import { LEGACY_SHAPE, type PathShape, type Tiers } from '@data/patch';

/**
 * G6-fix-t5: the tier that counts as an "ultimate" for `rules.maxT5PerType` (one T5 per tower
 * type, checked in `world.check`, not here: it depends on the other towers).
 */
export const T5_TIER = 5;

export type UpgradeCheck = { ok: true } | { ok: false; reason: 'maxTier' | 'pathCapped' };

const OK: UpgradeCheck = Object.freeze({ ok: true }) as UpgradeCheck;
const MAX: UpgradeCheck = Object.freeze({ ok: false, reason: 'maxTier' }) as UpgradeCheck;
const CAPPED: UpgradeCheck = Object.freeze({ ok: false, reason: 'pathCapped' }) as UpgradeCheck;

/**
 * Can a tower at `tiers` buy the next tier of `path`? `shape` = tier count per path
 * (`CompiledTower.shape`; default: 2 paths × 4 tiers). A path index outside the shape answers
 * `maxTier` (the world rejects it as `invalidCommand` first). Pure, allocation-free.
 */
export function canUpgrade(
  tiers: Tiers,
  path: number,
  shape: PathShape = LEGACY_SHAPE,
): UpgradeCheck {
  const count = shape[path];
  if (count === undefined) return MAX;
  const next = (tiers[path] ?? 0) + 1;
  if (next > count) return MAX;
  let open = 0;
  let over = 0;
  for (let p = 0; p < shape.length; p++) {
    const t = p === path ? next : (tiers[p] ?? 0);
    if (t > 0) open++;
    if (t > SECONDARY_PATH_CAP) over++;
  }
  return open <= MAX_OPEN_PATHS && over <= 1 ? OK : CAPPED;
}

/**
 * Why a path can never be upgraded further at these tiers, for the UI: `closed` = two other paths
 * are already open (this one is stuck at 0), `capped` = another path is above T2 and this one is
 * at T2, `maxed` = top tier owned. null = the crosspath rule allows the next tier.
 */
export function crosspathState(
  tiers: Tiers,
  path: number,
  shape: PathShape = LEGACY_SHAPE,
): null | 'closed' | 'capped' | 'maxed' {
  const c = canUpgrade(tiers, path, shape);
  if (c.ok) return null;
  if (c.reason === 'maxTier') return 'maxed';
  return (tiers[path] ?? 0) === 0 ? 'closed' : 'capped';
}
