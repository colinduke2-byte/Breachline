/**
 * Upgrade patch resolution: (TowerDef, tiers) → effective TowerLoadout.
 *
 * The semantics are documented on `UpgradePatchSchema` in `./schemas.ts` and are frozen:
 *  1. structural ops (removeBehavior → addBehavior → removeAbility → addAbility), canonical order
 *     A1..A4 then B1..B4 (P6-00: then C1..C5; 5-tier paths add T5); two paths touching the same
 *     behavior/ability id is an error
 *  2. per stat path, by PREFIX: a `set` of K at tier t discards the same upgrade path's earlier
 *     ops on K and beneath it (`K.…`); re-adding/removing behavior or ability X discards the same
 *     path's earlier ops under `behaviors.X.` / `abilities.X.`; the same stat path set from both
 *     upgrade paths is an error
 *  3. set (shallow paths first) → append → value = (setOrBase + Σadd) × Πmul
 * Paths listed in a patch's `optional` are skipped when their target is absent.
 *
 * Pure and deterministic. Allocates (clones the loadout), so call it on load / on upgrade,
 * never per tick. The sim precomputes every legal combination at world creation
 * (`resolveAllLoadouts`) and freezes the results.
 *
 * `applyPathMods` is the lenient runtime variant used for self-buff `pathMods`: it never throws.
 */
import {
  LEGACY_PATH_TIERS,
  MAX_OPEN_PATHS,
  MAX_PATHS,
  MIN_PATHS,
  SECONDARY_PATH_CAP,
  TowerLoadoutSchema,
  type StatMods,
  type TowerLoadout,
  type UpgradePatch,
  type UpgradePath,
} from './schemas';

export class PatchError extends Error {
  override name = 'PatchError';
}

// P6-00 begin: N paths × M tiers
/**
 * Owned tier per upgrade path, `[a, b]` or `[a, b, c]` (P6-00). Its length is the tower's path
 * count (`def.paths.length`); a missing entry reads as 0.
 */
export type Tiers = readonly number[];
/** Upgrade path index: 0 = A, 1 = B, 2 = C. */
export type PathIndex = 0 | 1 | 2;
/** Tier count of every path of a tower, e.g. `[4, 4]` (original content) or `[5, 5, 5]`. */
export type PathShape = readonly number[];
/** The shape of the original 2 paths × 4 tiers content (default of `isLegalTiers`). */
export const LEGACY_SHAPE: PathShape = Object.freeze([LEGACY_PATH_TIERS, LEGACY_PATH_TIERS]);

/** Tier count per path of a tower definition. */
export function pathShape(def: { paths: readonly { tiers: readonly unknown[] }[] }): number[] {
  return def.paths.map((p) => p.tiers.length);
}

/** Radix of `tierIndex` for a shape: the highest tier count + 1 (5 for 2×4, 6 for 5-tier). */
export function tierBase(shape: PathShape): number {
  let m = 0;
  for (let i = 0; i < shape.length; i++) m = Math.max(m, shape[i] as number);
  return m + 1;
}

/**
 * Index into the combination table of `resolveAllLoadouts`: `tiers` read as a number in radix
 * `base` (`tierBase(shape)`), path A most significant. For 2×4 content (base 5) this is the old
 * `a × 5 + b`. Allocation-free.
 */
export function tierIndex(tiers: Tiers, base: number): number {
  let i = 0;
  for (let p = 0; p < tiers.length; p++) i = i * base + (tiers[p] as number);
  return i;
}

/** Size of the combination table for a shape (`base ^ paths`). */
export function tierTableSize(shape: PathShape): number {
  const base = tierBase(shape);
  let n = 1;
  for (let p = 0; p < shape.length; p++) n *= base;
  return n;
}

/**
 * True if `tiers` obey the crosspath rule for `shape` (see `MAX_TIER` in schemas.ts): every
 * path within its tier count, at most two paths open, at most one above T2. Default shape:
 * 2 paths × 4 tiers (then this is exactly the old 2×4 rule). Allocation-free.
 */
