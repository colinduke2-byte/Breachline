/**
 * Profile → the meta-owned fields of `WorldConfig` (PLAN §1.7 "feed the sim"). Pure.
 * Pass the result as `worldConfigFor(content, cfg, extra)`'s `extra`:
 *
 *   createWorld(worldConfigFor(content, cfg, worldInputsFor(profile, content, cfg.mode, settings)), seed)
 *
 * - `unlocks`: player level (shop `locked`, sim `towerLocked`) and per-tower XP (`xpRequired`
 *   T3/T4 gating, sim `upgradeLocked`). The "Unlock all" setting sets `unlockAll`. P5-56:
 *   `xpRates` (`progression.towerXp`) makes XP earned this match count live in the sim.
 * - `research`: owned node ids in content order (`researchForMatch`), → `WorldConfig.research`.
 * - `supportDropInventory`: owned drop counts; the sim caps uses at min(owned, maxPerMatch) and
 *   rejects drops not allowed in Challenges.
 * - Sandbox gets `{}`: the sim default (everything unlocked, no research, no drops).
 *
 * The result is JSON-safe and stored in the match save, so a resumed match is rebuilt with the
 * SAME inputs it started with (later level-ups don't change a running match).
 */
import type { GameMode, Unlocks } from '@sim/world';
import { PROGRESSION, researchForMatch, type ProgressionContent } from './progression';
import type { Profile } from './schema';

export interface MetaWorldInputs {
  unlocks?: Unlocks;
  research?: string[];
  supportDropInventory?: Record<string, number>;
  /**
   * G3 F3: `WorldConfig.hero` (the Loadout pick: an id, null = No hero, absent = every hero).
   * `worldInputsFor` never sets it; the game layer adds the pick (`withLoadoutInputs`).
   */
  hero?: string | null;
}

export function worldInputsFor(
  profile: Readonly<Profile>,
  content: Pick<ProgressionContent, 'research' | 'supportDrops'>,
  mode: GameMode,
  settings: { unlockAll: boolean },
): MetaWorldInputs {
  if (mode === 'sandbox') return {};
  const inventory: Record<string, number> = {};
  for (const d of content.supportDrops) {
    const n = profile.supportDrops[d.id] ?? 0;
    if (n > 0) inventory[d.id] = n;
  }
  return {
    unlocks: {
      unlockAll: settings.unlockAll,
      playerLevel: profile.level,
      towerXp: { ...profile.towerXp },
      // P5-56: XP earned this match counts live (upgrade gates, unlock events)
      xpRates: { ...PROGRESSION.towerXp },
    },
    research: researchForMatch(profile, content),
    supportDropInventory: inventory,
  };
}
