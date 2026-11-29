/**
 * Meta progression math (PLAN §1.7). Pure functions over a `Profile`, the content bundle and the
 * progression table (`src/data/progression.ts`, validated here at import). Nothing here reads a
 * clock, storage or the DOM; callers pass `now`.
 *
 * Match end: `applyMatchOutcome(profile, outcome, content, now)` → `{ profile, summary }`.
 * The summary (`MatchEndSummary`) is everything the match-end screen shows; it is plain data.
 *
 * Rounds survived: a win survived every round (`finalRound`); a loss on round r survived r - 1;
 * a Freeplay run that ends on round r survived r - 1 - finalRound EXTRA rounds (the win itself
 * was paid when it happened, see `MatchResultKind`).
 */
import { progression as progressionData } from '@data/progression';
import { DIFFICULTY_MEDAL_STYLE, MEDAL_ART_FALLBACK } from '@data/difficulties';
import type { GameContent } from '@data/schemas';
import type { GameMode } from '@sim/world';
import { towerXpFrom } from '@sim/towerXp'; // P5-56
import { ProgressionSchema, type MedalRecord, type Profile, type Progression } from './schema';

/** The validated table. Importing this module throws if `src/data/progression.ts` is invalid. */
export const PROGRESSION: Progression = ProgressionSchema.parse(progressionData);

/** P5-62: bonus research points. P5-58: part of the validated table (`ProgressionSchema`). */
export const RESEARCH_BONUS: Progression['researchBonus'] = PROGRESSION.researchBonus;

/** The content fields progression reads (a `GameContent` fits). */
export type ProgressionContent = Pick<
  GameContent,
  'towers' | 'heroes' | 'difficulties' | 'research' | 'supportDrops' | 'challenges'
>;

// ── levels ─────────────────────────────────────────────────────────────────────────────────

/** Player level for a total XP (1..maxLevel). */
export function levelForXp(
  xp: number,
  t: Pick<Progression, 'levelXp' | 'maxLevel'> = PROGRESSION,
): number {
  let level = 1;
  for (let i = 0; i < t.levelXp.length; i++) if (xp >= (t.levelXp[i] ?? Infinity)) level = i + 2;
  return Math.min(level, t.maxLevel);
}

/** Total XP at which `level` is reached (0 for level 1). */
export function xpForLevel(level: number, t: Progression = PROGRESSION): number {
  if (level <= 1) return 0;
  return t.levelXp[Math.min(level, t.maxLevel) - 2] ?? 0;
}

export interface LevelProgress {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level spans; null at max level. */
  span: number | null;
}

/** For an XP bar: where `xp` sits inside its level. */
export function levelProgress(xp: number, t: Progression = PROGRESSION): LevelProgress {
  const level = levelForXp(xp, t);
  const base = xpForLevel(level, t);
  if (level >= t.maxLevel) return { level, into: xp - base, span: null };
  return { level, into: xp - base, span: xpForLevel(level + 1, t) - base };
}

// ── unlocks ────────────────────────────────────────────────────────────────────────────────

export interface UnlockInfo {
  kind: 'tower' | 'hero';
  id: string;
  name: string;
  level: number;
}

/** Towers and heroes whose `unlockLevel` is in (fromLevel, toLevel], in content order. */
export function unlocksBetween(
  content: Pick<ProgressionContent, 'towers' | 'heroes'>,
  fromLevel: number,
  toLevel: number,
): UnlockInfo[] {
  const out: UnlockInfo[] = [];
  for (const t of content.towers)
    if (t.unlockLevel > fromLevel && t.unlockLevel <= toLevel)
      out.push({ kind: 'tower', id: t.id, name: t.name, level: t.unlockLevel });
  for (const h of content.heroes)
    if (h.unlockLevel > fromLevel && h.unlockLevel <= toLevel)
      out.push({ kind: 'hero', id: h.id, name: h.name, level: h.unlockLevel });
  return out.sort((a, b) => a.level - b.level);
}

/** Is a tower / hero unlocked for this profile (or by the "Unlock all" setting)? */
export function isUnlocked(
  content: Pick<ProgressionContent, 'towers' | 'heroes'>,
  profile: Pick<Profile, 'level'>,
  id: string,
  unlockAll = false,
): boolean {
  if (unlockAll) return true;
  const def = content.towers.find((t) => t.id === id) ?? content.heroes.find((h) => h.id === id);
  return def ? def.unlockLevel <= profile.level : false;
}