export function isLegalTiers(tiers: Tiers, shape: PathShape = LEGACY_SHAPE): boolean {
  if (tiers.length !== shape.length || tiers.length < MIN_PATHS || tiers.length > MAX_PATHS) {
    return false;
  }
  let open = 0;
  let over = 0;
  for (let p = 0; p < tiers.length; p++) {
    const t = tiers[p] as number;
    if (!Number.isInteger(t) || t < 0 || t > (shape[p] as number)) return false;
    if (t > 0) open++;
    if (t > SECONDARY_PATH_CAP) over++;
  }
  return open <= MAX_OPEN_PATHS && over <= 1;
}

/**
 * Every tier combination of a shape in `tierIndex` order (legal or not; the table has
 * `tierTableSize(shape)` entries, combos with a tier beyond a path's count are included and
 * illegal). Compile time only (allocates).
 */
export function tierCombos(shape: PathShape): number[][] {
  const base = tierBase(shape);
  const n = shape.length;
  const out: number[][] = [];
  const total = tierTableSize(shape);
  for (let i = 0; i < total; i++) {
    const t = new Array<number>(n);
    let r = i;
    for (let p = n - 1; p >= 0; p--) {
      t[p] = r % base;
      r = Math.floor(r / base);
    }
    out.push(t);
  }
  return out;
}

/** Path letter for ids, art keys and labels: 0 → 'a', 1 → 'b', 2 → 'c'. */
export const PATH_LETTERS = ['a', 'b', 'c'] as const;

interface Patchable {
  base: TowerLoadout;
  paths: readonly UpgradePath[];
}
// P6-00 end

/**
 * Optional trace filled by resolution: for each patch object, the stat paths whose ops were
 * actually applied. `validateAll` uses it to reject `optional` entries that never apply.
 */
export type PatchTrace = Map<UpgradePatch, Set<string>>;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Locate the object holding the final segment of `path`. Returns an error message instead of
 * throwing so callers can honour `optional`. `mustExist` = the final field must be present.
 */
function locate(
  loadout: TowerLoadout,
  path: string,
  mustExist: boolean,
): { obj: Obj; key: string } | string {
  const segs = path.split('.');
  const root = segs[0];
  if (segs.length === 1 && root !== undefined) {
    if (root === 'range' || root === 'camoDetection' || root === 'targets') {
      return { obj: loadout as unknown as Obj, key: root };
    }
    return `unknown stat path "${path}"`;
  }
  const listName = root;
  const id = segs[1];
  if ((listName !== 'behaviors' && listName !== 'abilities') || id === undefined) {
    return `unknown stat path "${path}"`;
  }
  const list = loadout[listName] as unknown as { id: string }[];
  let cur: unknown = list.find((e) => e.id === id);
  if (cur === undefined) return `stat path "${path}": no ${listName} entry "${id}"`;
  for (let i = 2; i < segs.length - 1; i++) {
    const seg = segs[i] as string;
    const next: unknown = (cur as Obj)[seg];
    if (!isObj(next)) return `stat path "${path}": "${seg}" is not an object`;
    cur = next;
  }
  const key = segs[segs.length - 1] as string;
  if (mustExist && !(key in (cur as object))) return `stat path "${path}": no field "${key}"`;
  return { obj: cur as Obj, key };
}

/** True if `path` exists in `loadout` (and holds a number, if `numeric`). */
export function hasStatPath(loadout: TowerLoadout, path: string, numeric = false): boolean {
  const loc = locate(loadout, path, true);
  if (typeof loc === 'string') return false;
  return !numeric || typeof loc.obj[loc.key] === 'number';
}

const kindOf = (v: unknown): string =>
  Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;

/**
 * Apply self-buff `pathMods` to a loadout IN PLACE: (value + Σadd) × Πmul per path.
 * Lenient: a path that is missing or not numeric on this loadout is skipped (never throws).
 * Allocates; call it when a buff starts/ends, never per tick.
 */
