/** Text of an opened daily crate (P5-65). Pure: the overlay only draws these lines. */
import type { CrateReward } from '@meta/dailyReward';
import { dailyReward } from '@data/dailyReward';

export interface CrateLine {
  text: string;
  /** 'good' = a highlight (drop, boost, streak bonus); 'plain' = shards. */
  tone: 'plain' | 'good' | 'warn';
}

/** The reward lines, top to bottom. `dropName` maps a drop id to its display name. */
export function crateLines(r: CrateReward, dropName: (id: string) => string): CrateLine[] {
  const lines: CrateLine[] = [{ text: `+${r.shards} Shards`, tone: 'plain' }];
  if (r.streakBonus)
    lines.push({ text: `Streak bonus: ${r.bonusShards} extra Shards`, tone: 'good' });
  if (r.drop !== null) {
    lines.push(
      r.dropFull
        ? { text: `${dropName(r.drop)} (inventory full, skipped)`, tone: 'warn' }
        : { text: `+1 ${dropName(r.drop)}`, tone: 'good' },
    );
  }
  if (r.xpBoostMatches > 0)
    lines.push({
      text: `XP boost: +${Math.round(dailyReward.xpBoost.bonus * 100)}% for ${r.xpBoostMatches} matches`,
      tone: 'good',
    });
  return lines;
}

/** "Day 3 streak" heading under the crate. */
export const crateHeading = (r: CrateReward): string =>
  r.streak <= 1 ? 'Daily crate' : `Daily crate: ${r.streak}-day streak`;
