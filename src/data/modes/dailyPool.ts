/**
 * Daily Challenge pool (P5-41): everything the daily seed picks from. Data only; the picking
 * logic is src/data/modes/daily.ts.
 *
 * The pools are filtered to what the content bundle actually has, in the order listed here, so
 * new maps and towers (cinder-rift, orbit-nine, gravity, radar, inferno) may be listed before they
 * exist. Adding an id changes later days' picks (the same day is only identical for players on the
 * same content version), which is fine for a local best-score board.
 */
import type { RuleModifiersInput } from '../schemas';

export interface DailyModifier {
  id: string;
  /** Short label for the card ("No selling"). */
  label: string;
  rules: RuleModifiersInput;
  /** Two modifiers of the same group are never picked together (they would overwrite each other). */
  group: string;
}

// TODO(P5-41 / requests.md "unitSpeedMul rule"): "Fast units" needs `RuleModifiers.unitSpeedMul`
// (Opus, schemas.ts + sim). Add `{ id: 'fast-units', label: 'Fast enemies', group: 'speed',
// rules: { unitSpeedMul: 1.25 } }` below once it exists.
export const DAILY_MODIFIERS: readonly DailyModifier[] = [
  { id: 'no-sell', label: 'No selling', group: 'sell', rules: { sellingDisabled: true } },
  { id: 'double-hp', label: '2x enemy HP', group: 'hp', rules: { unitHpMul: 2 } },
  {
    id: 'fortified-bosses',
    label: 'Fortified bosses',
    group: 'boss',
    rules: { forceFortifiedBosses: true },
  },
  {
    id: 'limited-towers',
    label: 'Four random towers',
    group: 'arsenal',
    rules: { randomTowerCount: 4 },
  },
  {
    id: 'no-economy',
    label: 'No economy towers',
    group: 'econ',
    rules: { bannedCategories: ['economy'] },
  },
  { id: 'no-hero', label: 'No hero', group: 'hero', rules: { heroesDisabled: true } },
  {
    id: 'no-drops',
    label: 'No support drops',
    group: 'drops',
    rules: { supportDropsDisabled: true },
  },
  { id: 'fragile-core', label: '40 lives', group: 'lives', rules: { livesOverride: 40 } },
  { id: 'no-life-gain', label: 'No life gain', group: 'lives', rules: { noLifeGain: true } },
  {
    id: 'nonstop',
    label: 'Nonstop rounds',
    group: 'tempo',
    rules: { nonstop: true, forceAutoStart: true },
  },
];

export const DAILY_POOL = {
  /** Offered maps, filtered to the bundle. */
  maps: [
    'dustfall-mine',
    'verdant-hollow',
    'rimeholm-colony',
    'cinder-rift', // P5-20
    'orbit-nine', // P5-21
    'tidewater-docks', // P5-22
  ],
  /** Offered difficulties (Standard ones only). */
  difficulties: ['easy', 'medium', 'hard'],
  /** Rule modifiers per day. */
  modifierCount: 2,
  /** Towers banned per day. */
  bannedCount: 2,
  /** Never banned: the starter tower, so every day has a playable opening. */
  neverBan: ['pulse-turret'],
  /** At least this many towers must stay placeable after the ban. */
  minTowers: 5,
  /** Days of daily records kept locally (src/meta/modeRecords.ts). */
  recordDaysKept: 120,
  /** Prefix of the challenge id: `daily-YYYY-MM-DD`. */
  idPrefix: 'daily-',
  seedSalt: 'breachline-daily-v1',
} as const;
