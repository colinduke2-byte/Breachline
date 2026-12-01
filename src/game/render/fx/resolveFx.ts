/**
 * P7-50 FX lookup: tower type + owned tiers → the resolved `FxEntry` the renderers draw with.
 *
 *   resolveTowerFx('pulse-turret', [5, 2, 0])   // a5 patch (or a4, a3, ...) over base
 *   fxHeadKey([5, 2, 0])                        // 'a5'
 *   fxHeadKey([0, 2, 1])                        // 'b2' (highest tier wins; ties → lower path)
 *   fxForWorld(world).forTower(towerId)         // cached per tower id, refreshed on upgrade
 *
 * Pure except the per-world cache (`TowerFxCache`), which only reads the world and its events.
 * Resolution never allocates after the first lookup of a (type, head key) pair.
 */
import type { World } from '@sim/world';
import { damageTypeOf } from '../../views/effectsMath';
import { towerAccent } from '../towerStyle';
import type { FxEntry, FxPatch, TierKey } from './fxSpec';
import { DAMAGE_IMPACT, DEFAULT_FX, TOWER_FX } from './towerFx';

const LETTERS = ['a', 'b', 'c'] as const;

/**
 * The tiers key that decides a tower's look: its highest path, as `<letter><tier>`, or null at
 * 0-0-0. With the upgrade rule only one path can pass T2, so this is that path from T3 on; below
 * T3 the highest tier wins and ties go to the earlier path.
 */
export function fxHeadKey(tiers: readonly number[]): TierKey | null {
  let best = -1;
  let tier = 0;
  for (let p = 0; p < tiers.length && p < 3; p++) {
    const t = tiers[p] ?? 0;
    if (t > tier) {
      tier = t;
      best = p;
    }
  }
  if (best < 0) return null;
  return `${LETTERS[best]!}${Math.min(5, tier)}` as TierKey;
}

/** Merge a patch over an entry, block by block (`trail: null` in a patch removes the trail). */
export function applyFxPatch(base: FxEntry, patch: FxPatch | undefined): FxEntry {
  if (!patch) return base;
  return {
    muzzle: patch.muzzle ? { ...base.muzzle, ...patch.muzzle } : base.muzzle,
    projectile: patch.projectile ? { ...base.projectile, ...patch.projectile } : base.projectile,
    impact: patch.impact ? { ...base.impact, ...patch.impact } : base.impact,
    beam: patch.beam ? { ...base.beam, ...patch.beam } : base.beam,
    lights: patch.lights ? { ...base.lights, ...patch.lights } : base.lights,
  };
}

/**
 * The look of a tower type without a `TOWER_FX` row (heroes, test towers): the default, with
 * the impact kind of its damage type and its accent on the muzzle, impact and beam edge.
 */
export function defaultFxFor(damageType: string | null, accent: number | null): FxEntry {
  const kind = (damageType !== null ? DAMAGE_IMPACT[damageType] : undefined) ?? 'spark';
  if (accent === null && kind === DEFAULT_FX.impact.kind) return DEFAULT_FX;
  return {
    ...DEFAULT_FX,
    impact: { ...DEFAULT_FX.impact, kind, ...(accent !== null ? { color: accent } : {}) },
    beam: accent !== null ? { ...DEFAULT_FX.beam, edge: accent } : DEFAULT_FX.beam,
  };
}

/** Memo: type → head key ('' = base) → resolved entry. */
const memo = new Map<string, Map<string, FxEntry>>();

/**
 * The resolved look of `type` at `tiers`: the most specific patch on the head path (walking the
 * tier down to 1), merged over the row's base. Unknown types get `fallback` (default: DEFAULT_FX).
 * Memoised per (type, key); the returned object is shared, never mutate it.
 */
export function resolveTowerFx(
  type: string,
  tiers: readonly number[],
  fallback: FxEntry = DEFAULT_FX,
): FxEntry {
  const def = TOWER_FX[type];
  if (!def) return fallback;
  const head = fxHeadKey(tiers);
  let byKey = memo.get(type);
  if (!byKey) {
    byKey = new Map();
    memo.set(type, byKey);
  }
  const k = head ?? '';
  const hit = byKey.get(k);
  if (hit) return hit;
  let out = def.base;
  if (head && def.tiers) {
    const letter = head[0] as string;
    for (let t = Number(head[1]); t >= 1; t--) {
      const pk = `${letter}${t}` as TierKey;
      const patch = def.tiers[pk];
      if (patch) {
        // share one merged object per patch (a4 without its own patch reuses a3's)
        const shared = byKey.get(`=${pk}`);
        out = shared ?? applyFxPatch(def.base, patch);
        if (!shared) byKey.set(`=${pk}`, out);
        break;
      }
    }
  }
  byKey.set(k, out);
  return out;
}

/**
 * Which tier key actually supplied the look (the patch found by the walk), or null for `base`.
 * Tests and the FX-SPEC tooling use it; renderers use `resolveTowerFx`.
 */
export function resolvedFxKey(type: string, tiers: readonly number[]): TierKey | null {
  const def = TOWER_FX[type];
  const head = fxHeadKey(tiers);
  if (!def?.tiers || !head) return null;
  for (let t = Number(head[1]); t >= 1; t--) {
    const key = `${head[0]!}${t}` as TierKey;
    if (def.tiers[key]) return key;
  }
  return null;
}

/**
 * Per-world cache of each tower's resolved look, keyed by tower id. Refreshed on `towerUpgraded`;
 * ids are never reused within a world, so a sold tower's entry stays valid for its projectiles
 * still in flight. Get it with `fxForWorld(world)` (one per world, shared by every renderer).
 */
export class TowerFxCache {
  private readonly byId = new Map<number, FxEntry>();
  private readonly fallbackByType = new Map<string, FxEntry>();

  constructor(private readonly world: World) {
    world.events.on('towerUpgraded', (e) => {
      this.byId.delete(e.towerId);
    });
  }

  /** The look of tower `id` now (DEFAULT_FX for an unknown id). No allocation after warm-up. */
  forTower(id: number): FxEntry {
    const hit = this.byId.get(id);
    if (hit) return hit;
    const t = this.world.getTower(id);
    if (!t) return DEFAULT_FX;
    const out = resolveTowerFx(t.state.type, t.state.tiers, this.fallbackFor(t.state.type));
    this.byId.set(id, out);
    return out;
  }

  private fallbackFor(type: string): FxEntry {
    let f = this.fallbackByType.get(type);
    if (f) return f;
    const w = this.world;
    const tower = w.content.towers.get(type);
    const hero = w.content.heroes.get(type);
    const behaviors = (tower?.def.base.behaviors ?? hero?.base?.behaviors ?? []) as Parameters<
      typeof damageTypeOf
    >[0];
    const vk = tower?.def.visualKey ?? hero?.visualKey;
    f = defaultFxFor(damageTypeOf(behaviors), vk !== undefined ? towerAccent(vk) : null);
    this.fallbackByType.set(type, f);
    return f;
  }
}

const caches = new WeakMap<World, TowerFxCache>();

/** The shared FX cache of `world` (created on first use; collected with the world). */
export function fxForWorld(world: World): TowerFxCache {
  let c = caches.get(world);
  if (!c) {
    c = new TowerFxCache(world);
    caches.set(world, c);
  }
  return c;
}