// ── medals ─────────────────────────────────────────────────────────────────────────────────

export interface MedalRef {
  mapId: string;
  difficultyId: string;
  mode: GameMode;
  challengeId?: string;
}

/** `map/difficulty/standard` or `map/challenge/<challengeId>`. Sandbox has no medals. */
export function medalKey(r: MedalRef): string {
  return r.mode === 'challenge'
    ? `${r.mapId}/challenge/${r.challengeId ?? ''}`
    : `${r.mapId}/${r.difficultyId}/${r.mode}`;
}

/** The medal kind a win of `r` earns (`medal-<kind>` art), or null (sandbox, unknown difficulty). */
export function medalKindFor(r: MedalRef, t: Progression = PROGRESSION): string | null {
  if (r.mode === 'challenge') return 'challenge';
  if (r.mode !== 'standard') return null;
  const direct = t.medals[r.difficultyId];
  if (direct) return direct;
  // P5-64: Breach has a style tier of its own (black border) but borrows the gold art for now.
  const style = DIFFICULTY_MEDAL_STYLE[r.difficultyId];
  return style ? (MEDAL_ART_FALLBACK[style] ?? style) : null;
}

/** The medal earned on `r`, or null. For map-select badges. */
export function medalEarned(
  profile: Pick<Profile, 'medals'>,
  r: MedalRef,
  t: Progression = PROGRESSION,
): string | null {
  const rec = profile.medals[medalKey(r)];
  return rec && rec.wins > 0 ? medalKindFor(r, t) : null;
}

/** PLAN §1.8: a map's Challenges need a Standard win on `challengeUnlockDifficulty` there. */
export function challengesUnlocked(
  profile: Pick<Profile, 'medals'>,
  mapId: string,
  t: Progression = PROGRESSION,
): boolean {
  const rec =
    profile.medals[
      medalKey({ mapId, difficultyId: t.challengeUnlockDifficulty, mode: 'standard' })
    ];
  return !!rec && rec.wins > 0;
}

// ── research ───────────────────────────────────────────────────────────────────────────────

export interface ResearchPoints {
  total: number;
  spent: number;
  available: number;
}

/**
 * Bonus points from medals (P5-62): `RESEARCH_BONUS.pointsPerMap` for every map that has a win
 * on a Standard difficulty whose medal kind is `RESEARCH_BONUS.medalKind` (Hard = gold), once
 * per map however many times it was won. Keys are `map/difficulty/standard` (`medalKey`).
 */
export function medalBonusPoints(
  profile: Pick<Profile, 'medals'>,
  t: Progression = PROGRESSION,
): number {
  const maps = new Set<string>();
  for (const [key, rec] of Object.entries(profile.medals)) {
    if (rec.wins <= 0) continue;
    const [mapId, difficultyId, mode] = key.split('/');
    if (!mapId || !difficultyId || mode !== 'standard') continue;
    if (t.medals[difficultyId] === t.researchBonus.medalKind) maps.add(mapId);
  }
  return maps.size * t.researchBonus.pointsPerMap; // P5-58: from the table
}

/** Every research point the profile has earned: per level plus medal bonuses. */
export function researchPointsTotal(
  profile: Pick<Profile, 'level' | 'medals'>,
  t: Progression = PROGRESSION,
): number {
  return profile.level * t.researchPointsPerLevel + medalBonusPoints(profile, t);
}

/**
 * The owned research that is LEGAL in this content, in purchase order: nodes that exist, whose
 * `requires` are all kept before them, and whose running cost fits `researchPointsTotal`. Anything
 * else (a removed node, a broken chain, an over-budget save from a changed tree) is dropped,
 * which refunds it. Old profiles keep every point they spent on nodes that still stand.
 */
