/**
 * Upgrade patch resolution: (TowerDef, tiers) → effective TowerLoadout.
 *
 * The semantics are documented on `UpgradePatchSchema` in `./schemas.ts` and are frozen:
 *  1. structural ops (removeBehavior → addBehavior → removeAbility → addAbility), canonical order
 *     A1..A4 then B1..B4
 *  2. `set` in canonical order; the same path set from both upgrade paths is an error
 *  3. value = (setOrBase + Σadd) × Πmul
 *
 * Pure and deterministic. Allocates (clones the loadout), so call it on load / on upgrade,
 * never per tick. The sim precomputes every legal combination at world creation
 * (`resolveAllLoadouts`).
 */
import {
  MAX_TIER,
  SECONDARY_PATH_CAP,
  type StatMods,
  type TowerLoadout,
  type UpgradePatch,
  type UpgradePath,
} from './schemas';

export class PatchError extends Error {
  override name = 'PatchError';
}

export type Tiers = readonly [number, number];

/** Index into the 5×5 combination table returned by `resolveAllLoadouts`. */
export const tierIndex = (tiers: Tiers): number => tiers[0] * (MAX_TIER + 1) + tiers[1];

/** True if a tier pair obeys the 2×4 rule (one path up to 4, the other at most 2). */
export function isLegalTiers(tiers: Tiers): boolean {
  const [a, b] = tiers;
  if (a < 0 || b < 0 || a > MAX_TIER || b > MAX_TIER) return false;
  return Math.min(a, b) <= SECONDARY_PATH_CAP;
}

