/**
 * Breachline data contracts (zod schemas + inferred types).
 *
 * EVERY balance number in the game lives in data validated by these schemas.
 * Frozen at gate G1: only opus-engineers may change this file, and any change must be
 * written up in the task card and flagged for the next Fable gate.
 *
 * Conventions
 * - Ids are kebab-case (`pulse-turret`, `spark`). Behavior/ability ids are unique per tower.
 * - Time is in SECONDS, distance in LOGICAL PIXELS (play area is 1280×900), speed is relative
 *   (1.0 = `rules.baseUnitSpeed` px/s). The sim converts to ticks; data never mentions ticks.
 * - `XxxDef` is the parsed (output) type with defaults filled in; `XxxDefInput` is what authors
 *   write in `src/data/**` (defaults optional). Use the `define*` helpers for autocomplete.
 * - Cross-references (child ids, round units, upgrade stat paths) are checked by `validateAll()`
 *   in `./validate.ts`, not here: zod checks shape, `validateAll` checks meaning.
 */
import { z } from 'zod';

// ─────────────────────────────────────────────────────────────────────────────
// Primitives
// ─────────────────────────────────────────────────────────────────────────────

export const IdSchema = z.string().regex(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/, 'ids are kebab-case');
export const HexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'color must be #rrggbb');
const Seconds = z.number().nonnegative();
const PositiveSeconds = z.number().positive();
const Px = z.number().nonnegative();
const Multiplier = z.number().nonnegative();
const Int = z.number().int();
const NonNegInt = z.number().int().nonnegative();

/** A point in logical play-area pixels. */
export const PointSchema = z.tuple([z.number(), z.number()]);
export type Point = z.infer<typeof PointSchema>;
/** Closed polygon, at least 3 vertices, no repeated closing vertex. */
export const PolygonSchema = z.array(PointSchema).min(3);
export type Polygon = z.infer<typeof PolygonSchema>;

export const DAMAGE_TYPES = ['kinetic', 'blast', 'cryo', 'energy'] as const;
export const DamageTypeSchema = z.enum(DAMAGE_TYPES);
export type DamageType = z.infer<typeof DamageTypeSchema>;

/** Which unit domains a tower/behavior can hit. Flying units are `air`; everything else `ground`. */
export const TargetsSchema = z.enum(['ground', 'air', 'both']);
export type Targets = z.infer<typeof TargetsSchema>;

export const TARGETING_MODES = ['first', 'last', 'strong', 'close'] as const;
export const TargetingModeSchema = z.enum(TARGETING_MODES);
export type TargetingMode = z.infer<typeof TargetingModeSchema>;

/**
 * Unit modifiers. `camo`, `regen`, `flying` are inherited by children; `fortified` is not
 * (it doubles layer HP and is only legal on units with `fortifiable: true`).
 */
export const MODIFIER_KEYS = ['camo', 'regen', 'flying', 'fortified'] as const;
export const ModifierKeySchema = z.enum(MODIFIER_KEYS);
export type ModifierKey = z.infer<typeof ModifierKeySchema>;
/** A set of modifiers as written in data (unique entries). The sim stores it as a bitmask. */
export const ModifiersSchema = z
  .array(ModifierKeySchema)
  .refine((a) => new Set(a).size === a.length, 'duplicate modifier')
  .default([]);
export type Modifiers = z.infer<typeof ModifiersSchema>;

/** Tower categories. Used by challenge rules (e.g. Austerity bans `economy`) and aura selectors. */
export const TowerCategorySchema = z.enum(['attack', 'support', 'economy']);
export type TowerCategory = z.infer<typeof TowerCategorySchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Damage, statuses, buffs: the shared building blocks every behavior composes
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One packet of damage. `amount` = layers of HP removed per hit (overkill carries into children).
 * Multipliers are applied in the damage pipeline, after vulnerability bonuses.
 */
export const DamageSpecSchema = z.object({
  amount: z.number().positive(),
  type: DamageTypeSchema,
  /** Immunities this damage ignores (AP Rounds: `['kinetic']` lets kinetic hit Plated). */
  bypassImmunity: z.array(DamageTypeSchema).default([]),
  vsBoss: Multiplier.default(1),
  vsFlying: Multiplier.default(1),
  /** Melt: fortified units take damage as if not fortified. */
  ignoreFortified: z.boolean().default(false),
});
export type DamageSpec = z.infer<typeof DamageSpecSchema>;
export type DamageSpecInput = z.input<typeof DamageSpecSchema>;