export function legalResearch(
  profile: Pick<Profile, 'level' | 'research' | 'medals'>,
  content: Pick<ProgressionContent, 'research'>,
  t: Progression = PROGRESSION,
): string[] {
  const budget = researchPointsTotal(profile, t);
  const byId = new Map(content.research.map((n) => [n.id, n]));
  const kept: string[] = [];
  const keptSet = new Set<string>();
  let spent = 0;
  // Rescan from the start after every keep: a requirement bought later in the list still counts,
  // and earlier purchases win the budget.
  const pending = [...new Set(profile.research)].filter((id) => byId.has(id));
  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < pending.length; i++) {
      const node = byId.get(pending[i] as string);
      if (!node || node.requires.some((r) => !keptSet.has(r)) || spent + node.cost > budget)
        continue;
      kept.push(node.id);
      keptSet.add(node.id);
      spent += node.cost;
      pending.splice(i, 1);
      i = -1; // restart so earlier purchases keep priority for the budget
      progress = true;
    }
  }
  return kept;
}

/** Points: per player level plus medal bonuses; spent = sum of the legal owned node costs. */
export function researchPoints(
  profile: Pick<Profile, 'level' | 'research'> & Partial<Pick<Profile, 'medals'>>,
  content: Pick<ProgressionContent, 'research'>,
  t: Progression = PROGRESSION,
): ResearchPoints {
  const full = { ...profile, medals: profile.medals ?? {} };
  const total = researchPointsTotal(full, t);
  let spent = 0;
  for (const id of legalResearch(full, content, t))
    spent += content.research.find((n) => n.id === id)?.cost ?? 0;
  return { total, spent, available: Math.max(0, total - spent) };
}

export type ResearchRejection = 'unknownNode' | 'owned' | 'requiresMissing' | 'notEnoughPoints';

export function canBuyResearch(
  profile: Pick<Profile, 'level' | 'research'> & Partial<Pick<Profile, 'medals'>>,
  content: Pick<ProgressionContent, 'research'>,
  nodeId: string,
  t: Progression = PROGRESSION,
): ResearchRejection | null {
  const node = content.research.find((n) => n.id === nodeId);
  if (!node) return 'unknownNode';
  if (profile.research.includes(nodeId)) return 'owned';
  if (node.requires.some((r) => !profile.research.includes(r))) return 'requiresMissing';
  if (researchPoints(profile, content, t).available < node.cost) return 'notEnoughPoints';
  return null;
}

export type Purchase =
  { ok: true; profile: Profile } | { ok: false; reason: ResearchRejection | SupportDropRejection };

export function buyResearch(
  profile: Profile,
  content: Pick<ProgressionContent, 'research'>,
  nodeId: string,
  now: number,
  t: Progression = PROGRESSION,
): Purchase {
  const reason = canBuyResearch(profile, content, nodeId, t);
  if (reason) return { ok: false, reason };
  return {
    ok: true,
    profile: { ...profile, research: [...profile.research, nodeId], updatedAt: now },
  };
}

/** Refund every research point (a full respec). */
export function resetResearch(profile: Profile, now: number): Profile {
  return { ...profile, research: [], updatedAt: now };
}

/**
 * Research node ids to pass to `WorldConfig.research`: owned nodes that exist in this content,
 * in CONTENT order (deterministic regardless of purchase order). Unknown ids are dropped, so a
 * removed node can't crash `createWorld`.
 */
export function researchForMatch(
  profile: Pick<Profile, 'research'> & Partial<Pick<Profile, 'level' | 'medals'>>,
  content: Pick<ProgressionContent, 'research'>,
): string[] {
  // P5-62: only legal research counts (requires + budget), so a hand-edited or stale save can't
  // exceed what the tree allows. Profiles without a level (tests) skip the budget check.
  const owned = new Set(
    profile.level === undefined
      ? profile.research
      : legalResearch({ ...profile, level: profile.level, medals: profile.medals ?? {} }, content),
  );
  return content.research.filter((n) => owned.has(n.id)).map((n) => n.id);
}

// ── support drops ──────────────────────────────────────────────────────────────────────────

export type SupportDropRejection = 'unknownDrop' | 'notEnoughShards' | 'inventoryFull';

