/**
 * Daily Challenge generator (P5-41). Pure: a date key (`YYYY-MM-DD`, UTC) in, one fixed challenge
 * out. The UI layer reads the clock (`currentDailyModel` in src/game/scenes/DailyCard.ts)
 * and passes the key or the seed down; nothing here or in the sim ever reads the date.
 *
 * One day = a map, a Standard difficulty, `DAILY_POOL.modifierCount` rule modifiers and a banned
 * tower pair, all drawn from a PRNG seeded by `dailySeed(key)`. The result is a normal
 * `ChallengeDef` with id `daily-<key>`: the sim plays it like any Challenge (`allowedTowers` is the
 * tower list minus the banned pair). A saved match stores only that id, so `withDailyChallenge`
 * rebuilds the same def from it for a resume.
 */
import type { ChallengeDefInput, GameContentInput, RuleModifiersInput } from '../schemas';
import { DAILY_MODIFIERS, DAILY_POOL, type DailyModifier } from './dailyPool';

export interface DailyAvail {
  maps: readonly { id: string; name: string }[];
  towers: readonly { id: string; name: string; category: string }[];
  difficulties: readonly { id: string; name: string }[];
}

export interface DailyChallenge {
  key: string;
  /** The seed the match should run on (same for every player that day). */
  seed: number;
  mapId: string;
  difficultyId: string;
  modifiers: readonly DailyModifier[];
  banned: readonly string[];
  challenge: ChallengeDefInput;
}

const KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar date in `YYYY-MM-DD` form (plain arithmetic: src/data never touches Date). */
export function isDateKey(key: string): boolean {
  const m = KEY_RE.exec(key);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (mo < 1 || mo > 12 || d < 1) return false;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mo - 1]!;
  return d <= days;
}

/** `daily-<key>` -> `<key>`, or null when `id` is not a daily challenge id. */
export function parseDailyId(id: string | undefined): string | null {
  if (!id?.startsWith(DAILY_POOL.idPrefix)) return null;
  const key = id.slice(DAILY_POOL.idPrefix.length);
  return isDateKey(key) ? key : null;
}

export const dailyId = (key: string): string => `${DAILY_POOL.idPrefix}${key}`;

/** FNV-1a 32-bit. */
function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The deterministic match seed of a day. */
export const dailySeed = (key: string): number => fnv1a(`${DAILY_POOL.seedSalt}:${key}`);

/** mulberry32: a tiny seeded PRNG for picking (the sim's own Rng is for the sim only). */
function picker(seed: number): { int: (n: number) => number } {
  let s = seed >>> 0;
  return {
    int: (n) => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
    },
  };
}

/** `count` distinct items of `items` (partial Fisher-Yates), in draw order. */
function drawDistinct<T>(
  rng: { int: (n: number) => number },
  items: readonly T[],
  count: number,
): T[] {
  const pool = [...items];
  const out: T[] = [];
  for (let i = 0; i < count && pool.length > 0; i++)
    out.push(pool.splice(rng.int(pool.length), 1)[0]!);
  return out;
}

/** Layer the modifiers' rules (groups never overlap, so only the banned categories need joining). */
function mergeRules(mods: readonly DailyModifier[]): RuleModifiersInput {
  const out: RuleModifiersInput = {};
  for (const m of mods) {
    Object.assign(out, m.rules);
  }
  const cats = mods.flatMap((m) => m.rules.bannedCategories ?? []);
  if (cats.length > 0) out.bannedCategories = [...new Set(cats)];
  return out;
}

/**
 * The challenge for `key`. `avail` is what the content bundle has: pools are filtered to it in
 * the order of `dailyPool.ts`. Throws on a bad key or an empty pool.
 */
export function dailyFor(key: string, avail: DailyAvail): DailyChallenge {
  if (!isDateKey(key)) throw new Error(`bad daily key "${key}"`);
  const maps = DAILY_POOL.maps.filter((id) => avail.maps.some((m) => m.id === id));
  const diffs = DAILY_POOL.difficulties.filter((id) => avail.difficulties.some((d) => d.id === id));
  if (maps.length === 0 || diffs.length === 0) throw new Error('daily pool is empty');
  const seed = dailySeed(key);
  const rng = picker(seed);

  const mapId = maps[rng.int(maps.length)]!;
  const difficultyId = diffs[rng.int(diffs.length)]!;

  // Two modifiers from different groups.
  let modifiers: DailyModifier[] = [];
  for (let tries = 0; tries < 50; tries++) {
    modifiers = drawDistinct(rng, DAILY_MODIFIERS, DAILY_POOL.modifierCount);
    if (new Set(modifiers.map((m) => m.group)).size === modifiers.length) break;
  }
  const rules = mergeRules(modifiers);
  const noEconomy = (rules.bannedCategories ?? []).includes('economy');

  // The banned pair (never the starter; not an economy tower if economy is already banned).
  const bannable = avail.towers.filter(
    (t) =>
      !(DAILY_POOL.neverBan as readonly string[]).includes(t.id) &&
      !(noEconomy && t.category === 'economy'),
  );
  const placeable = (banned: readonly string[]): number =>
    avail.towers.filter((t) => !banned.includes(t.id) && !(noEconomy && t.category === 'economy'))
      .length;
  let banned: string[] = [];
  for (let tries = 0; tries < 50; tries++) {
    banned = drawDistinct(rng, bannable, DAILY_POOL.bannedCount).map((t) => t.id);
    if (placeable(banned) >= DAILY_POOL.minTowers) break;
  }
  rules.allowedTowers = avail.towers.map((t) => t.id).filter((id) => !banned.includes(id));

  const name = (list: readonly { id: string; name: string }[], id: string): string =>
    list.find((x) => x.id === id)?.name ?? id;
  const description =
    `${name(avail.maps, mapId)} on ${name(avail.difficulties, difficultyId)}. ` +
    `${modifiers.map((m) => m.label).join(', ')}. ` +
    `Banned: ${banned.map((id) => name(avail.towers, id)).join(' and ')}.`;

  return {
    key,
    seed,
    mapId,
    difficultyId,
    modifiers,
    banned,
    challenge: {
      id: dailyId(key),
      name: `Daily ${key}`,
      description,
      difficulty: difficultyId,
      iconKey: 'medal-challenge',
      rules,
    },
  };
}

/** What `dailyFor` needs, read from a raw content bundle. */
export function dailyAvailOf(base: GameContentInput): DailyAvail {
  return {
    maps: (base.maps ?? []).map((m) => ({ id: m.id, name: m.name })),
    towers: (base.towers ?? []).map((t) => ({ id: t.id, name: t.name, category: t.category })),
    difficulties: (base.difficulties ?? []).map((d) => ({ id: d.id, name: d.name })),
  };
}

/**
 * `base` plus the daily challenge for `challengeId` when it is `daily-<key>` (else `base` itself).
 * Hook for the match builder: `buildMatchContent(withDailyChallenge(standardContent, cfg.challengeId))`,
 * so the world, the Loadout and a resumed save all find the day's challenge. See requests.md.
 */
export function withDailyChallenge(
  base: GameContentInput,
  challengeId: string | undefined,
): GameContentInput {
  const key = parseDailyId(challengeId);
  if (key === null) return base;
  if ((base.challenges ?? []).some((c) => c.id === challengeId)) return base;
  const daily = dailyFor(key, dailyAvailOf(base));
  return { ...base, challenges: [...(base.challenges ?? []), daily.challenge] };
}
