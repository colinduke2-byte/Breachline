/**
 * Profile screen view models (P3-22). Pure functions over a `Profile` and the content lists, so
 * the Phaser scene only draws. Numbers come from the profile, the content (`unlockLevel`,
 * `xpRequired`, `shardCost`, `maxPerMatch`) and `src/data/progression.ts`; none are invented here.
 */
import type { Profile } from '@meta/schema';
import {
  buySupportDrop,
  levelProgress,
  PROGRESSION,
  type ProgressionContent,
} from '@meta/progression';

interface TierLike {
  xpRequired?: number;
}
/** The tower fields the profile reads (a parsed `TowerDef` or an authoring input both fit). */
export interface TowerLike {
  id: string;
  name: string;
  unlockLevel?: number;
  visualKey: string;
  paths: readonly { tiers: readonly TierLike[] }[];
}
export interface HeroLike {
  id: string;
  name: string;
  unlockLevel?: number;
  visualKey: string;
}
export interface DropLike {
  id: string;
  name: string;
  description: string;
  shardCost: number;
  maxPerMatch: number;
  iconKey: string;
}
export interface ProfileContent {
  towers: readonly TowerLike[];
  heroes: readonly HeroLike[];
  supportDrops: readonly DropLike[];
}

/** Tier index (0-based) of the first XP-gated upgrade tier (T3) and the second (T4). */
const GATED_TIERS = [2, 3] as const;

export const fmtInt = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ── level / XP ─────────────────────────────────────────────────────────────────────────────

export interface LevelView {
  level: number;
  maxed: boolean;
  /** 0..1 fill of the XP bar (1 at max level). */
  frac: number;
  label: string;
}

export function levelView(profile: Pick<Profile, 'xp'>): LevelView {
  const p = levelProgress(profile.xp);
  if (p.span === null)
    return { level: p.level, maxed: true, frac: 1, label: `MAX  |  ${fmtInt(profile.xp)} XP` };
  return {
    level: p.level,
    maxed: false,
    frac: Math.max(0, Math.min(1, p.into / p.span)),
    label: `${fmtInt(p.into)} / ${fmtInt(p.span)} XP to level ${p.level + 1}`,
  };
}

export function statRows(profile: Pick<Profile, 'stats' | 'xp'>): [string, string][] {
  const s = profile.stats;
  return [
    ['Matches', fmtInt(s.matches)],
    ['Wins / losses', `${fmtInt(s.wins)} / ${fmtInt(s.losses)}`],
    ['Best round', fmtInt(s.bestRound)],
    ['Rounds survived', fmtInt(s.roundsSurvived)],
    ['Swarm popped', fmtInt(s.pops)],
    ['Total XP', fmtInt(profile.xp)],
    ['Shards earned', fmtInt(s.shardsEarned)],
  ];
}

// ── towers ─────────────────────────────────────────────────────────────────────────────────

export interface TierGate {
  tier: 3 | 4;
  need: number;
  /** 0..1 progress of the tower's XP toward `need`. */
  frac: number;
  done: boolean;
}

export interface UnlockRow {
  kind: 'tower' | 'hero';
  id: string;
  name: string;
  iconKey: string;
  unlockLevel: number;
  unlocked: boolean;
  xp: number;
  /** Empty for heroes (their XP is per match). */
  gates: TierGate[];
}

function gateFor(tower: TowerLike, tierIdx: number, xp: number): TierGate {
  let need = 0;
  for (const p of tower.paths) need = Math.max(need, p.tiers[tierIdx]?.xpRequired ?? 0);
  const done = xp >= need;
  return {
    tier: (tierIdx + 1) as 3 | 4,
    need,
    frac: need <= 0 ? 1 : Math.max(0, Math.min(1, xp / need)),
    done,
  };
}

/** Towers then heroes, in content order, each with unlock state and tier-gate progress. */
export function unlockRows(
  content: Pick<ProfileContent, 'towers' | 'heroes'>,
  profile: Pick<Profile, 'level' | 'towerXp'>,
  unlockAll = false,
): UnlockRow[] {
  const rows: UnlockRow[] = [];
  for (const t of content.towers) {
    const xp = profile.towerXp[t.id] ?? 0;
    rows.push({
      kind: 'tower',
      id: t.id,
      name: t.name,
      iconKey: t.visualKey,
      unlockLevel: t.unlockLevel ?? 1,
      unlocked: unlockAll || (t.unlockLevel ?? 1) <= profile.level,
      xp,
      gates: GATED_TIERS.map((i) => gateFor(t, i, xp)),
    });
  }
  for (const h of content.heroes) {
    rows.push({
      kind: 'hero',
      id: h.id,
      name: h.name,
      iconKey: h.visualKey,
      unlockLevel: h.unlockLevel ?? 1,
      unlocked: unlockAll || (h.unlockLevel ?? 1) <= profile.level,
      xp: 0,
      gates: [],
    });
  }
  return rows;
}

// ── Support Drop shop ──────────────────────────────────────────────────────────────────────

export const DROP_REJECT_TEXT: Readonly<Record<string, string>> = {
  unknownDrop: 'That drop is not for sale.',
  notEnoughShards: 'Not enough Shards.',
  inventoryFull: 'You are carrying the most you can.',
};

export interface DropRow {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  cost: number;
  owned: number;
  /** Most that can be used in one match. */
  perMatch: number;
  affordable: boolean;
  full: boolean;
}

export function dropRows(
  content: Pick<ProfileContent, 'supportDrops'>,
  profile: Pick<Profile, 'shards' | 'supportDrops'>,
): DropRow[] {
  return content.supportDrops.map((d) => {
    const owned = profile.supportDrops[d.id] ?? 0;
    return {
      id: d.id,
      name: d.name,
      description: d.description,
      iconKey: d.iconKey,
      cost: d.shardCost,
      owned,
      perMatch: d.maxPerMatch,
      affordable: profile.shards >= d.shardCost,
      full: owned >= PROGRESSION.supportDropMaxOwned,
    };
  });
}

/** "Owned 2  |  3 per match max" */
export function dropOwnedLabel(r: Pick<DropRow, 'owned' | 'perMatch'>): string {
  return `Owned ${r.owned}  |  ${r.perMatch}/match`;
}

export type BuyResult = { ok: true; profile: Profile; text: string } | { ok: false; text: string };

/** Buy one drop through `buySupportDrop`; the caller commits `profile` on success. */
export function tryBuyDrop(
  profile: Profile,
  content: Pick<ProfileContent, 'supportDrops'>,
  dropId: string,
  now: number,
): BuyResult {
  const r = buySupportDrop(
    profile,
    content as unknown as Pick<ProgressionContent, 'supportDrops'>,
    dropId,
    now,
  );
  if (!r.ok) return { ok: false, text: DROP_REJECT_TEXT[r.reason] ?? 'Cannot buy that.' };
  const name = content.supportDrops.find((d) => d.id === dropId)?.name ?? dropId;
  return { ok: true, profile: r.profile, text: `Bought ${name}.` };
}