/** Which units a status/effect applies to. */
export const AppliesToSchema = z.enum(['all', 'boss', 'nonBoss']);

/**
 * A status applied to a unit (on hit, by an aura, or by an ability).
 * Stacking rule (frozen): statuses with the same `status` AND `stackKey` do not stack; a new
 * application refreshes duration to the max of the two and keeps the stronger magnitude.
 * Different stackKeys coexist (two different `vulnerable` sources add up).
 */
const StatusBase = {
  duration: PositiveSeconds,
  appliesTo: AppliesToSchema.default('all'),
  /** Defaults to the status name; set it to let two sources stack. */
  stackKey: z.string().optional(),
};
export const StatusApplicationSchema = z.discriminatedUnion('status', [
  z.object({
    ...StatusBase,
    status: z.literal('freeze'),
    /** Glacier Core: also freezes units immune to cryo. */
    bypassImmunity: z.boolean().default(false),
    /** If set, bosses are slowed to this speed factor instead of ignoring the freeze. */
    bossSlowFactor: z.number().min(0).max(1).optional(),
  }),
  z.object({ ...StatusBase, status: z.literal('slow'), factor: z.number().min(0).max(1) }),
  z.object({ ...StatusBase, status: z.literal('stun') }),
  z.object({
    ...StatusBase,
    status: z.literal('burn'),
    tickInterval: PositiveSeconds,
    damage: DamageSpecSchema,
  }),
  z.object({
    ...StatusBase,
    /** Shatter / Ionize: hit units take `bonusDamage` extra per hit and lose listed immunities. */
    status: z.literal('vulnerable'),
    bonusDamage: z.number().nonnegative().default(0),
    removeImmunity: z.array(DamageTypeSchema).default([]),
  }),
]);
export type StatusApplication = z.infer<typeof StatusApplicationSchema>;
export type StatusKind = StatusApplication['status'];

/**
 * A stat path addresses one value in a tower's LOADOUT (see `TowerLoadout`):
 *   `range` | `camoDetection` | `targets`
 *   `behaviors.<behaviorId>.<field>[.<field>...]`   e.g. `behaviors.main.projectile.damage.amount`
 *   `abilities.<abilityId>.<field>[.<field>...]`    e.g. `abilities.storm.cooldown`
 * Array ELEMENTS are not addressable. A string array may be replaced whole with `set`; to change
 * an array of objects (e.g. `onHit`), remove and re-add the behavior (structural ops run first, so
 * numeric mods from the other path still apply to the replacement).
 * `validateAll` resolves every path against every legal tier combination.
 */
export const StatPathSchema = z
  .string()
  .regex(
    /^(range|camoDetection|targets|(behaviors|abilities)\.[a-z][a-z0-9-]*(\.[a-zA-Z][a-zA-Z0-9]*)+)$/,
    'bad stat path',
  );
export type StatPath = z.infer<typeof StatPathSchema>;

/**
 * Numeric stat modifications, shared by upgrade patches and runtime buffs.
 * Formula (frozen): value = (base + Σ add) × Π mul, evaluated per stat path.
 */
export const StatModsSchema = z.object({
  add: z.record(StatPathSchema, z.number()).default({}),
  mul: z.record(StatPathSchema, Multiplier).default({}),
});
export type StatMods = z.infer<typeof StatModsSchema>;

/**
 * A buff placed on a tower by an aura, ability, hero or research node.
 * Stacking rule (frozen): buffs with the same `stackKey` do not stack. Exactly one of them
 * applies: highest `priority`, ties broken by lowest source id (deterministic). Different keys
 * stack via the StatMods formula. `grantCamo` is the only boolean a buff may change
 * (Command Relay, Commander Rook).
 */
export const BuffSchema = z.object({
  stackKey: z.string().min(1),
  /** Same-key tie-break: e.g. use the upgrade tier so a T4 aura beats a T2 one. */
  priority: Int.default(0),
  mods: StatModsSchema.default({ add: {}, mul: {} }),
  grantCamo: z.boolean().default(false),
});
export type Buff = z.infer<typeof BuffSchema>;