export function applyPathMods(loadout: TowerLoadout, mods: readonly StatMods[]): void {
  const add = new Map<string, number>();
  const mul = new Map<string, number>();
  for (const m of mods) {
    for (const [p, v] of Object.entries(m.add)) add.set(p, (add.get(p) ?? 0) + v);
    for (const [p, v] of Object.entries(m.mul)) mul.set(p, (mul.get(p) ?? 1) * v);
  }
  const paths = new Set([...add.keys(), ...mul.keys()]);
  for (const p of paths) {
    const loc = locate(loadout, p, true);
    if (typeof loc === 'string' || typeof loc.obj[loc.key] !== 'number') continue;
    loc.obj[loc.key] = ((loc.obj[loc.key] as number) + (add.get(p) ?? 0)) * (mul.get(p) ?? 1);
  }
}

type OpKind = 'set' | 'append' | 'add' | 'mul';
interface Op {
  kind: OpKind;
  key: string;
  /** Index of the patch in canonical order. */
  idx: number;
  value: unknown;
  optional: boolean;
}

function structural(
  out: TowerLoadout,
  patches: readonly UpgradePatch[],
  pathOf: readonly number[],
) {
  const behaviorBy = new Map<string, number>();
  const abilityBy = new Map<string, number>();
  const touch = (m: Map<string, number>, what: string, id: string, path: number): void => {
    const prev = m.get(id);
    if (prev !== undefined && prev !== path) {
      throw new PatchError(
        `${what} "${id}" is added/removed by both upgrade paths; ` +
          'only one path may swap it (use append/set/add/mul on the other)',
      );
    }
    m.set(id, path);
  };
  patches.forEach((p, i) => {
    const path = pathOf[i] ?? 0;
    for (const id of p.removeBehavior) {
      touch(behaviorBy, 'behavior', id, path);
      const j = out.behaviors.findIndex((b) => b.id === id);
      if (j < 0) throw new PatchError(`removeBehavior: no behavior "${id}"`);
      out.behaviors.splice(j, 1);
    }
    for (const b of p.addBehavior) {
      touch(behaviorBy, 'behavior', b.id, path);
      if (out.behaviors.some((x) => x.id === b.id)) {
        throw new PatchError(`addBehavior: duplicate behavior id "${b.id}"`);
      }
      out.behaviors.push(clone(b));
    }
    for (const id of p.removeAbility) {
      touch(abilityBy, 'ability', id, path);
      const j = out.abilities.findIndex((a) => a.id === id);
      if (j < 0) throw new PatchError(`removeAbility: no ability "${id}"`);
      out.abilities.splice(j, 1);
    }
    for (const a of p.addAbility) {
      touch(abilityBy, 'ability', a.id, path);
      if (out.abilities.some((x) => x.id === a.id)) {
        throw new PatchError(`addAbility: duplicate ability id "${a.id}"`);
      }
      out.abilities.push(clone(a));
    }
  });
}

