/**
 * `validateAll(raw)`: parse a content bundle with zod, then check every cross-reference.
 *
 * Shape errors come from zod; meaning errors come from here:
 * - unique ids per collection
 * - unit children exist and the child graph has no cycles
 * - towers: 2 or 3 paths × 4 or 5 tiers (P6-00); every legal tier combination resolves (stat paths exist,
 *   types match, no cross-path set or structural conflicts) and the WHOLE resolved loadout
 *   re-parses against `TowerLoadoutSchema` with no unknown fields; `optional` patch entries are
 *   used by their patch and apply somewhere; per combination: unique behavior/ability ids,
 *   point-area effects only on point-targeted abilities, `addBehavior` effect ids don't collide,
 *   `signalBehavior` targets an existing behavior, self-buff `pathMods` paths exist (numeric)
 * - heroes: the same loadout checks for every cumulative level (one-path patch rules); P3-02:
 *   level xp > 0 and strictly ascending, defaultTargeting legal, no id shared with a tower
 * - rounds: contiguous 1..N, units exist, modifier legality (fortified only on fortifiable units,
 *   no camo/regen/flying on bosses), lane legality
 * - research `towerBuff` uses scope `global` and no `pathMods`; support drops use no
 *   source-tower effects (`signalBehavior`, `addBehavior`, `buffTowers` scope self/range)
 * - P5-58: `buffTowers` scope `point` needs `targeting: 'point'`; never on an aura
 * - P5-58: a challenge's `roundSet` / `finalRound` override: the set exists and has the rounds
 * - difficulties/challenges/research/maps reference things that exist
 *
 * Use it in tests and at boot. It never throws on bad data; it returns all errors at once.
 */
import type { z } from 'zod';
import {
  PatchError,
  applyPatches,
  hasStatPath,
  isLegalTiers,
  pathShape,
  resolveLoadoutRaw,
  tierCombos,
  type PatchTrace,
} from './patch';
import { RbeError, computeRbe } from './rbe';
import {
  GameContentSchema,
  MAX_PATHS,
  MAX_TIER,
  MIN_PATHS,
  MIN_PATH_TIERS,
  TowerLoadoutSchema,
  type AbilityDef,
  type Effect,
  type GameContent,
  type TowerLoadout,
  type TowerDef,
  type UpgradePatch,
} from './schemas';

export type ValidationResult =
  | { ok: true; content: GameContent; errors: [] }
  | { ok: false; content: GameContent | null; errors: string[] };

export interface ValidateOptions {
  /**
   * Partial bundles (examples, tests) may have fewer rounds than a difficulty's `finalRound`
   * and needn't include a map. Production content is validated with `partial: false`.
   */
  partial?: boolean;
}

const fmtZod = (err: z.ZodError): string[] =>
  err.issues.map((i) => `${i.path.length ? i.path.join('.') : '(root)'}: ${i.message}`);