export function buySupportDrop(
  profile: Profile,
  content: Pick<ProgressionContent, 'supportDrops'>,
  dropId: string,
  now: number,
  t: Progression = PROGRESSION,
): Purchase {
  const def = content.supportDrops.find((d) => d.id === dropId);
  if (!def) return { ok: false, reason: 'unknownDrop' };
  const owned = profile.supportDrops[dropId] ?? 0;
  if (owned >= t.supportDropMaxOwned) return { ok: false, reason: 'inventoryFull' };
  if (profile.shards < def.shardCost) return { ok: false, reason: 'notEnoughShards' };
  return {
    ok: true,
    profile: {
      ...profile,
      shards: profile.shards - def.shardCost,
      supportDrops: { ...profile.supportDrops, [dropId]: owned + 1 },
      updatedAt: now,
    },
  };
}

/** Remove drops used in a match from the inventory (never below 0). */
export function consumeSupportDrops(
  profile: Profile,
  used: Readonly<Record<string, number>>,
  now: number,
): Profile {
  let changed = false;
  const inv = { ...profile.supportDrops };
  for (const [id, n] of Object.entries(used)) {
    if (n <= 0) continue;
    inv[id] = Math.max(0, (inv[id] ?? 0) - n);
    changed = true;
  }
  return changed ? { ...profile, supportDrops: inv, updatedAt: now } : profile;
}

// ── match end ──────────────────────────────────────────────────────────────────────────────

/**
 * - `won`: the final round was cleared (paid once, when `gameWon` fires).
 * - `lost`: lives ran out before a win.
 * - `freeplayEnd`: lives ran out in Freeplay, after a win that was already paid; only the extra
 *   rounds are paid (XP + shards, no medal, no win bonus).
 */
export type MatchResultKind = 'won' | 'lost' | 'freeplayEnd';

export interface MatchOutcome extends MedalRef {
  result: MatchResultKind;
  /** `world.state.round` when the match ended. */
  round: number;
  /** The difficulty's final round (`world.content.difficulty.finalRound`). */
  finalRound: number;
  /** Layers popped per tower TYPE since the last award (tower XP source). */
  towerPops: Readonly<Record<string, number>>;
  /** $ paid out per economy tower TYPE since the last award (tower XP source). */
  towerCash: Readonly<Record<string, number>>;
  // P5-56
  /**
   * Tower XP to pay per type, already computed by the sim (`world.towerXpEarned` minus what an
   * earlier award of the match paid). Set = used as is (pops then only feed `stats.pops`);
   * omitted = computed from `towerPops` / `towerCash` (`towerXpGain`).
   */
  towerXpGained?: Readonly<Record<string, number>>;
  // end P5-56
}

export interface TierUnlock {
  /** P6-00: 0 = A, 1 = B, 2 = C. */
  path: 0 | 1 | 2;
  /** 1-based tier (3 = T3). */
  tier: number;
  name: string;
}

export interface TowerXpGain {
  type: string;
  name: string;
  gained: number;
  before: number;
  after: number;
  tiersUnlocked: TierUnlock[];
}

/** What the match-end screen renders. Plain data; `awarded` false = nothing changed (Sandbox). */
export interface MatchEndSummary {
  awarded: boolean;
  result: MatchResultKind;
  roundsSurvived: number;
  xp: {
    gained: number;
    before: number;
    after: number;
    levelBefore: number;
    levelAfter: number;
    /** The XP bar after the match. */
    progress: LevelProgress;
  };
  /** Each level reached this match, ascending (empty = no level-up). */
  levelUps: number[];
  researchPointsGained: number;
  unlocks: UnlockInfo[];
  shards: { base: number; firstWinBonus: number; total: number; balance: number };
  /** The medal of a win (`isNew` = first win on this key), else null. */
  medal: { kind: string; key: string; isNew: boolean } | null;
  /** Tower types that gained XP, in content order. */
  towers: TowerXpGain[];
  /**
   * G3 F4: this award was already paid (a save replayed after its award was committed). Nothing
   * changed; `awarded` is false. The match-end card may say "Rewards already received".
   */
  alreadyPaid?: true;
}

/** Rounds the outcome pays for (see `MatchResultKind`). */
export function roundsSurvived(o: Pick<MatchOutcome, 'result' | 'round' | 'finalRound'>): number {
  if (o.result === 'won') return Math.max(o.round, o.finalRound);
  if (o.result === 'lost') return Math.max(0, o.round - 1);
  return Math.max(0, o.round - 1 - o.finalRound);
}