/** Collect the ops that survive the per-path "set discards earlier ops" rule. */
function effectiveOps(patches: readonly UpgradePatch[], pathOf: readonly number[]): Op[] {
  const all: Op[] = [];
  patches.forEach((p, idx) => {
    const opt = new Set(p.optional);
    const push = (kind: OpKind, rec: Record<string, unknown>): void => {
      for (const [key, value] of Object.entries(rec)) {
        all.push({ kind, key, idx, value, optional: opt.has(key) });
      }
    };
    for (const key of Object.keys(p.set)) {
      if (key in p.add || key in p.mul || key in p.append) {
        throw new PatchError(`one patch both sets and adds/muls/appends "${key}"`);
      }
    }
    push('set', p.set);
    push('append', p.append);
    push('add', p.add);
    push('mul', p.mul);
  });
  // The same stat path set from both upgrade paths is an error (exact key).
  const setBy = new Map<string, number>();
  for (const op of all) {
    if (op.kind !== 'set') continue;
    const path = pathOf[op.idx] ?? 0;
    const prev = setBy.get(op.key);
    if (prev !== undefined && prev !== path) {
      throw new PatchError(`set "${op.key}" from both upgrade paths`);
    }
    setBy.set(op.key, path);
  }
  // Barriers (G0-delta D2): a `set` of K at tier t discards the SAME upgrade path's earlier ops on
  // K and on every path beneath K (`K.…`); adding or removing behavior/ability X at tier t discards
  // the same path's earlier ops under `behaviors.X.` / `abilities.X.`. Ops of the same patch and
  // of the other upgrade path are never discarded.
  const barriers: { prefix: string; exact: string | null; idx: number; path: number }[] = [];
  for (const op of all) {
    if (op.kind === 'set') {
      barriers.push({
        prefix: `${op.key}.`,
        exact: op.key,
        idx: op.idx,
        path: pathOf[op.idx] ?? 0,
      });
    }
  }
  patches.forEach((p, idx) => {
    const path = pathOf[idx] ?? 0;
    for (const id of [...p.removeBehavior, ...p.addBehavior.map((b) => b.id)]) {
      barriers.push({ prefix: `behaviors.${id}.`, exact: null, idx, path });
    }
    for (const id of [...p.removeAbility, ...p.addAbility.map((a) => a.id)]) {
      barriers.push({ prefix: `abilities.${id}.`, exact: null, idx, path });
    }
  });
  return all.filter((op) => {
    const path = pathOf[op.idx] ?? 0;
    return !barriers.some(
      (b) =>
        b.path === path && b.idx > op.idx && (op.key === b.exact || op.key.startsWith(b.prefix)),
    );
  });
}

/**
 * Apply a list of patches (already in canonical order). `pathOf[i]` tags patch i's upgrade path
 * (all 0 for a single-path tree such as hero levels).
 */
export function applyPatches(
  base: TowerLoadout,
  patches: readonly UpgradePatch[],
  pathOf: readonly number[] = [],
  trace?: PatchTrace,
): TowerLoadout {
  const out = clone(base);
  structural(out, patches, pathOf);
  const ops = effectiveOps(patches, pathOf);
  const applied = (op: Op): void => {
    if (!trace) return;
    const p = patches[op.idx] as UpgradePatch;
    let s = trace.get(p);
    if (!s) trace.set(p, (s = new Set()));
    s.add(op.key);
  };
  const fail = (op: Op, msg: string): void => {
    if (!op.optional) throw new PatchError(msg);
  };

  // set: shallower paths first, then canonical order
  const depth = (k: string): number => k.split('.').length;
  const sets = ops
    .filter((o) => o.kind === 'set')
    .sort((a, b) => depth(a.key) - depth(b.key) || a.idx - b.idx);
  for (const op of sets) {
    const loc = locate(out, op.key, false);
    if (typeof loc === 'string') {
      fail(op, loc);
      continue;
    }
    const old = loc.obj[loc.key];
    if (old !== undefined && kindOf(old) !== kindOf(op.value)) {
      const want = kindOf(op.value) === 'array' ? 'array' : typeof op.value;
      throw new PatchError(`set "${op.key}": type ${want} does not match ${kindOf(old)}`);
    }
    loc.obj[loc.key] = clone(op.value);
    applied(op);
  }

  // append: canonical order
  for (const op of ops) {
    if (op.kind !== 'append') continue;
    const loc = locate(out, op.key, false);
    if (typeof loc === 'string') {
      fail(op, loc);
      continue;
    }
    const old = loc.obj[loc.key];
    if (old !== undefined && !Array.isArray(old)) {
      throw new PatchError(`append "${op.key}": target is ${kindOf(old)}, not an array`);
    }
    loc.obj[loc.key] = [...((old as unknown[] | undefined) ?? []), ...clone(op.value as unknown[])];
    applied(op);
  }

  // (v + Σadd) × Πmul
  const add = new Map<string, Op[]>();
  const mul = new Map<string, Op[]>();
  for (const op of ops) {
    const m = op.kind === 'add' ? add : op.kind === 'mul' ? mul : null;
    if (!m) continue;
    const list = m.get(op.key);
    if (list) list.push(op);
    else m.set(op.key, [op]);
  }
  const numeric = (key: string, list: Op[]): { obj: Obj; key: string } | null => {
    const loc = locate(out, key, true);
    const bad =
      typeof loc === 'string'
        ? loc
        : typeof loc.obj[loc.key] !== 'number'
          ? `"${key}" is not numeric`
          : null;
    if (bad === null) return loc as { obj: Obj; key: string };
    for (const op of list) fail(op, bad);
    return null;
  };
  for (const [key, list] of add) {
    const loc = numeric(key, list);
    if (!loc) continue;
    let sum = 0;
    for (const op of list) {
      sum += op.value as number;
      applied(op);
    }
    loc.obj[loc.key] = (loc.obj[loc.key] as number) + sum;
  }
  for (const [key, list] of mul) {
    const loc = numeric(key, list);
    if (!loc) continue;
    let prod = 1;
    for (const op of list) {
      prod *= op.value as number;
      applied(op);
    }
    loc.obj[loc.key] = (loc.obj[loc.key] as number) * prod;
  }
  return out;
}