function checkUniqueIds(errors: string[], label: string, items: readonly { id: string }[]): void {
  const seen = new Set<string>();
  for (const it of items) {
    if (seen.has(it.id)) errors.push(`${label}: duplicate id "${it.id}"`);
    seen.add(it.id);
  }
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Fields present in `raw` that the schema stripped from `parsed` (typos created by `set`). */
function unknownFields(raw: unknown, parsed: unknown, path: string, out: string[]): void {
  if (Array.isArray(raw) && Array.isArray(parsed)) {
    raw.forEach((v, i) => unknownFields(v, parsed[i], `${path}.${i}`, out));
  } else if (isObj(raw) && isObj(parsed)) {
    for (const k of Object.keys(raw)) {
      if (!(k in parsed)) out.push(`${path}.${k}: unknown field`);
      else unknownFields(raw[k], parsed[k], `${path}.${k}`, out);
    }
  }
}

/** Replace `behaviors.<n>` / `abilities.<n>` indices with ids for readable messages. */
function namePath(l: TowerLoadout, msg: string): string {
  return msg.replace(/^(behaviors|abilities)\.(\d+)/, (m, list: string, n: string) => {
    const e = (l[list as 'behaviors' | 'abilities'] as { id?: string }[])[Number(n)];
    return e?.id ? `${list}.${e.id}` : m;
  });
}

const needsPoint = (e: Effect): boolean =>
  e.effect === 'trackHazard' ||
  ((e.effect === 'strike' || e.effect === 'applyStatus') && e.area.area === 'point') ||
  (e.effect === 'buffTowers' && e.selector.scope === 'point'); // P5-58

function checkAbilityTargeting(
  errors: string[],
  where: string,
  a: Pick<AbilityDef, 'targeting' | 'effects'>,
): void {
  const point = a.effects.some(needsPoint);
  if (point && a.targeting !== 'point') {
    errors.push(`${where}: has a point-area effect but targeting is "${a.targeting}"`);
  }
}

/** Effect checks that need the owning tower's (resolved) loadout. */
function checkOwnedEffects(errors: string[], where: string, l: TowerLoadout, a: AbilityDef): void {
  const ids = new Set(l.behaviors.map((b) => b.id));
  a.effects.forEach((e, i) => {
    const w = `${where}.abilities.${a.id}.effects.${i}`;
    if (e.effect === 'addBehavior' && ids.has(e.behavior.id)) {
      errors.push(`${w}: addBehavior id "${e.behavior.id}" collides with an existing behavior`);
    }
    if (e.effect === 'signalBehavior' && !ids.has(e.behaviorId)) {
      errors.push(`${w}: signalBehavior targets unknown behavior "${e.behaviorId}"`);
    }
    if (e.effect === 'buffTowers' && e.buff.pathMods) {
      for (const p of [...Object.keys(e.buff.pathMods.add), ...Object.keys(e.buff.pathMods.mul)]) {
        if (!hasStatPath(l, p, true)) errors.push(`${w}: buff path "${p}" is not a numeric stat`);
      }
    }
  });
}

/** Whole-loadout checks for one resolved loadout (base, tier combination or hero level). */
function checkLoadout(errors: string[], where: string, l: TowerLoadout): void {
  const r = TowerLoadoutSchema.safeParse(l);
  if (!r.success) {
    for (const e of fmtZod(r.error)) errors.push(`${where}.${namePath(l, e)}`);
    return;
  }
  const unknown: string[] = [];
  unknownFields(l, r.data, '', unknown);
  for (const u of unknown) errors.push(`${where}${namePath(l, u.slice(1)).replace(/^/, '.')}`);
  checkUniqueIds(errors, `${where}.behaviors`, l.behaviors);
  checkUniqueIds(errors, `${where}.abilities`, l.abilities);
  // G2a F4.3: a volley must end before the next interval
  for (const b of r.data.behaviors) {
    // P5-58: scope "point" needs a chosen point, which an aura never has
    if (b.kind === 'aura' && b.selector.scope === 'point')
      errors.push(`${where}.behaviors.${b.id}.selector: scope "point" is not allowed on an aura`);
    if ((b.kind === 'projectile' || b.kind === 'chain') && b.volley) {
      if ((b.volley.shots - 1) * b.volley.spacing >= b.interval) {
        errors.push(
          `${where}.behaviors.${b.id}.volley: (shots - 1) × spacing must be < interval (${b.interval})`,
        );
      }
    }
  }
  for (const a of r.data.abilities) {
    checkAbilityTargeting(errors, `${where}.abilities.${a.id}`, a);
    checkOwnedEffects(errors, where, r.data, a);
  }
}

/** Each `optional` entry must be used by its own patch. */
function checkOptionalDeclared(errors: string[], where: string, p: UpgradePatch): void {
  for (const k of p.optional) {
    if (!(k in p.set || k in p.add || k in p.mul || k in p.append)) {
      errors.push(`${where}: optional "${k}" is not used by this patch`);
    }
  }
}

/** After resolving every combination: each `optional` entry applied at least once. */
function checkOptionalApplied(
  errors: string[],
  where: string,
  p: UpgradePatch,
  trace: PatchTrace,
): void {
  for (const k of p.optional) {
    if (!trace.get(p)?.has(k)) errors.push(`${where}: optional "${k}" never applies`);
  }
}

/** Push each distinct message once (combinations repeat the same error). */
function pushDistinct(errors: string[], seen: Set<string>, key: string, msg: string): void {
  if (seen.has(key)) return;
  seen.add(key);
  errors.push(msg);
}

function checkTower(errors: string[], t: TowerDef): void {
  const where = `towers.${t.id}`;
  // P6-00: 2–3 paths of 4–5 tiers (zod enforces it too; this keeps the message readable)
  if (t.paths.length < MIN_PATHS || t.paths.length > MAX_PATHS)
    errors.push(`${where}: must have ${MIN_PATHS}–${MAX_PATHS} upgrade paths`);
  t.paths.forEach((p, i) => {
    if (p.tiers.length < MIN_PATH_TIERS || p.tiers.length > MAX_TIER)
      errors.push(`${where}.paths.${i}: must have ${MIN_PATH_TIERS}–${MAX_TIER} tiers`);
    p.tiers.forEach((u, ti) =>
      checkOptionalDeclared(errors, `${where}.paths.${i}.tiers.${ti}`, u.patch),
    );
    // XP gates may not go down along a path (a later tier never needs less XP)
    for (let ti = 1; ti < p.tiers.length; ti++) {
      if ((p.tiers[ti]?.xpRequired ?? 0) < (p.tiers[ti - 1]?.xpRequired ?? 0))
        errors.push(`${where}.paths.${i}.tiers.${ti}: xpRequired lower than the tier before`);
    }
  });
  if (t.targetingModes.length > 0 && !t.targetingModes.includes(t.defaultTargeting)) {
    errors.push(`${where}: defaultTargeting "${t.defaultTargeting}" not in targetingModes`);
  }

  // Resolve every legal combination; report each distinct error once.
  const seen = new Set<string>();
  const trace: PatchTrace = new Map();
  let resolvedAll = true;
  const shape = pathShape(t); // P6-00
  for (const tiers of tierCombos(shape)) {
    if (!isLegalTiers(tiers, shape)) continue;
    const at = tiers.every((x) => x === 0) ? `${where}.base` : `${where}[${tiers.join(',')}]`;
    try {
      const l = resolveLoadoutRaw(t, tiers, trace);
      const sub: string[] = [];
      checkLoadout(sub, at, l);
      for (const e of sub) pushDistinct(errors, seen, e.slice(at.length), e);
    } catch (e) {
      if (!(e instanceof PatchError)) throw e;
      resolvedAll = false;
      pushDistinct(errors, seen, e.message, `${at}: ${e.message}`);
    }
  }
  if (resolvedAll) {
    t.paths.forEach((p, i) =>
      p.tiers.forEach((u, ti) =>
        checkOptionalApplied(errors, `${where}.paths.${i}.tiers.${ti}`, u.patch, trace),
      ),
    );
  }
}

function checkContent(c: GameContent, opts: ValidateOptions): string[] {
  const errors: string[] = [];
  checkUniqueIds(errors, 'units', c.units);
  checkUniqueIds(errors, 'towers', c.towers);
  checkUniqueIds(errors, 'heroes', c.heroes);
  checkUniqueIds(errors, 'roundSets', c.roundSets);
  checkUniqueIds(errors, 'maps', c.maps);
  checkUniqueIds(errors, 'difficulties', c.difficulties);
  checkUniqueIds(errors, 'supportDrops', c.supportDrops);
  checkUniqueIds(errors, 'challenges', c.challenges);
  checkUniqueIds(errors, 'research', c.research);

  // Units
  const unitById = new Map(c.units.map((u) => [u.id, u]));
  let childrenOk = true;
  for (const u of c.units) {
    for (const ch of u.children) {
      if (!unitById.has(ch.unit)) {
        errors.push(`units.${u.id}: unknown child "${ch.unit}"`);
        childrenOk = false;
      }
    }
    if (u.boss && !u.fortifiable) errors.push(`units.${u.id}: bosses must be fortifiable`);
    // P5-00: a trail unit must exist and must not spawn trails itself (no runaway spawning)
    if (u.spawnTrail && !unitById.has(u.spawnTrail.unit)) {
      errors.push(`units.${u.id}: unknown spawnTrail unit "${u.spawnTrail.unit}"`);
      childrenOk = false;
    }
  }
  if (childrenOk) {
    for (const u of c.units) {
      if (!u.spawnTrail) continue;
      const stack = [u.spawnTrail.unit];
      const seen = new Set<string>();
      while (stack.length > 0) {
        const id = stack.pop() as string;
        if (seen.has(id)) continue;
        seen.add(id);
        const v = unitById.get(id);
        if (!v) continue;
        if (v.spawnTrail) {
          errors.push(
            `units.${u.id}: spawnTrail unit "${u.spawnTrail.unit}" (via "${id}") spawns trails too`,
          );
          break;
        }
        for (const ch of v.children) stack.push(ch.unit);
      }
    }
  }
  if (childrenOk) {
    try {
      computeRbe(c.units);
    } catch (e) {
      if (!(e instanceof RbeError)) throw e;
      errors.push(`units: ${e.message}`);
    }
  }

  // Towers
  for (const t of c.towers) checkTower(errors, t);
  const towerIds = new Set(c.towers.map((t) => t.id));
  const heroIds = new Set(c.heroes.map((h) => h.id));

  // Heroes: cumulative level patches follow the upgrade rules as one path.
  for (const h of c.heroes) {
    // P3-02: runtime rules (src/sim/heroes.ts)
    if (towerIds.has(h.id)) errors.push(`heroes.${h.id}: id is also a tower id`);
    h.levels.forEach((l, i) => {
      const prev = i === 0 ? 0 : (h.levels[i - 1] as { xp: number }).xp;
      if (i === 0 ? l.xp <= 0 : l.xp <= prev)
        errors.push(`heroes.${h.id}[lvl ${i + 2}]: xp must be > 0 and ascending (got ${l.xp})`);
    });
    if (h.targetingModes.length > 0 && !h.targetingModes.includes(h.defaultTargeting)) {
      errors.push(`heroes.${h.id}: defaultTargeting "${h.defaultTargeting}" not in targetingModes`);
    }
    const trace: PatchTrace = new Map();
    let resolvedAll = true;
    for (let lvl = 0; lvl <= h.levels.length; lvl++) {
      const at = lvl === 0 ? `heroes.${h.id}.base` : `heroes.${h.id}[lvl ${lvl + 1}]`;
      const patches = h.levels.slice(0, lvl).map((x) => x.patch);
      if (lvl > 0) checkOptionalDeclared(errors, at, patches[lvl - 1] as UpgradePatch);
      try {
        checkLoadout(
          errors,
          at,
          applyPatches(
            h.base,
            patches,
            patches.map(() => 0),
            trace,
          ),
        );
      } catch (e) {
        if (!(e instanceof PatchError)) throw e;
        resolvedAll = false;
        errors.push(`${at}: ${e.message}`);
      }
    }
    if (resolvedAll) {
      h.levels.forEach((x, i) =>
        checkOptionalApplied(errors, `heroes.${h.id}[lvl ${i + 2}]`, x.patch, trace),
      );
    }
  }

  // Rounds
  for (const rs of c.roundSets) {
    rs.rounds.forEach((r, i) => {
      const where = `roundSets.${rs.id}.round ${r.round}`;
      if (r.round !== i + 1)
        errors.push(`roundSets.${rs.id}: round #${i} is ${r.round}, expected ${i + 1}`);
      r.groups.forEach((g, gi) => {
        const gw = `${where}.groups.${gi}`;
        const u = unitById.get(g.unit);
        if (!u) {
          errors.push(`${gw}: unknown unit "${g.unit}"`);
          return;
        }
        if (g.modifiers.includes('fortified') && !u.fortifiable) {
          errors.push(`${gw}: "${u.id}" cannot be fortified`);
        }
        if (u.boss) {
          for (const m of g.modifiers) {
            if (m !== 'fortified') errors.push(`${gw}: boss "${u.id}" cannot have "${m}"`);
          }
        }
        const flying = g.modifiers.includes('flying');
        if (g.lane === 'air' && !flying)
          errors.push(`${gw}: lane "air" requires the flying modifier`);
        if (flying && g.lane.startsWith('ground')) {
          errors.push(`${gw}: flying units cannot use "${g.lane}"`);
        }
      });
    });
  }

  // Difficulties
  const roundSetById = new Map(c.roundSets.map((r) => [r.id, r]));
  for (const d of c.difficulties) {
    const rs = roundSetById.get(d.roundSet);
    if (!rs) errors.push(`difficulties.${d.id}: unknown roundSet "${d.roundSet}"`);
    else if (!opts.partial && rs.rounds.length < d.finalRound) {
      errors.push(`difficulties.${d.id}: finalRound ${d.finalRound} > ${rs.rounds.length} rounds`);
    }
  }

  // Maps
  for (const m of c.maps) {
    checkUniqueIds(errors, `maps.${m.id}.lanes`, m.lanes);
    const ground = m.lanes.filter((l) => l.kind === 'ground');
    const air = m.lanes.filter((l) => l.kind === 'air');
    if (ground.length < 1) errors.push(`maps.${m.id}: needs at least one ground lane`);
    if (air.length !== 1) errors.push(`maps.${m.id}: needs exactly one air lane`);
    for (const l of m.lanes) {
      if ((l.kind === 'air') !== (l.id === 'air')) {
        errors.push(`maps.${m.id}.lanes.${l.id}: id does not match kind "${l.kind}"`);
      }
      if (l.kind === 'ground' && l.halfWidth <= 0) {
        errors.push(`maps.${m.id}.lanes.${l.id}: ground lanes need halfWidth > 0`);
      }
    }
  }
  if (!opts.partial && c.maps.length === 0) errors.push('maps: at least one map is required');

  // Challenges, research, support drops
  const diffIds = new Set(c.difficulties.map((d) => d.id));
  // P4-04: round pressure keys are difficulty ids
  for (const m of c.maps) {
    for (const k of Object.keys(m.roundPressure ?? {})) {
      if (!diffIds.has(k)) errors.push(`maps.${m.id}.roundPressure: unknown difficulty "${k}"`);
    }
  }
  // end P4-04
  for (const ch of c.challenges) {
    if (!diffIds.has(ch.difficulty))
      errors.push(`challenges.${ch.id}: unknown difficulty "${ch.difficulty}"`);
    for (const t of ch.rules.allowedTowers ?? []) {
      if (!towerIds.has(t)) errors.push(`challenges.${ch.id}: unknown tower "${t}"`);
    }
    // P5-58: match-level round set override
    if (ch.roundSet !== undefined || ch.finalRound !== undefined) {
      const d = c.difficulties.find((x) => x.id === ch.difficulty);
      const setId = ch.roundSet ?? d?.roundSet;
      const rs = c.roundSets.find((r) => r.id === setId);
      const fin = ch.finalRound ?? d?.finalRound ?? 0;
      if (ch.roundSet !== undefined && !rs)
        errors.push(`challenges.${ch.id}: unknown round set "${ch.roundSet}"`);
      else if (rs && !opts.partial && rs.rounds.length < fin)
        errors.push(`challenges.${ch.id}: finalRound ${fin} > ${rs.rounds.length} rounds`);
    }
  }
  const researchIds = new Set(c.research.map((r) => r.id));
  for (const r of c.research) {
    for (const req of r.requires) {
      if (!researchIds.has(req)) errors.push(`research.${r.id}: unknown requirement "${req}"`);
    }
    for (const e of r.effects) {
      if (e.effect !== 'towerBuff') continue;
      if (e.selector.scope !== 'global')
        errors.push(`research.${r.id}: towerBuff selector scope must be "global"`);
      if (e.buff.pathMods) errors.push(`research.${r.id}: towerBuff cannot use pathMods`);
      for (const t of e.selector.towerIds ?? []) {
        if (!towerIds.has(t) && !heroIds.has(t))
          errors.push(`research.${r.id}: unknown tower "${t}"`);
      }
    }
  }
  for (const s of c.supportDrops) {
    checkAbilityTargeting(errors, `supportDrops.${s.id}`, s);
    s.effects.forEach((e, i) => {
      const sourceBound =
        e.effect === 'signalBehavior' ||
        e.effect === 'addBehavior' ||
        (e.effect === 'buffTowers' &&
          (e.selector.scope === 'self' || e.selector.scope === 'range'));
      if (sourceBound) {
        errors.push(`supportDrops.${s.id}.effects.${i}: "${e.effect}" needs a source tower`);
      }
    });
  }

  return errors;
}

/** Parse + cross-check a raw content bundle. Returns every error found. */
export function validateAll(raw: unknown, opts: ValidateOptions = {}): ValidationResult {
  const parsed = GameContentSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, content: null, errors: fmtZod(parsed.error) };
  const errors = checkContent(parsed.data, opts);
  return errors.length === 0
    ? { ok: true, content: parsed.data, errors: [] }
    : { ok: false, content: parsed.data, errors };
}

/** Like `validateAll` but throws one error listing every problem. For boot and tests. */
export function loadContent(raw: unknown, opts: ValidateOptions = {}): GameContent {
  const r = validateAll(raw, opts);
  if (!r.ok) throw new Error(`Invalid game content:\n  ${r.errors.join('\n  ')}`);
  return r.content;
}
