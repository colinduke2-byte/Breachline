/**
 * Tower Labs state and purchases (P5-63). Pure, no storage: `MetaService` persists `LabLevels`
 * under its own key (`labs`) because `ProfileSchema` (src/data/schemas.ts, Opus-only) has no
 * `labs` field yet; see docs/requests.md "P5-63". A Lab level costs Shards, so a purchase changes
 * the profile (shards) and the levels together: `MetaService.commitLabs` writes both in one
 * transaction.
 */
import { LAB_TUNING, labCost, labNodeId, labs as LABS, type LabDef } from '@data/labs';
import type { Profile } from './schema';

/** Lab id (= tower id) -> level 0..5. Absent = 0. */
export type LabLevels = Readonly<Record<string, number>>;

export type LabRejection = 'unknownLab' | 'maxLevel' | 'notEnoughShards';
export type LabPurchase =
  { ok: true; profile: Profile; levels: LabLevels } | { ok: false; reason: LabRejection };

export function labLevel(levels: LabLevels, labId: string): number {
  return levels[labId] ?? 0;
}

/** Keeps only known Labs with an integer level in 0..max (a hand-edited or stale store is safe). */
export function sanitizeLabLevels(raw: unknown, defs: readonly LabDef[] = LABS): LabLevels {
  const out: Record<string, number> = {};
  if (typeof raw !== 'object' || raw === null) return out;
  for (const lab of defs) {
    const v = (raw as Record<string, unknown>)[lab.id];
    if (typeof v === 'number' && Number.isInteger(v) && v > 0) {
      out[lab.id] = Math.min(v, LAB_TUNING.maxLevel);
    }
  }
  return out;
}

/** Per-Lab maximum of two stores (recovering an unread store never loses a purchase). */
export function mergeLabLevels(a: LabLevels, b: LabLevels): LabLevels {
  const out: Record<string, number> = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) {
    out[id] = Math.max(a[id] ?? 0, b[id] ?? 0);
  }
  return out;
}

/** Shards for the next level of `labId`, or null at max level / unknown Lab. */
export function nextLabCost(levels: LabLevels, labId: string): number | null {
  if (!LABS.some((l) => l.id === labId)) return null;
  const lv = labLevel(levels, labId);
  return lv >= LAB_TUNING.maxLevel ? null : labCost(lv + 1);
}

export function buyLabLevel(
  profile: Profile,
  levels: LabLevels,
  labId: string,
  now: number,
): LabPurchase {
  if (!LABS.some((l) => l.id === labId)) return { ok: false, reason: 'unknownLab' };
  const lv = labLevel(levels, labId);
  if (lv >= LAB_TUNING.maxLevel) return { ok: false, reason: 'maxLevel' };
  const cost = labCost(lv + 1);
  if (profile.shards < cost) return { ok: false, reason: 'notEnoughShards' };
  return {
    ok: true,
    profile: { ...profile, shards: profile.shards - cost, updatedAt: now },
    levels: { ...levels, [labId]: lv + 1 },
  };
}

/** The research-node ids (`lab-<tower>-<n>`) a match gets for these levels, in Lab order. */
export function labNodeIdsFor(levels: LabLevels, defs: readonly LabDef[] = LABS): string[] {
  const ids: string[] = [];
  for (const lab of defs) {
    for (let n = 1; n <= labLevel(levels, lab.id); n++) ids.push(labNodeId(lab.id, n));
  }
  return ids;
}