/**
 * The patched loadout BEFORE re-parsing (no defaults filled into created/appended values, unknown
 * fields kept). `validateAll` uses it to report precise errors; everything else wants
 * `resolveLoadout`.
 */
export function resolveLoadoutRaw(def: Patchable, tiers: Tiers, trace?: PatchTrace): TowerLoadout {
  // P6-00: any path count; canonical order A1..An, B1..Bn, C1..Cn. A short `tiers` (e.g. `[0, 0]`
  // or `[t, 0]` from pre-P6 callers on a 3-path tower) reads missing paths as 0.
  if (tiers.length < def.paths.length) {
    const padded = tiers.slice();
    while (padded.length < def.paths.length) padded.push(0);
    tiers = padded;
  }
  if (!isLegalTiers(tiers, pathShape(def))) {
    throw new PatchError(`illegal tiers [${tiers.join(',')}]`);
  }
  const patches: UpgradePatch[] = [];
  const pathOf: number[] = [];
  for (let p = 0; p < def.paths.length; p++) {
    const path = def.paths[p] as UpgradePath;
    for (let t = 0; t < (tiers[p] as number); t++) {
      patches.push(path.tiers[t]!.patch);
      pathOf.push(p);
    }
  }
  return applyPatches(def.base, patches, pathOf, trace);
}

/** Re-parse a patched loadout so values created by `set`/`append` get their schema defaults. */
export function parseLoadout(raw: TowerLoadout, where: string): TowerLoadout {
  const r = TowerLoadoutSchema.safeParse(raw);
  if (r.success) return r.data;
  const issues = r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
  throw new PatchError(`${where}: patched loadout is invalid (${issues})`);
}

/**
 * Effective (parsed) loadout for a tower at the given tiers. Throws PatchError on illegal tiers,
 * bad patches or an invalid result.
 */
export function resolveLoadout(def: Patchable, tiers: Tiers, trace?: PatchTrace): TowerLoadout {
  return parseLoadout(resolveLoadoutRaw(def, tiers, trace), `[${tiers.join(',')}]`);
}

/**
 * Every legal combination, indexed by `tierIndex(tiers, tierBase(pathShape(def)))`; illegal
 * combos are `null`. 2×4: 25 entries (a outer, b inner, as before P6-00); 3×5: 216 (64 legal).
 */
export function resolveAllLoadouts(def: Patchable): (TowerLoadout | null)[] {
  const shape = pathShape(def);
  return tierCombos(shape).map((t) => (isLegalTiers(t, shape) ? resolveLoadout(def, t) : null));
}

/** Recursively freeze a value (compiled loadouts are shared by every tower of a type/tier). */
export function deepFreeze<T>(v: T): T {
  if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const k of Object.keys(v)) deepFreeze((v as Obj)[k]);
  }
  return v;
}