/** Does this mode pay XP, shards and medals? (Sandbox doesn't.) */
export const awardsProgress = (mode: GameMode): boolean =>
  mode === 'standard' || mode === 'challenge';

/** Player XP for an outcome. */
export function matchXp(o: MatchOutcome, t: Progression = PROGRESSION): number {
  if (!awardsProgress(o.mode)) return 0;
  const m = t.matchXp;
  const mul =
    (m.difficultyMul[o.difficultyId] ?? 1) * (o.mode === 'challenge' ? m.challengeMul : 1);
  const r = roundsSurvived(o);
  if (o.result === 'freeplayEnd') return Math.round(m.freeplayPerRound * r * mul);
  return Math.round((m.perRound * r + (o.result === 'won' ? m.winBonus : 0)) * mul);
}

/** Shards for an outcome: base × difficulty (P5-58: or challenge) `shardMultiplier`, + first-win bonus (flat). */
export function matchShards(
  o: MatchOutcome,
  content: Pick<ProgressionContent, 'difficulties'> &
    Partial<Pick<ProgressionContent, 'challenges'>>,
  firstWin: boolean,
  t: Progression = PROGRESSION,
): { base: number; firstWinBonus: number } {
  if (!awardsProgress(o.mode)) return { base: 0, firstWinBonus: 0 };
  const s = t.shards;
  // P5-58: a challenge's own `shardMultiplier` (Boss Rush) replaces the difficulty's
  const chMul =
    o.mode === 'challenge'
      ? content.challenges?.find((c) => c.id === o.challengeId)?.shardMultiplier
      : undefined;
  const mul =
    chMul ?? content.difficulties.find((d) => d.id === o.difficultyId)?.shardMultiplier ?? 1;
  const r = roundsSurvived(o);
  const raw =
    o.result === 'freeplayEnd'
      ? s.freeplayPerRound * r
      : s.perRound * r + (o.result === 'won' ? s.winBonus : 0);
  const bonus =
    o.result === 'won' && firstWin
      ? o.mode === 'challenge'
        ? s.challengeFirstWin
        : (s.firstWin[o.difficultyId] ?? 0)
      : 0;
  return { base: Math.round(raw * mul), firstWinBonus: bonus };
}

/** Tower XP a type earns from one match's pops and payouts (capped per match). */
export function towerXpGain(pops: number, cash: number, t: Progression = PROGRESSION): number {
  return towerXpFrom(pops, cash, t.towerXp); // P5-56: the sim's formula (src/sim/towerXp.ts)
}

/**
 * Apply a finished match to a profile. Pure: returns the new profile and the summary.
 * Does NOT consume Support Drops (see `consumeSupportDrops`; the session does both).
 */