/** Picks towers for auras / buff abilities / research. All present filters must match. */
export const TowerSelectorSchema = z.object({
  /** `self` = only the source tower (Storm Gatling). */
  scope: z.enum(['self', 'radius', 'global']),
  /** Required when scope = radius (measured center to center). */
  radius: Px.optional(),
  towerIds: z.array(IdSchema).optional(),
  categories: z.array(TowerCategorySchema).optional(),
  includeSelf: z.boolean().default(false),
});
export type TowerSelector = z.infer<typeof TowerSelectorSchema>;

/** Picks units (or a spot) for ability / support-drop effects. */
export const AreaSelectorSchema = z.discriminatedUnion('area', [
  /** Every unit on screen (Tempest, Absolute Zero). */
  z.object({ area: z.literal('screen') }),
  /** Circle around a player-chosen point (Orbital Strike). Ability must have `targeting: 'point'`. */
  z.object({ area: z.literal('point'), radius: Px }),
  /** Circle around the source tower. */
  z.object({ area: z.literal('self'), radius: Px }),
  /** The N strongest units in the tower's range, optionally bosses only (Bunker Buster). */
  z.object({ area: z.literal('strongest'), count: NonNegInt.min(1), bossOnly: z.boolean() }),
]);
export type AreaSelector = z.infer<typeof AreaSelectorSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Behaviors (attack/support/economy modules): discriminated by `kind`
// ─────────────────────────────────────────────────────────────────────────────

/** A projectile as fired by any behavior. Pierce = how many units it can hit before expiring. */
export const ProjectileSpecSchema = z.object({
  speed: z.number().positive(),
  damage: DamageSpecSchema,
  pierce: Int.min(1),
  /** Seconds before it expires if it hasn't used its pierce. */
  lifetime: PositiveSeconds,
  /** Hit radius in px (added to unit size for collision). */
  radius: Px.default(4),
  /** Re-aims toward its target each tick (Homing Darts). */
  homing: z.boolean().default(false),
  onHit: z.array(StatusApplicationSchema).default([]),
  /** Splash on each hit (Missile Battery). Splash damage uses `damage` unless overridden. */
  splash: z
    .object({ radius: Px, pierce: Int.min(1), damage: DamageSpecSchema.optional() })
    .optional(),
  visualKey: z.string().min(1),
});
export type ProjectileSpec = z.infer<typeof ProjectileSpecSchema>;

const BehaviorBase = {
  /** Unique within the tower. Stat paths use it: `behaviors.<id>.…`. `main` by convention. */
  id: IdSchema,
};

/**
 * `projectile`: every `interval` seconds, pick a target with the tower's targeting mode and
 * fire `count` projectiles at it, fanned over `spreadDeg`. (Pulse Turret, Sniper with high speed.)
 */
export const ProjectileBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('projectile'),
  interval: PositiveSeconds,
  count: Int.min(1).default(1),
  spreadDeg: z.number().min(0).max(360).default(0),
  /** Overrides the tower's range for this behavior only. */
  range: Px.optional(),
  projectile: ProjectileSpecSchema,
});

/**
 * All behavior kinds. To add a kind (Wave 2.0):
 *  1. add `XxxBehaviorSchema` with `kind: z.literal('xxx')` and append it below;
 *  2. implement `BehaviorModule<'xxx'>` in `src/sim/behaviors/xxx.ts`, register it in
 *     `src/sim/behaviors/index.ts`;
 *  3. add a reference example in `src/data/examples/` and tests in `tests/sim/`.
 * Planned kinds: burst, chain, aoe, freeze, beam (line pierce), rampBeam (Laser Lance),
 * drone, aura, economy.
 */
export const BehaviorDefSchema = z.discriminatedUnion('kind', [ProjectileBehaviorSchema]);
export type BehaviorDef = z.infer<typeof BehaviorDefSchema>;
export type BehaviorDefInput = z.input<typeof BehaviorDefSchema>;
export type BehaviorKind = BehaviorDef['kind'];
export type BehaviorDefOf<K extends BehaviorKind> = Extract<BehaviorDef, { kind: K }>;

// ─────────────────────────────────────────────────────────────────────────────
// Abilities & effects (shared by tower abilities, hero abilities and Support Drops)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One effect of an ability or support drop. Effects run in array order, in the same tick.
 * Timed effects end automatically after `duration`.
 */
