/**
 * Loadout screen model (P3-34). Pure: no Phaser, no DOM. Turns the content + profile into the
 * hero and Support Drop options, keeps a pick legal, and writes it into a `MatchConfig`.
 */
import type { ChallengeDef, HeroDef, SupportDropDef } from '@data/schemas';
import type { MatchConfig } from '../../matchContent';
import { LOADOUT_UI } from './config';

export interface LoadoutContent {
  heroes: readonly HeroDef[];
  supportDrops: readonly SupportDropDef[];
  challenges: readonly ChallengeDef[];
}

/** Reads the three lists from any content bundle; missing lists are empty (screens cope). */
export function loadoutContentOf(c: {
  heroes?: readonly HeroDef[] | undefined;
  supportDrops?: readonly SupportDropDef[] | undefined;
  challenges?: readonly ChallengeDef[] | undefined;
}): LoadoutContent {
  return {
    heroes: c.heroes ?? [],
    supportDrops: c.supportDrops ?? [],
    challenges: c.challenges ?? [],
  };
}

export interface HeroOption {
  id: string;
  name: string;
  flavor: string;
  unlockLevel: number;
  locked: boolean;
  /** "Lvl N" when locked, else ''. */
  lockText: string;
  portraitKey: string;
}

export interface DropOption {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  owned: number;
  /** Most that can be brought: min(owned, maxPerMatch, LOADOUT_UI.maxPerDrop). */
  max: number;
}

/** What the player picked. `hero`: an id, null = No hero. `drops`: id -> count (absent = 0). */
export interface Loadout {
  hero: string | null;
  drops: Record<string, number>;
}

/** The rules of the thing being started (a Challenge may switch heroes or drops off). */
export interface LoadoutRules {
  challenge: ChallengeDef | null;
}

export const rulesFor = (challenge: ChallengeDef | null): LoadoutRules => ({ challenge });

export function heroOptions(
  heroes: readonly HeroDef[],
  playerLevel: number,
  unlockAll: boolean,
): HeroOption[] {
  return heroes.map((h) => {
    const locked = !unlockAll && h.unlockLevel > playerLevel;
    return {
      id: h.id,
      name: h.name,
      flavor: h.flavor,
      unlockLevel: h.unlockLevel,
      locked,
      lockText: locked ? `Lvl ${h.unlockLevel}` : '',
      portraitKey: h.portraitKey ?? h.visualKey,
    };
  });
}

export const heroesAllowed = (rules: LoadoutRules): boolean =>
  !rules.challenge?.rules.heroesDisabled;

export const dropsAllowed = (rules: LoadoutRules): boolean =>
  !rules.challenge?.rules.supportDropsDisabled;

/** Owned drops that may be brought; Challenges hide `allowedInChallenges: false` drops (Cash Crate). */
export function dropOptions(
  drops: readonly SupportDropDef[],
  owned: Readonly<Record<string, number>>,
  rules: LoadoutRules,
): DropOption[] {
  if (!dropsAllowed(rules)) return [];
  const out: DropOption[] = [];
  for (const d of drops) {
    if (rules.challenge && !d.allowedInChallenges) continue;
    const n = owned[d.id] ?? 0;
    if (n <= 0) continue;
    out.push({
      id: d.id,
      name: d.name,
      description: d.description,
      iconKey: d.iconKey,
      owned: n,
      max: Math.min(n, d.maxPerMatch, LOADOUT_UI.maxPerDrop),
    });
  }
  return out;
}

/**
 * Default pick: the first unlocked hero (else No hero) and every owned drop at its max.
 */
export function defaultLoadout(
  heroes: readonly HeroOption[],
  drops: readonly DropOption[],
): Loadout {
  const first = heroes.find((h) => !h.locked);
  return {
    hero: first ? first.id : null,
    drops: Object.fromEntries(drops.map((d) => [d.id, d.max])),
  };
}

/** Keeps a remembered pick legal for the options now on screen (locked or removed things drop out). */
export function clampLoadout(
  l: Loadout | null,
  heroes: readonly HeroOption[],
  drops: readonly DropOption[],
): Loadout {
  if (!l) return defaultLoadout(heroes, drops);
  const hero =
    l.hero === null ? null : heroes.some((h) => h.id === l.hero && !h.locked) ? l.hero : null;
  const out: Record<string, number> = {};
  for (const d of drops) {
    const n = Math.floor(l.drops[d.id] ?? 0);
    out[d.id] = Math.max(0, Math.min(d.max, n));
  }
  return { hero, drops: out };
}

/** +1 / -1 on a drop count, clamped to 0..max. */
export function stepDrop(l: Loadout, drop: DropOption, delta: number): Loadout {
  const n = Math.max(0, Math.min(drop.max, (l.drops[drop.id] ?? 0) + delta));
  return { ...l, drops: { ...l.drops, [drop.id]: n } };
}

/** The `MatchConfig` for Start: hero and the non-zero drop counts (JSON-safe, saved with the match). */
export function withLoadout(cfg: Readonly<MatchConfig>, l: Loadout): MatchConfig {
  const drops: Record<string, number> = {};
  for (const [id, n] of Object.entries(l.drops)) if (n > 0) drops[id] = n;
  return { ...cfg, heroId: l.hero, drops };
}

export type ChallengeRow = {
  challenge: ChallengeDef;
  difficultyName: string;
};

/** Challenge rows for the list (data order). */
export function challengeRows(
  challenges: readonly ChallengeDef[],
  difficultyName: (id: string) => string,
): ChallengeRow[] {
  return challenges.map((challenge) => ({
    challenge,
    difficultyName: difficultyName(challenge.difficulty),
  }));
}

/** The `MatchConfig` that plays `challenge` on `mapId` (difficulty comes from the challenge). */
export function challengeConfig(mapId: string, challenge: ChallengeDef): MatchConfig {
  return {
    mapId,
    difficultyId: challenge.difficulty,
    mode: 'challenge',
    challengeId: challenge.id,
  };
}

/**
 * P5-53: x positions and card width for the hero row (`count` cards including "No hero"). Cards
 * keep the configured width while they fit in `heroRow.maxW`, then shrink (never below minCardW).
 */
export function heroRowLayout(
  count: number,
  screenW: number,
): { cardW: number; gap: number; xs: number[] } {
  const { heroCard, heroRow } = LOADOUT_UI;
  const n = Math.max(1, count);
  let gap: number = heroCard.gap;
  let cardW: number = heroCard.w;
  if (n * cardW + (n - 1) * gap > heroRow.maxW) {
    gap = heroRow.minGap;
    cardW = Math.max(heroRow.minCardW, Math.floor((heroRow.maxW - (n - 1) * gap) / n));
  }
  const rowW = n * cardW + (n - 1) * gap;
  const left = (screenW - rowW) / 2;
  return { cardW, gap, xs: Array.from({ length: n }, (_, i) => left + i * (cardW + gap)) };
}