export function applyMatchOutcome(
  profile: Profile,
  o: MatchOutcome,
  content: ProgressionContent,
  now: number,
  t: Progression = PROGRESSION,
  /** P5-65: XP multiplier from the daily crate's boost token (1 = none). */
  xpMul = 1,
): { profile: Profile; summary: MatchEndSummary } {
  const survived = roundsSurvived(o);
  const before = profile.xp;
  const levelBefore = levelForXp(before, t);
  if (!awardsProgress(o.mode)) {
    return {
      profile,
      summary: {
        awarded: false,
        result: o.result,
        roundsSurvived: survived,
        xp: {
          gained: 0,
          before,
          after: before,
          levelBefore,
          levelAfter: levelBefore,
          progress: levelProgress(before, t),
        },
        levelUps: [],
        researchPointsGained: 0,
        unlocks: [],
        shards: { base: 0, firstWinBonus: 0, total: 0, balance: profile.shards },
        medal: null,
        towers: [],
      },
    };
  }

  const gained = xpMul === 1 ? matchXp(o, t) : Math.round(matchXp(o, t) * xpMul);
  const after = before + gained;
  const levelAfter = levelForXp(after, t);
  const levelUps: number[] = [];
  for (let l = levelBefore + 1; l <= levelAfter; l++) levelUps.push(l);
  const unlocks = unlocksBetween(content, levelBefore, levelAfter);

  // medal + first win
  const key = medalKey(o);
  const prev: MedalRecord | undefined = profile.medals[key];
  const won = o.result === 'won';
  const firstWin = won && (prev?.wins ?? 0) === 0;
  const kind = won ? medalKindFor(o, t) : null;
  const medals = { ...profile.medals };
  if (o.result !== 'freeplayEnd') {
    medals[key] = {
      wins: (prev?.wins ?? 0) + (won ? 1 : 0),
      bestRound: Math.max(prev?.bestRound ?? 0, o.round),
    };
  } else if (prev) {
    medals[key] = { ...prev, bestRound: Math.max(prev.bestRound, o.round) };
  }

  const sh = matchShards(o, content, firstWin, t);
  const shardTotal = sh.base + sh.firstWinBonus;

  // tower XP (content order)
  const towerXp = { ...profile.towerXp };
  const towers: TowerXpGain[] = [];
  let pops = 0;
  for (const def of content.towers) {
    const p = o.towerPops[def.id] ?? 0;
    const c = o.towerCash[def.id] ?? 0;
    pops += p;
    const g = o.towerXpGained ? (o.towerXpGained[def.id] ?? 0) : towerXpGain(p, c, t); // P5-56
    if (g <= 0) continue;
    const b = towerXp[def.id] ?? 0;
    const a = b + g;
    towerXp[def.id] = a;
    const tiersUnlocked: TierUnlock[] = [];
    def.paths.forEach((path, pi) =>
      path.tiers.forEach((tier, ti) => {
        if (tier.xpRequired > b && tier.xpRequired <= a)
          tiersUnlocked.push({ path: pi as 0 | 1 | 2, tier: ti + 1, name: tier.name }); // P6-00
      }),
    );
    towers.push({ type: def.id, name: def.name, gained: g, before: b, after: a, tiersUnlocked });
  }

  const st = profile.stats;
  const newProfile: Profile = {
    ...profile,
    updatedAt: now,
    xp: after,
    level: levelAfter,
    shards: profile.shards + shardTotal,
    towerXp,
    unlocks: [...new Set([...profile.unlocks, ...unlocks.map((u) => u.id)])],
    medals,
    stats: {
      matches: st.matches + (o.result === 'freeplayEnd' ? 0 : 1),
      wins: st.wins + (won ? 1 : 0),
      losses: st.losses + (o.result === 'lost' ? 1 : 0),
      roundsSurvived: st.roundsSurvived + survived,
      pops: st.pops + pops,
      xpEarned: st.xpEarned + gained,
      shardsEarned: st.shardsEarned + shardTotal,
      bestRound: Math.max(st.bestRound, o.round),
    },
  };

  return {
    profile: newProfile,
    summary: {
      awarded: true,
      result: o.result,
      roundsSurvived: survived,
      xp: { gained, before, after, levelBefore, levelAfter, progress: levelProgress(after, t) },
      levelUps,
      researchPointsGained:
        (levelAfter - levelBefore) * t.researchPointsPerLevel +
        (medalBonusPoints(newProfile, t) - medalBonusPoints(profile, t)),
      unlocks,
      shards: {
        base: sh.base,
        firstWinBonus: sh.firstWinBonus,
        total: shardTotal,
        balance: newProfile.shards,
      },
      medal: kind ? { kind, key, isNew: firstWin } : null,
      towers,
    },
  };
}

// P5-56 (Orchestrator decision) ── quitting pays tower XP, like BTD5 ─────────────────────────
/**
 * Add tower XP only (a quit, a Restart, or a stale save replaced by a new match): no match XP,
 * shards, medals or stats. `gains` = XP per tower type earned since the match's last payment.
 * Unknown types (heroes, removed towers) and non-positive gains are ignored. Pure.
 */
export function applyTowerXpOnly(
  profile: Profile,
  gains: Readonly<Record<string, number>>,
  /** Filters `gains` to known tower ids; null = trust the keys (sim counters hold towers only). */
  content: Pick<ProgressionContent, 'towers'> | null,
  now: number,
): Profile {
  const towerXp = { ...profile.towerXp };
  let changed = false;
  const ids = content ? content.towers.map((d) => d.id) : Object.keys(gains);
  for (const id of ids) {
    const g = Math.floor(gains[id] ?? 0);
    if (g <= 0) continue;
    towerXp[id] = (towerXp[id] ?? 0) + g;
    changed = true;
  }
  return changed ? { ...profile, updatedAt: now, towerXp } : profile;
}
// end P5-56