export const EffectSchema = z.discriminatedUnion('effect', [
  /** Supply Drop / Cash Crate / Central Reserve. */
  z.object({ effect: z.literal('grantCash'), amount: NonNegInt }),
  /** Shield Patch. */
  z.object({ effect: z.literal('grantLives'), amount: NonNegInt }),
  /** Storm Gatling (self, 3× rate), Rally (radius), Overwatch-style buffs. */
  z.object({
    effect: z.literal('buffTowers'),
    selector: TowerSelectorSchema,
    buff: BuffSchema,
    duration: PositiveSeconds,
  }),
  /** Maelstrom: the source tower gains a behavior for `duration`. */
  z.object({
    effect: z.literal('addBehavior'),
    behavior: BehaviorDefSchema,
    duration: PositiveSeconds,
  }),
  /** Tempest, Orbital Strike, Bunker Buster: instant damage to the selected units. */
  z.object({
    effect: z.literal('strike'),
    area: AreaSelectorSchema,
    damage: DamageSpecSchema,
    /** Max units hit; omit for unlimited. */
    pierce: Int.min(1).optional(),
    requiresCamoDetection: z.boolean().default(false),
  }),
  /** Absolute Zero, Shockwave-style abilities. */
  z.object({
    effect: z.literal('applyStatus'),
    area: AreaSelectorSchema,
    status: StatusApplicationSchema,
  }),
  /** Spike Strip: a hazard on the track at the chosen point that pops `pops` layers. */
  z.object({
    effect: z.literal('trackHazard'),
    pops: NonNegInt.min(1),
    damage: DamageSpecSchema,
    duration: PositiveSeconds.optional(),
    visualKey: z.string().min(1),
  }),
  /** Laser Lance Solar Lance: set the source's ramp to its max. */
  z.object({ effect: z.literal('fillRamp'), behaviorId: IdSchema }),
]);
export type Effect = z.infer<typeof EffectSchema>;
export type EffectKind = Effect['effect'];

/**
 * An activated ability. Abilities are owned by a tower/hero instance; each has its own cooldown.
 * `targeting: 'point'` means the `useAbility` command must carry x/y.
 */
export const AbilityDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  cooldown: PositiveSeconds,
  /** Cooldown remaining when the ability is first gained (0 = ready immediately). */
  initialCooldown: Seconds.default(0),
  targeting: z.enum(['none', 'point']).default('none'),
  effects: z.array(EffectSchema).min(1),
  iconKey: z.string().min(1),
});
export type AbilityDef = z.infer<typeof AbilityDefSchema>;
export type AbilityDefInput = z.input<typeof AbilityDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Upgrade patch format
// ─────────────────────────────────────────────────────────────────────────────

/**
 * An upgrade is a data patch applied to a tower's LOADOUT.
 *
 * Resolution (frozen, see `src/data/patch.ts`): the effective loadout is a pure function of
 * (TowerDef, tierA, tierB), NOT of purchase order, so UI previews, saves and replays agree.
 *  1. Structural ops run in canonical order A1..A4 then B1..B4:
 *     removeBehavior → addBehavior → removeAbility → addAbility.
 *  2. `set` runs in the same canonical order (later tier of the same path wins).
 *     Setting the same stat path from BOTH paths is a validation error.
 *  3. All `add`s of all purchased tiers are summed onto the value, then all `mul`s multiply it:
 *     value = (setOrBase + Σadd) × Πmul.
 *     A stat path that is `set` to a number anywhere in a tower's tree must not also be
 *     `add`/`mul`'d in that tree (validation error), so authors never get surprise stacking.
 */
export const UpgradePatchSchema = z.object({
  /** Numbers, booleans, strings, or string arrays (e.g. `damage.bypassImmunity`). */
  set: z
    .record(StatPathSchema, z.union([z.number(), z.boolean(), z.string(), z.array(z.string())]))
    .default({}),
  add: z.record(StatPathSchema, z.number()).default({}),
  mul: z.record(StatPathSchema, Multiplier).default({}),
  addBehavior: z.array(BehaviorDefSchema).default([]),
  /** Behavior ids to remove. */
  removeBehavior: z.array(IdSchema).default([]),
  addAbility: z.array(AbilityDefSchema).default([]),
  /** Ability ids to remove. */
  removeAbility: z.array(IdSchema).default([]),
});
export type UpgradePatch = z.infer<typeof UpgradePatchSchema>;
export type UpgradePatchInput = z.input<typeof UpgradePatchSchema>;