interface Patchable {
  base: TowerLoadout;
  paths: readonly [UpgradePath, UpgradePath];
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type SetValue = number | boolean | string | string[];

/**
 * Locate the object holding the final segment of `path`. Throws PatchError if any segment
 * doesn't exist, so typos in data fail at validation time.
 */
function locate(
  loadout: TowerLoadout,
  path: string,
): { obj: Record<string, unknown>; key: string } {
  const segs = path.split('.');
  const root = segs[0];
  if (segs.length === 1 && root !== undefined) {
    if (root === 'range' || root === 'camoDetection' || root === 'targets') {
      return { obj: loadout as unknown as Record<string, unknown>, key: root };
    }
    throw new PatchError(`unknown stat path "${path}"`);
  }
  const listName = root;
  const id = segs[1];
  if ((listName !== 'behaviors' && listName !== 'abilities') || id === undefined) {
    throw new PatchError(`unknown stat path "${path}"`);
  }
  const list = loadout[listName] as unknown as { id: string }[];
  let cur: unknown = list.find((e) => e.id === id);
  if (cur === undefined) throw new PatchError(`stat path "${path}": no ${listName} entry "${id}"`);
  for (let i = 2; i < segs.length - 1; i++) {
    const seg = segs[i] as string;
    const next: unknown = (cur as Record<string, unknown>)[seg];
    if (next === null || typeof next !== 'object' || Array.isArray(next)) {
      throw new PatchError(`stat path "${path}": "${seg}" is not an object`);
    }
    cur = next;
  }
  const key = segs[segs.length - 1] as string;
  if (!(key in (cur as object))) throw new PatchError(`stat path "${path}": no field "${key}"`);
  return { obj: cur as Record<string, unknown>, key };
}

function setPath(loadout: TowerLoadout, path: string, value: SetValue): void {
  const { obj, key } = locate(loadout, path);
  const old = obj[key];
  if (typeof old !== typeof value || Array.isArray(old) !== Array.isArray(value)) {
    throw new PatchError(`set "${path}": type ${typeof value} does not match ${typeof old}`);
  }
  obj[key] = Array.isArray(value) ? [...value] : value;
}

function numberAt(
  loadout: TowerLoadout,
  path: string,
): { obj: Record<string, unknown>; key: string } {
  const loc = locate(loadout, path);
  if (typeof loc.obj[loc.key] !== 'number') throw new PatchError(`"${path}" is not numeric`);
  return loc;
}

/**
 * Apply summed adds then multiplied muls to a loadout IN PLACE.
 * Shared by upgrade resolution and (Phase 2) the runtime buff layer.
 */
export function applyStatMods(loadout: TowerLoadout, mods: readonly StatMods[]): void {
  const add = new Map<string, number>();
  const mul = new Map<string, number>();
  for (const m of mods) {
    for (const [p, v] of Object.entries(m.add)) add.set(p, (add.get(p) ?? 0) + v);
    for (const [p, v] of Object.entries(m.mul)) mul.set(p, (mul.get(p) ?? 1) * v);
  }
  for (const [p, v] of add) {
    const { obj, key } = numberAt(loadout, p);
    obj[key] = (obj[key] as number) + v;
  }
  for (const [p, v] of mul) {
    const { obj, key } = numberAt(loadout, p);
    obj[key] = (obj[key] as number) * v;
  }
}

/** Apply a list of patches (already in canonical order). `pathOf[i]` tags patch i's path. */
export function applyPatches(
  base: TowerLoadout,
  patches: readonly UpgradePatch[],
  pathOf: readonly number[] = [],
): TowerLoadout {
  const out = clone(base);
  // 1. structural
  for (const p of patches) {
    for (const id of p.removeBehavior) {
      const i = out.behaviors.findIndex((b) => b.id === id);
      if (i < 0) throw new PatchError(`removeBehavior: no behavior "${id}"`);
      out.behaviors.splice(i, 1);
    }
    for (const b of p.addBehavior) {
      if (out.behaviors.some((x) => x.id === b.id)) {
        throw new PatchError(`addBehavior: duplicate behavior id "${b.id}"`);
      }
      out.behaviors.push(clone(b));
    }
    for (const id of p.removeAbility) {
      const i = out.abilities.findIndex((a) => a.id === id);
      if (i < 0) throw new PatchError(`removeAbility: no ability "${id}"`);
      out.abilities.splice(i, 1);
    }
    for (const a of p.addAbility) {
      if (out.abilities.some((x) => x.id === a.id)) {
        throw new PatchError(`addAbility: duplicate ability id "${a.id}"`);
      }
      out.abilities.push(clone(a));
    }
  }
  // 2. set (canonical order; cross-path conflicts rejected)
  const setBy = new Map<string, number>();
  patches.forEach((p, i) => {
    const path = pathOf[i] ?? 0;
    for (const [statPath, v] of Object.entries(p.set)) {
      const prev = setBy.get(statPath);
      if (prev !== undefined && prev !== path) {
        throw new PatchError(`set "${statPath}" from both upgrade paths`);
      }
      setBy.set(statPath, path);
      setPath(out, statPath, v);
    }
  });
  // 3. add then mul
  applyStatMods(out, patches);
  return out;
}

/** Effective loadout for a tower at the given tiers. Throws on illegal tiers or bad patches. */
export function resolveLoadout(def: Patchable, tiers: Tiers): TowerLoadout {
  if (!isLegalTiers(tiers)) throw new PatchError(`illegal tiers [${tiers.join(',')}]`);
  const patches: UpgradePatch[] = [];
  const pathOf: number[] = [];
  for (let p = 0; p < 2; p++) {
    const path = def.paths[p] as UpgradePath;
    for (let t = 0; t < (tiers[p] as number); t++) {
      patches.push(path.tiers[t]!.patch);
      pathOf.push(p);
    }
  }
  return applyPatches(def.base, patches, pathOf);
}

/** Every legal combination, indexed by `tierIndex`; illegal combos are `null`. */
export function resolveAllLoadouts(def: Patchable): (TowerLoadout | null)[] {
  const out: (TowerLoadout | null)[] = [];
  for (let a = 0; a <= MAX_TIER; a++) {
    for (let b = 0; b <= MAX_TIER; b++) {
      out.push(isLegalTiers([a, b]) ? resolveLoadout(def, [a, b]) : null);
    }
  }
  return out;
}
