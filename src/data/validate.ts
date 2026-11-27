/**
 * `validateAll(raw)`: parse a content bundle with zod, then check every cross-reference.
 *
 * Shape errors come from zod; meaning errors come from here:
 * - unique ids per collection
 * - unit children exist and the child graph has no cycles
 * - towers: exactly 2 paths × 4 tiers, unique behavior/ability ids, every legal tier combination
 *   resolves (stat paths exist, types match) and re-parses against the schemas, no numeric stat
 *   path is both `set` and `add`/`mul`'d, point-area effects only on point-targeted abilities
 * - rounds: contiguous 1..N, units exist, modifier legality (fortified only on fortifiable units,
 *   no camo/regen/flying on bosses), lane legality
 * - difficulties/challenges/research/heroes/maps reference things that exist
 *
 * Use it in tests and at boot. It never throws on bad data; it returns all errors at once.
 */
import type { z } from 'zod';
import { PatchError, applyPatches, isLegalTiers, resolveLoadout } from './patch';
import { RbeError, computeRbe } from './rbe';
import {
  AbilityDefSchema,
  BehaviorDefSchema,
  GameContentSchema,
  MAX_TIER,
  type AbilityDef,
  type Effect,
  type GameContent,
  type TowerDef,
  type TowerLoadout,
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

function checkLoadoutShape(errors: string[], where: string, l: TowerLoadout): void {
  checkUniqueIds(errors, `${where}.behaviors`, l.behaviors);
  checkUniqueIds(errors, `${where}.abilities`, l.abilities);
  for (const b of l.behaviors) {
    const r = BehaviorDefSchema.safeParse(b);
    if (!r.success) for (const e of fmtZod(r.error)) errors.push(`${where}.behaviors.${b.id}.${e}`);
  }
  for (const a of l.abilities) {
    const r = AbilityDefSchema.safeParse(a);
    if (!r.success) for (const e of fmtZod(r.error)) errors.push(`${where}.abilities.${a.id}.${e}`);
    checkAbilityTargeting(errors, `${where}.abilities.${a.id}`, a);
  }
}

const needsPoint = (e: Effect): boolean =>
  e.effect === 'trackHazard' ||
  ((e.effect === 'strike' || e.effect === 'applyStatus') && e.area.area === 'point');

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

function checkTower(errors: string[], t: TowerDef): void {
  const where = `towers.${t.id}`;
  if (t.paths.length !== 2) errors.push(`${where}: must have exactly 2 upgrade paths`);
  t.paths.forEach((p, i) => {
    if (p.tiers.length !== MAX_TIER) errors.push(`${where}.paths.${i}: must have exactly 4 tiers`);
  });
  if (t.targetingModes.length > 0 && !t.targetingModes.includes(t.defaultTargeting)) {
    errors.push(`${where}: defaultTargeting "${t.defaultTargeting}" not in targetingModes`);
  }
  checkLoadoutShape(errors, `${where}.base`, t.base);

  // Numeric stat paths must use exactly one op family (set XOR add/mul) across the whole tree.
  const numericSet = new Set<string>();
  const arith = new Set<string>();
  for (const p of t.paths) {
    for (const u of p.tiers) {
      for (const [k, v] of Object.entries(u.patch.set))
        if (typeof v === 'number') numericSet.add(k);
      for (const k of Object.keys(u.patch.add)) arith.add(k);
      for (const k of Object.keys(u.patch.mul)) arith.add(k);
    }
  }
  for (const k of numericSet) {
    if (arith.has(k)) errors.push(`${where}: "${k}" is both set and add/mul'd; pick one op`);
  }

  // Resolve every legal combination; report each distinct error once.
  const seen = new Set<string>();
  for (let a = 0; a <= MAX_TIER; a++) {
    for (let b = 0; b <= MAX_TIER; b++) {
      if (!isLegalTiers([a, b])) continue;
      try {
        const l = resolveLoadout(t, [a, b]);
        const sub: string[] = [];
        checkLoadoutShape(sub, `${where}[${a},${b}]`, l);
        for (const e of sub) {
          if (seen.has(e)) continue;
          seen.add(e);
          errors.push(e);
        }
      } catch (e) {
        if (!(e instanceof PatchError)) throw e;
        const msg = `${where}[${a},${b}]: ${e.message}`;
        if (!seen.has(e.message)) {
          seen.add(e.message);
          errors.push(msg);
        }
      }
    }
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

  // Heroes: cumulative level patches must resolve.
  for (const h of c.heroes) {
    checkLoadoutShape(errors, `heroes.${h.id}.base`, h.base);
    for (let lvl = 1; lvl <= h.levels.length; lvl++) {
      try {
        const l = applyPatches(
          h.base,
          h.levels.slice(0, lvl).map((x) => x.patch),
        );
        checkLoadoutShape(errors, `heroes.${h.id}[lvl ${lvl + 1}]`, l);
      } catch (e) {
        if (!(e instanceof PatchError)) throw e;
        errors.push(`heroes.${h.id}[lvl ${lvl + 1}]: ${e.message}`);
      }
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
  for (const ch of c.challenges) {
    if (!diffIds.has(ch.difficulty))
      errors.push(`challenges.${ch.id}: unknown difficulty "${ch.difficulty}"`);
    for (const t of ch.rules.allowedTowers ?? []) {
      if (!towerIds.has(t)) errors.push(`challenges.${ch.id}: unknown tower "${t}"`);
    }
  }
  const researchIds = new Set(c.research.map((r) => r.id));
  for (const r of c.research) {
    for (const req of r.requires) {
      if (!researchIds.has(req)) errors.push(`research.${r.id}: unknown requirement "${req}"`);
    }
    for (const e of r.effects) {
      if (e.effect !== 'towerBuff') continue;
      for (const t of e.selector.towerIds ?? []) {
        if (!towerIds.has(t)) errors.push(`research.${r.id}: unknown tower "${t}"`);
      }
    }
  }
  for (const s of c.supportDrops) checkAbilityTargeting(errors, `supportDrops.${s.id}`, s);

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