export const UpgradeDefSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  cost: NonNegInt,
  /** Tower XP needed before this tier can be bought (T3/T4 gating). 0 = always available. */
  xpRequired: NonNegInt.default(0),
  patch: UpgradePatchSchema,
  /** Tower art swaps at T3/T4. */
  visualKey: z.string().min(1).optional(),
});
export type UpgradeDef = z.infer<typeof UpgradeDefSchema>;

/** Structural rule constants (not balance): 2 paths × 4 tiers, the non-main path caps at 2. */
export const PATH_COUNT = 2;
export const MAX_TIER = 4;
export const SECONDARY_PATH_CAP = 2;

export const UpgradePathSchema = z.object({
  name: z.string().min(1),
  tiers: z.tuple([UpgradeDefSchema, UpgradeDefSchema, UpgradeDefSchema, UpgradeDefSchema]),
});
export type UpgradePath = z.infer<typeof UpgradePathSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Towers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The patchable part of a tower. Upgrades transform it; buffs modify it at runtime.
 * Behaviors read their numbers ONLY from the effective loadout, never from TowerDef.
 */
export const TowerLoadoutSchema = z.object({
  range: Px,
  camoDetection: z.boolean().default(false),
  targets: TargetsSchema,
  behaviors: z.array(BehaviorDefSchema).default([]),
  abilities: z.array(AbilityDefSchema).default([]),
});
export type TowerLoadout = z.infer<typeof TowerLoadoutSchema>;

export const TowerDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  flavor: z.string().min(1),
  category: TowerCategorySchema,
  cost: NonNegInt,
  /** Circle footprint radius in px (PLAN §1.4: 18–32). */
  footprint: z.number().min(18).max(32),
  /** May be placed inside a map's pad-only zones (Drone Bay). */
  allowPadZones: z.boolean().default(false),
  /** Player level that unlocks it (meta progression). */
  unlockLevel: Int.min(1).default(1),
  /** Allowed targeting modes; empty = tower doesn't target (Cryo field, Ore Extractor). */
  targetingModes: z.array(TargetingModeSchema).default([...TARGETING_MODES]),
  defaultTargeting: TargetingModeSchema.default('first'),
  base: TowerLoadoutSchema,
  paths: z.tuple([UpgradePathSchema, UpgradePathSchema]),
  visualKey: z.string().min(1),
});
export type TowerDef = z.infer<typeof TowerDefSchema>;
export type TowerDefInput = z.input<typeof TowerDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Units
// ─────────────────────────────────────────────────────────────────────────────

export const ChildSpawnSchema = z.object({ unit: IdSchema, count: Int.min(1) });

/**
 * One layer type. RBE is derived (`computeRbe`), never authored:
 *   rbe(u) = hp(u) × (fortified ? 2 : 1) + Σ count × rbe(child)
 */
