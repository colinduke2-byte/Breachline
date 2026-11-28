/**
 * Sample meta data for UI work (match-end screen, profile, research, HudPreview, mockPort).
 * Built with the REAL progression functions from a small inline content stub, so the shapes and
 * numbers always match what the game produces. Reference example for the Sonnet UI cards:
 * render these, don't hand-write summaries.
 */
import { difficulties } from '@data/difficulties';
import { standardContent } from '@data/standard';
import type { GameContent, TowerDef } from '@data/schemas';
import { defaultProfile } from './profile';
import { applyMatchOutcome, type MatchEndSummary, type MatchOutcome } from './progression';
import type { Profile } from './schema';

/** The progression-relevant part of the standard content (tower data is already parsed-shape). */
const content = {
  towers: (standardContent.towers ?? []) as unknown as TowerDef[],
  heroes: [],
  difficulties,
  research: [],
  supportDrops: [],
  challenges: [],
} satisfies Pick<
  GameContent,
  'towers' | 'heroes' | 'difficulties' | 'research' | 'supportDrops' | 'challenges'
>;

const base: MatchOutcome = {
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'standard',
  result: 'won',
  round: 60,
  finalRound: 60,
  towerPops: { 'pulse-turret': 2400, 'rail-sniper': 900 },
  towerCash: {},
};

/** A profile after a first Easy win: level 3, some Pulse XP, one bronze medal. */
export const SAMPLE_PROFILE: Profile = applyMatchOutcome(
  { ...defaultProfile(0), xp: 250 },
  { ...base, difficultyId: 'easy', finalRound: 40, round: 40, towerPops: { 'pulse-turret': 900 } },
  content,
  0,
).profile;

/** First Medium win: level-ups, unlocks, a new silver medal, Pulse T3 opened. */
export const SAMPLE_SUMMARY_WIN: MatchEndSummary = applyMatchOutcome(
  SAMPLE_PROFILE,
  base,
  content,
  0,
).summary;

/** A loss on round 23 (no medal, no level-up). */
export const SAMPLE_SUMMARY_LOSS: MatchEndSummary = applyMatchOutcome(
  SAMPLE_PROFILE,
  { ...base, result: 'lost', round: 23, towerPops: { 'pulse-turret': 300 } },
  content,
  0,
).summary;

/** Sandbox: `awarded` false; the screen shows "Sandbox: no rewards". */
export const SAMPLE_SUMMARY_SANDBOX: MatchEndSummary = applyMatchOutcome(
  SAMPLE_PROFILE,
  { ...base, mode: 'sandbox' },
  content,
  0,
).summary;