export const UnitDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  layerColor: HexColorSchema,
  children: z.array(ChildSpawnSchema).default([]),
  /** Relative speed (1.0 = rules.baseUnitSpeed px/s). */
  speed: z.number().positive(),
  immunities: z.array(DamageTypeSchema).default([]),
  /** Layer HP. 1 for basic layers; >1 for shells (Bulwark 10) and bosses. */
  hp: Int.min(1).default(1),
  boss: z.boolean().default(false),
  /** May carry the `fortified` modifier (Bulwark and bosses). */
  fortifiable: z.boolean().default(false),
  /** Hitbox radius in px. */
  size: z.number().positive(),
  visualKey: z.string().min(1),
});
export type UnitDef = z.infer<typeof UnitDefSchema>;
export type UnitDefInput = z.input<typeof UnitDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Rounds
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lane selector for a spawn group.
 * - `auto`: flying units take the air lane; ground units round-robin across the map's ground lanes.
 * - `ground-N`: a specific ground lane (taken modulo the map's ground lane count).
 * - `air`: only legal together with the `flying` modifier.
 */
export const LaneSelectorSchema = z.enum(['auto', 'ground-0', 'ground-1', 'air']);
export type LaneSelector = z.infer<typeof LaneSelectorSchema>;

/** Unit i of a group spawns at `delay + i × spacing` seconds after round start. */
export const SpawnGroupSchema = z.object({
  unit: IdSchema,
  count: Int.min(1),
  spacing: Seconds,
  delay: Seconds.default(0),
  modifiers: ModifiersSchema,
  lane: LaneSelectorSchema.default('auto'),
});
export type SpawnGroup = z.infer<typeof SpawnGroupSchema>;
export type SpawnGroupInput = z.input<typeof SpawnGroupSchema>;

export const RoundDefSchema = z.object({
  round: Int.min(1),
  groups: z.array(SpawnGroupSchema).min(1),
  /** Overrides the end-of-round bonus formula for this round. */
  bonusOverride: NonNegInt.optional(),
});
export type RoundDef = z.infer<typeof RoundDefSchema>;
export type RoundDefInput = z.input<typeof RoundDefSchema>;

/** An ordered list of rounds 1..N (contiguous). */
export const RoundSetSchema = z.object({ id: IdSchema, rounds: z.array(RoundDefSchema).min(1) });
export type RoundSet = z.infer<typeof RoundSetSchema>;
export type RoundSetInput = z.input<typeof RoundSetSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Maps
// ─────────────────────────────────────────────────────────────────────────────

/** Lane ids are `ground-0`, `ground-1`, … and `air`. Points run spawn → Core. */
export const LaneDefSchema = z.object({
  id: z.string().regex(/^(ground-\d|air)$/),
  kind: z.enum(['ground', 'air']),
  points: z.array(PointSchema).min(2),
  /** Half the visual track width; blocks placement (ground lanes only, air lanes never block). */
  halfWidth: Px.default(0),
});
export type LaneDef = z.infer<typeof LaneDefSchema>;

export const MapDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  flavor: z.string().min(1),
  tier: z.enum(['beginner', 'intermediate', 'advanced']),
  /** Play-area size in logical px (1280×900 in v1.0). */
  size: z.object({ w: z.number().positive(), h: z.number().positive() }),
  lanes: z.array(LaneDefSchema).min(2),
  blocked: z.array(PolygonSchema).default([]),
  /** Only towers with `allowPadZones` may be placed inside these. */
  padZones: z.array(PolygonSchema).default([]),
  backgroundKey: z.string().min(1),
});
export type MapDef = z.infer<typeof MapDefSchema>;
export type MapDefInput = z.input<typeof MapDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Heroes (stub: framework is Phase 3, shape frozen now)
// ─────────────────────────────────────────────────────────────────────────────

/** A hero is a tower-like unit with levels instead of upgrade paths. Level patches are cumulative. */
export const HeroDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  flavor: z.string().min(1),
  cost: NonNegInt,
  footprint: z.number().min(18).max(32),
  unlockLevel: Int.min(1).default(1),
  targetingModes: z.array(TargetingModeSchema).default([...TARGETING_MODES]),
  base: TowerLoadoutSchema,
  /** levels[i] is reached at `xp` total; levels[0] is level 2. Uses the upgrade patch format. */
  levels: z
    .array(z.object({ xp: NonNegInt, description: z.string().min(1), patch: UpgradePatchSchema }))
    .max(9),
  visualKey: z.string().min(1),
});
export type HeroDef = z.infer<typeof HeroDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Support drops, research, challenges, difficulty, rules
// ─────────────────────────────────────────────────────────────────────────────

export const SupportDropDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  shardCost: NonNegInt,
  maxPerMatch: Int.min(1),
  targeting: z.enum(['none', 'point']).default('none'),
  allowedInChallenges: z.boolean().default(true),
  effects: z.array(EffectSchema).min(1),
  iconKey: z.string().min(1),
});
export type SupportDropDef = z.infer<typeof SupportDropDefSchema>;

/** Rule modifiers layered over a difficulty (Challenges, Sandbox, Freeplay). All optional. */
export const RuleModifiersSchema = z.object({
  allowedTowers: z.array(IdSchema).optional(),
  /** Restricted Arsenal: pick this many random allowed towers at match start (seeded). */
  randomTowerCount: Int.min(1).optional(),
  bannedCategories: z.array(TowerCategorySchema).default([]),
  unitHpMul: z.number().positive().default(1),
  forceFortifiedBosses: z.boolean().default(false),
  livesOverride: Int.min(1).optional(),
  sellingDisabled: z.boolean().default(false),
  supportDropsDisabled: z.boolean().default(false),
  forceAutoStart: z.boolean().default(false),
  infiniteCash: z.boolean().default(false),
  infiniteLives: z.boolean().default(false),
});
export type RuleModifiers = z.infer<typeof RuleModifiersSchema>;
export type RuleModifiersInput = z.input<typeof RuleModifiersSchema>;

export const ChallengeDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Difficulty the challenge is played on. */
  difficulty: IdSchema,
  rules: RuleModifiersSchema,
});
export type ChallengeDef = z.infer<typeof ChallengeDefSchema>;

/** Permanent effects of a research node (applied at match start). */
export const ResearchEffectSchema = z.discriminatedUnion('effect', [
  z.object({ effect: z.literal('towerBuff'), selector: TowerSelectorSchema, buff: BuffSchema }),
  z.object({ effect: z.literal('startCash'), add: Int }),
  z.object({ effect: z.literal('livesPerRound'), add: NonNegInt }),
]);
export const ResearchNodeDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  branch: z.enum(['kinetic', 'ordnance', 'tech', 'logistics']),
  cost: Int.min(1).default(1),
  requires: z.array(IdSchema).default([]),
  effects: z.array(ResearchEffectSchema).min(1),
});
export type ResearchNodeDef = z.infer<typeof ResearchNodeDefSchema>;

export const DifficultyDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  lives: Int.min(1),
  startCash: NonNegInt,
  priceMultiplier: z.number().positive(),
  finalRound: Int.min(1),
  shardMultiplier: Multiplier,
  roundSet: IdSchema,
});
export type DifficultyDef = z.infer<typeof DifficultyDefSchema>;

/** Global balance rules (PLAN §1.2, §1.4). One object for the whole game. */
export const GameRulesSchema = z.object({
  /** px/s for a unit with speed 1.0. */
  baseUnitSpeed: z.number().positive(),
  cashPerLayer: NonNegInt,
  roundBonusBase: NonNegInt,
  roundBonusPerRound: NonNegInt,
  sellRefund: z.number().min(0).max(1),
  /** Refund when sold in the same round phase it was placed (undo). */
  sameRoundRefund: z.number().min(0).max(1),
  /** Prices are rounded to the nearest multiple of this after the difficulty multiplier. */
  priceRounding: Int.min(1),
  /** Allowed fast-forward speeds. */
  speeds: z.array(Int.min(1)).min(1),
  /** Seconds between a round ending and the next auto-starting. */
  autoStartDelay: Seconds,
  /** Seconds between regen growth steps. */
  regenInterval: PositiveSeconds,
  /** Max px a child is placed behind/ahead of its parent when spawned from a pop. */
  childSpread: Px,
  freeplay: z.object({
    /** Pop income multiplier once past `popIncomeDropRound`. */
    popIncomeDropRound: Int.min(1),
    popIncomeMul: Multiplier,
    hpScalePerRound: z.number().nonnegative(),
    speedScalePerRound: z.number().nonnegative(),
  }),
});
export type GameRules = z.infer<typeof GameRulesSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Content bundle
// ─────────────────────────────────────────────────────────────────────────────

/** Everything the game loads. `validateAll()` parses + cross-checks one of these. */
export const GameContentSchema = z.object({
  rules: GameRulesSchema,
  difficulties: z.array(DifficultyDefSchema).default([]),
  units: z.array(UnitDefSchema).default([]),
  towers: z.array(TowerDefSchema).default([]),
  heroes: z.array(HeroDefSchema).default([]),
  roundSets: z.array(RoundSetSchema).default([]),
  maps: z.array(MapDefSchema).default([]),
  supportDrops: z.array(SupportDropDefSchema).default([]),
  challenges: z.array(ChallengeDefSchema).default([]),
  research: z.array(ResearchNodeDefSchema).default([]),
});
export type GameContent = z.infer<typeof GameContentSchema>;
export type GameContentInput = z.input<typeof GameContentSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Authoring helpers (identity functions that give autocomplete on the INPUT type)
// ─────────────────────────────────────────────────────────────────────────────

export const defineTower = (def: TowerDefInput): TowerDefInput => def;
export const defineUnits = (defs: UnitDefInput[]): UnitDefInput[] => defs;
export const defineRoundSet = (def: RoundSetInput): RoundSetInput => def;
export const defineMap = (def: MapDefInput): MapDefInput => def;
