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

/**
 * Which unit domains a tower can hit. Flying units are `air`; everything else `ground`. Set per
 * TOWER (`TowerLoadout.targets`): it filters the tower's targeting queries, and every projectile
 * the tower fires collides only with units of those domains. There is no per-behavior or
 * per-projectile override yet (an optional `ProjectileSpec.targets` can be added later,
 * additively).
 */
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
 *
 * Stacking rule (frozen): statuses with the same `status` AND `stackKey` do not stack. When a new
 * application meets an existing one, `isStrongerStatus(next, current)` (src/sim/status.ts) decides:
 *  - strictly stronger → the new application REPLACES the old one wholesale (every field, the
 *    duration, and the credited source tower);
 *  - otherwise → the old fields and credited tower stay; only the duration is extended to
 *    max(remaining, new duration).
 * "Stronger" per status (compared in order, first difference wins):
 *   freeze:     bypassImmunity (true beats false), then lower bossSlowFactor (absent = no boss slow)
 *   slow:       lower factor
 *   stun:       never stronger (refresh only)
 *   burn:       higher damage per second (damage.amount / tickInterval)
 *   vulnerable: more removeImmunity entries, then higher bonusDamage
 * Pop credit for damage dealt BY a status (burn ticks) goes to the credited source tower.
 * Different stackKeys coexist (two different `vulnerable` sources add up).
 * Status durations pause in the build phase (see the tick order in src/sim/world.ts).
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
/** P2-01: the authoring (input) type of a status. */
export type StatusApplicationInput = z.input<typeof StatusApplicationSchema>;
export type StatusKind = StatusApplication['status'];

/**
 * A stat path addresses one value in a tower's LOADOUT (see `TowerLoadout`):
 *   `range` | `camoDetection` | `targets`
 *   `behaviors.<behaviorId>.<field>[.<field>...]`   e.g. `behaviors.main.projectile.damage.amount`
 *   `abilities.<abilityId>.<field>[.<field>...]`    e.g. `abilities.storm.cooldown`
 * Array ELEMENTS are not addressable. Arrays are changed with `set` (string arrays, replaced
 * whole) or `append` (any array, e.g. `behaviors.main.projectile.onHit`). Remove/re-add a
 * behavior only for a true kind swap.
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
 * Numeric modifications addressed by stat path. Used by `Buff.pathMods` (self buffs only).
 * value = (value + Σ add) × Π mul. A path missing on the target is skipped (never throws).
 */
export const StatModsSchema = z.object({
  add: z.record(StatPathSchema, z.number()).default({}),
  mul: z.record(StatPathSchema, Multiplier).default({}),
});
export type StatMods = z.infer<typeof StatModsSchema>;

/**
 * The fixed vocabulary of GENERIC tower stats a cross-tower buff may change, so a buff never
 * needs to know a target's behavior ids. Who applies what (G0-delta D1, frozen):
 *   range   BEHAVIOR applies it: `buffedRange(def.range ?? self.loadout.range, self.buffs)`
 *   rate    BEHAVIOR applies it: timers run at `rateFactor(self.buffs)` × real time
 *           (`state.cooldown -= ctx.dt * rateFactor(self.buffs)`). Base 1; `mul: { rate: 3 }` =
 *           3× faster, `add: { rate: 0.1 }` = +10%. The combined factor is clamped to
 *           [0, MAX_RATE_FACTOR]; 0 stops the timer.
 *   damage  WORLD applies it to `amount` of every DamageSpec the tower deals (ctx.fireProjectile
 *           samples it at fire time, ctx.damageUnit at call time, statuses at application)
 *   pierce  WORLD applies it to projectile and splash pierce, sampled at fire time (integers:
 *           rounded half up, minimum 1)
 * A single buff may not make rate non-positive on its own: `mul.rate` must be > 0 and
 * `add.rate` > -1.
 */
export const BUFF_STATS = ['range', 'rate', 'damage', 'pierce'] as const;
export type BuffStat = (typeof BUFF_STATS)[number];
const BuffStatAdd = z
  .object({
    range: z.number().optional(),
    /** > -1: on its own a buff never stops a tower (1 + add > 0). */
    rate: z.number().gt(-1).optional(),
    damage: z.number().optional(),
    pierce: z.number().optional(),
  })
  .strict();
const BuffStatMul = z
  .object({
    range: Multiplier.optional(),
    /** > 0: a zero rate multiplier is not a buff (D3). */
    rate: z.number().positive().optional(),
    damage: Multiplier.optional(),
    pierce: Multiplier.optional(),
  })
  .strict();

/**
 * A buff placed on a tower by an aura, ability, hero or research node.
 *
 * Layering (frozen): upgrades resolve first (the tower's loadout for its tiers); buffs layer on
 * top. For each generic stat s: effective = (resolved + Σ add_s) × Π mul_s over the applying
 * buffs (resolved rate = 1). A stat the target does not have (damage on an economy tower) is
 * skipped, never an error.
 * Stacking rule (frozen): buffs with the same `stackKey` do not stack. Exactly one of them
 * applies: highest `priority`, then lowest source id, then EARLIEST in the tower's active-buff
 * list (a total order; the list is kept in application order, oldest first, so research nodes
 * and support drops that share source id -1 still resolve to exactly one). Different keys stack
 * via the formula above.
 * `grantCamo` is the only boolean a buff may change (Command Relay, Commander Rook).
 * `pathMods` address the target's own stat paths and are legal ONLY when the selector scope is
 * `self` (validated against the owning tower's loadouts); a missing path at runtime is skipped.
 * Heroes are buff targets like towers: they match `self`/`range`/`radius`/`global`, may be
 * named in `towerIds`, and never match a `categories` filter (heroes have no category).
 * Buff durations pause in the build phase.
 */
export const BuffSchema = z.object({
  stackKey: z.string().min(1),
  /** Same-key tie-break: e.g. use the upgrade tier so a T4 aura beats a T2 one. */
  priority: Int.default(0),
  add: BuffStatAdd.default({}),
  mul: BuffStatMul.default({}),
  pathMods: StatModsSchema.optional(),
  grantCamo: z.boolean().default(false),
});
export type Buff = z.infer<typeof BuffSchema>;
export type BuffInput = z.input<typeof BuffSchema>;

/**
 * Picks towers (and heroes) for auras / buff abilities / research. All present filters must match.
 * Scopes:
 *   self    only the source tower (Storm Gatling)
 *   range   towers within the source tower's CURRENT effective range (an aura that grows with
 *           range upgrades needs no second patch)
 *   radius  towers within `radius` px (required), measured center to center
 *   global  every tower (research nodes must use this)
 *   point   P5-58: ONE tower, the one nearest the player-chosen point among those within
 *           `radius` px (required) of it that pass the filters (ties: earliest placed). Only in
 *           `buffTowers` effects of abilities / Support Drops with `targeting: 'point'`; never in
 *           auras or research. The source tower is skipped unless `includeSelf`. `useAbility` /
 *           `useSupportDrop` is rejected `targetRequired` when no tower qualifies (nothing is
 *           spent). Juno's Overclock.
 */
export const TowerSelectorSchema = z
  .object({
    scope: z.enum(['self', 'range', 'radius', 'global', 'point']), // P5-58: + point
    radius: Px.optional(),
    towerIds: z.array(IdSchema).optional(),
    categories: z.array(TowerCategorySchema).optional(),
    includeSelf: z.boolean().default(false),
  })
  .refine((s) => (s.scope === 'radius' || s.scope === 'point') === (s.radius !== undefined), {
    message: '`radius` is required for scopes "radius" and "point" and only allowed there',
    path: ['radius'],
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
  /**
   * P2-01: a straight line from the source tower, `length` px long and `width` px wide (Overload
   * Beam). It points at the chosen point when the ability has `targeting: 'point'`, else along
   * the tower's current aim. Tower/hero abilities only (a support drop has no source tower).
   */
  z.object({
    area: z.literal('line'),
    width: z.number().positive(),
    length: z.number().positive(),
  }),
  /**
   * P5-00: an arc from the source tower, `angle` degrees wide (centred on the aim) and `length`
   * px long (Inferno-style ability). Aimed like `line`: at the chosen point with `targeting:
   * 'point'`, else along the tower's current aim. Same hitbox rule as the `cone` behavior.
   * Tower/hero abilities only.
   */
  z.object({
    area: z.literal('cone'),
    angle: z.number().positive().max(360),
    length: z.number().positive(),
  }),
]);
export type AreaSelector = z.infer<typeof AreaSelectorSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Behaviors (attack/support/economy modules): discriminated by `kind`
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The fields every projectile has (the top-level spec AND a sub-munition). Not exported: use
 * `ProjectileSpecSchema` / `SubProjectileSpecSchema`.
 */
const ProjectileFields = {
  speed: z.number().positive(),
  damage: DamageSpecSchema,
  pierce: Int.min(1),
  /** Seconds before it expires if it hasn't used its pierce. */
  lifetime: PositiveSeconds,
  /** Hit radius in px (added to unit size for collision). */
  radius: Px.default(4),
  /**
   * Re-aims toward the unit it was fired at every tick (Homing Darts). It stops steering and
   * flies straight on (along its current direction) once it has HIT that unit, so any pierce
   * left goes into whatever is behind it, or once that unit is gone (destroyed or leaked), or
   * once this projectile can no longer hit it (it popped into a layer immune to the shot, or out
   * of the tower's domain; G1-delta D1). It never retargets.
   */
  homing: z.boolean().default(false),
  /**
   * Statuses applied to each unit it hits directly (src/sim/status.ts; skipped if the hit
   * destroyed it), and (G2a F2) to every child that hit spawned.
   */
  onHit: z.array(StatusApplicationSchema).default([]),
  /**
   * Splash on each hit (Missile Battery): the hit unit takes `damage`; up to `pierce` OTHER units
   * within `radius` (+ their size) of it take `splash.damage` (else `damage`), picked in store
   * order, skipping units immune to it. "Other" excludes the directly hit unit AND every child
   * the direct hit just spawned (the blast sees the units as they were when the shot landed, so
   * splash never pops a second layer of the unit it hit). Damage and pierce buffs apply to
   * splash too.
   * Fragmentation (Missile B2, "adds kinetic shrapnel so it hurts Void"): put
   * `bypassImmunity: ['blast']` on the MAIN `damage` (and on `splash.damage` if set). A kinetic
   * `splash.damage` alone is not enough: the tower targets and hits directly with the main damage,
   * so it would never pick a Void to land on.
   * G2a F4.1 `splash.onHit` (Shockwave, "stuns everything in radius"): statuses applied to each
   * splashed unit that survives the splash damage, and to the children that splash hit spawned.
   * The DIRECT hit gets the projectile's `onHit`, not these: to stun the impacted unit too, list
   * the status in both. Upgrades `append` to `behaviors.<id>.projectile.splash.onHit`.
   */
  splash: z
    .object({
      radius: Px,
      pierce: Int.min(1),
      damage: DamageSpecSchema.optional(),
      onHit: z.array(StatusApplicationSchema).default([]), // G2a F4.1
    })
    .optional(),
  visualKey: z.string().min(1),
};

/**
 * G2a F4.2: a sub-munition projectile (a cluster bomblet, a flak fragment). Every field of a
 * projectile EXCEPT `onImpact` / `onExpire`: sub-munitions never spawn sub-munitions (one level
 * deep, so every spec is known and interned at compile time).
 */
export const SubProjectileSpecSchema = z.object(ProjectileFields);
export type SubProjectileSpec = z.infer<typeof SubProjectileSpecSchema>;

/**
 * G2a F4.2: `count` sub-munitions fanned over `spreadDeg` around the parent's travel direction,
 * spawned at the parent's position (src/sim/world.ts `spawnSubmunitions`):
 *   spreadDeg = 360  a full ring, 360/count apart, the first one straight ahead (the default)
 *   spreadDeg < 360  from -spread/2 to +spread/2 in (count - 1) equal steps (count 1: ahead)
 * Each child is a normal projectile of the tower that fired the parent (credited to it; the
 * tower's CURRENT damage/pierce buffs are sampled when the child spawns, neutral if the tower
 * was sold) and starts with a COPY of the parent's hit list, so it never hits the unit the
 * parent just hit, or the children that hit split off. `homing` children fly straight (no lock).
 */
export const SubmunitionSchema = z.object({
  count: Int.min(1),
  spreadDeg: z.number().min(0).max(360).default(360),
  projectile: SubProjectileSpecSchema,
});
export type Submunition = z.infer<typeof SubmunitionSchema>;

/**
 * A projectile as fired by any behavior. Pierce = how many units it can hit before expiring.
 * Hitscan (an instant hit on the CHOSEN target at any range, Rail Sniper) is not a projectile:
 * use a `chain` behavior with `jumps: 0` (src/data/examples/rail-hitscan.ts). A fast projectile
 * hits whatever it meets FIRST on its line, so Strong/Last targeting would not land on the pick.
 */
export const ProjectileSpecSchema = z.object({
  ...ProjectileFields,
  /**
   * G2a F4.2 (Cluster Payload): sub-munitions spawned at EACH direct hit, at the hit unit's
   * position, after the hit's damage, statuses and splash. See `SubmunitionSchema`.
   */
  onImpact: SubmunitionSchema.optional(),
  /**
   * G2a F4.2: sub-munitions spawned where the projectile EXPIRES because its `lifetime` ran out
   * (airburst at max range). Not when its pierce is used up (that is an impact) and not when it
   * leaves the map.
   */
  onExpire: SubmunitionSchema.optional(),
});
export type ProjectileSpec = z.infer<typeof ProjectileSpecSchema>;
export type ProjectileSpecInput = z.input<typeof ProjectileSpecSchema>;

/**
 * G2a F4.3 (Burst Fire): fire `shots` attacks per `interval` instead of one, `spacing` seconds
 * apart (rate buffs scale `spacing` like the interval). Shot 1 fires when the interval comes due
 * (the usual rule-6 timer); shots 2..N follow at `spacing`, each re-picking the tower's target
 * (no target = the rest of the volley is dropped, nothing is banked). `validateAll` requires
 * (shots − 1) × spacing < interval at every tier, so a volley always ends before the next one.
 * On `projectile` each shot is a full `count`/`spreadDeg` fan; on `chain` each shot is a chain.
 * Upgrades: `set` `behaviors.<id>.volley` to add it, `add` to `volley.shots` (integers: `add`
 * or `set`, never a fractional `mul`), `mul` on `volley.spacing`.
 */
export const VolleySchema = z.object({
  shots: Int.min(2),
  spacing: PositiveSeconds,
});
export type Volley = z.infer<typeof VolleySchema>;

const BehaviorBase = {
  /** Unique within the tower. Stat paths use it: `behaviors.<id>.…`. `main` by convention. */
  id: IdSchema,
};

/**
 * `projectile`: every `interval` seconds, pick a target with the tower's targeting mode and
 * fire `count` projectiles at it, fanned over `spreadDeg`. (Pulse Turret, Scatter Node, Missile
 * Battery.) For the Rail Sniper's instant hit use `chain` with `jumps: 0` (hitscan).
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
  /** G2a F4.3: several shots per interval (Burst Fire). See `VolleySchema`. */
  volley: VolleySchema.optional(),
});

// ── P2-01 behavior kinds (burst, chain, beam, rampBeam, aura) ───────────────────────────────
// Every attack kind below picks targets with the TOWER's targeting mode, `targets` domain and
// camo detection, idles while nothing is in range (rule 6), and runs its damage through the
// world's pipeline (`ctx.damageUnit`), so damage/pierce buffs, immunities, `bypassImmunity`,
// `vsBoss`, `vsFlying`, `ignoreFortified` and vulnerable statuses all apply. Statuses in an
// `onHit` / `statuses` list must be part of the content (they are interned at compile time).

/**
 * `burst`: every `interval` seconds, while at least one unit is in range, one instant pulse hits
 * EVERY targetable unit within `range` (the behavior's, else the tower's, after range buffs) of
 * the tower, in store order, at most `pierce` units (omit = all; pierce buffs apply): `damage`
 * (optional), then `status` (optional), then each of `statuses`. Cryo Emitter freeze field,
 * Shockwave-style pulses. Units the damage can't hurt (immune) still get the statuses (each status
 * checks its own rules, e.g. freeze vs cryo-immune units). Not for Scatter's ring of shards: that
 * is a `projectile` with `spreadDeg: 360`.
 * `status` is the MAIN status as its own field because stat paths can't address array elements:
 * upgrades change it with `behaviors.main.status.duration` (mul/add) or
 * `behaviors.main.status.bypassImmunity` (set); extra statuses go into `statuses` with `append`.
 */
export const BurstBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('burst'),
  interval: PositiveSeconds,
  range: Px.optional(),
  damage: DamageSpecSchema.optional(),
  status: StatusApplicationSchema.optional(),
  statuses: z.array(StatusApplicationSchema).default([]),
  pierce: Int.min(1).optional(),
  /** Render key for the pulse ring (`towerFx` event, fx 'burst'). */
  visualKey: z.string().min(1),
});

/**
 * HITSCAN (G2a F4.4): `chain` with `jumps: 0` (and `jumpRadius: 0`) is an instant hit on exactly
 * the unit the tower's targeting mode picked, at any range: the Rail Sniper base attack
 * (src/data/examples/rail-hitscan.ts). Pierce buffs add jumps (units hit = buffedPierce(1 +
 * jumps)), so give a hitscan tower a `jumpRadius` > 0 only if pierce buffs should chain it.
 *
 * `chain`: every `interval` seconds hit the tower's target, then jump `jumps` more times. Each
 * jump goes to the CLOSEST targetable unit within `jumpRadius` of the unit just hit that this
 * chain has not hit yet (ties: lowest unit id), never to a child the chain itself spawned. Jump
 * k (0 = first hit) deals `damage` × falloff^k. Units hit per chain = buffedPierce(1 + jumps)
 * (pierce buffs add jumps). `onHit` statuses go to every unit hit. Arc Coil.
 */
export const ChainBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('chain'),
  interval: PositiveSeconds,
  range: Px.optional(),
  damage: DamageSpecSchema,
  jumps: NonNegInt,
  jumpRadius: Px,
  /** Damage scale per jump (0.8 = each jump deals 80% of the previous one). */
  falloff: Multiplier.default(1),
  onHit: z.array(StatusApplicationSchema).default([]),
  visualKey: z.string().min(1),
  /** G2a F4.3: several chains per interval (Rail Sniper hitscan + Burst Fire). See `VolleySchema`. */
  volley: VolleySchema.optional(),
});

/**
 * `beam`: every `interval` seconds, aim at the tower's target and hit every unit whose hitbox the
 * straight line from the tower along that aim, `length` px long and `width` px wide, touches, in
 * order along the line (ties: store order), at most `pierce` units (pierce buffs apply). Instant
 * (no travel time). Rail Conversion, Overload-style lines.
 */
export const BeamBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('beam'),
  interval: PositiveSeconds,
  /** Targeting range (the beam itself is `length` long). */
  range: Px.optional(),
  length: z.number().positive(),
  width: z.number().positive(),
  pierce: Int.min(1),
  damage: DamageSpecSchema,
  onHit: z.array(StatusApplicationSchema).default([]),
  visualKey: z.string().min(1),
});

/**
 * `rampBeam` (Laser Lance): `beams` beams, each LOCKED on one unit (no two beams on the same
 * unit). Every `interval` seconds each locked beam deals `damage` × scale, where
 *   ramp  = min(1, held / rampTime)        held = seconds on THIS unit id (round time only)
 *   scale = (1 + (maxScale − 1) × ramp) × (1 + crossBoost × Σ ramp of the OTHER beams)
 * A beam keeps its lock while the unit is alive, targetable and in range (pops keep the id, so
 * the lock survives them). When it loses the unit it retargets with the tower's targeting mode
 * and `held` resets to 0; if the unit was KILLED by this beam, `held` keeps `retainOnKill` × its
 * value (Refractor). Signal `fill-ramp` (value = seconds): every beam jumps to full ramp and for
 * `value` seconds the max is multiplied by `overdriveMul` (Solar Lance).
 */
export const RampBeamBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('rampBeam'),
  interval: PositiveSeconds,
  range: Px.optional(),
  damage: DamageSpecSchema,
  beams: Int.min(1).default(1),
  rampTime: PositiveSeconds,
  maxScale: z.number().min(1),
  retainOnKill: z.number().min(0).max(1).default(0),
  crossBoost: Multiplier.default(0),
  overdriveMul: z.number().min(1).default(1),
  onHit: z.array(StatusApplicationSchema).default([]),
  visualKey: z.string().min(1),
});

/**
 * `aura`: a permanent buff on every tower the selector picks, recomputed each tick (tick step 4)
 * while this tower has the behavior. Scope `range` uses this tower's loadout range (upgrades
 * count, buffs don't), center to center; `self` targets only this tower. Different stackKeys
 * stack; one per key applies (see `BuffSchema`). `pathMods` are not allowed on aura buffs.
 * Overcharge Grid (+rate nearby), Command Relay (`grantCamo`), Overwatch (global + `towerIds`),
 * Commander Rook.
 */
export const AuraBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('aura'),
  selector: TowerSelectorSchema,
  buff: BuffSchema,
});
// ── end P2-01 behavior kinds ─────────────────────────────────────────────────────────────────

// ── P2-02: drone + economy behaviors ────────────────────────────────────────────────────────

/** Most drones one `drone` behavior may own (render keys reserve 16 per behavior). */
export const MAX_DRONES = 16;

/**
 * `drone` (Drone Bay): `count` drones that fly around the tower and shoot on their own. Runtime:
 * src/sim/behaviors/drone.ts; reference content: src/data/examples/drone-bay.ts.
 * Patrol (`patrol`):
 *   orbit    a circle of `patrolRadius` around the tower, one lap per `patrolPeriod`; drones are
 *            spaced evenly around it
 *   figure8  a figure-eight (lemniscate) of `patrolRadius` half-width, same timing and spacing
 *   hunt     orbits while idle; when a unit is inside the TOWER's range (from the tower), the
 *            drones lock onto the tower's best target (targeting mode, `airPriority`) and chase
 *            it with max `speed` and `turnRate`; they return to their orbit slots when it is
 *            gone or leaves the tower's range. A chasing drone circles its target within
 *            about two turning radii (speed / turnRate in rad/s), so keep `range` above that.
 * A drone flies at most `speed` px/s and turns at most `turnRate` deg/s. Leaving its slot (hunt)
 * or arriving at it (spawned at the tower), it steers; once it reaches its slot it follows the
 * patrol path exactly.
 * Attack: each drone has its own reload (`interval`, rate buffs apply) and fires `projectile`
 * from its own position at a target within `range` of the DRONE (range buffs apply), chosen with
 * the tower's targeting mode. `airPriority`: flying targets in range are preferred over ground
 * ones (Drone Bay is the anti-air tower). Domain, camo and immunities are the tower's, as for
 * every behavior.
 * `strafe` (Strafing Run): the signal `strafe` makes every drone hit everything in a line of
 * `length` px ahead of it (half-width `halfWidth`, at most `pierce` units per drone, store order).
 */
export const DroneBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('drone'),
  count: Int.min(1).max(MAX_DRONES).default(1),
  patrol: z.enum(['orbit', 'figure8', 'hunt']).default('orbit'),
  patrolRadius: z.number().positive(),
  /** Seconds per lap of the patrol path. */
  patrolPeriod: PositiveSeconds,
  /** Max flight speed in px/s (steering only; on the patrol path the drone follows the path). */
  speed: z.number().positive(),
  /** Max turn rate in degrees per second while steering. */
  turnRate: z.number().positive(),
  interval: PositiveSeconds,
  /** Attack range measured from the drone. */
  range: Px,
  airPriority: z.boolean().default(false),
  projectile: ProjectileSpecSchema,
  strafe: z
    .object({ length: Px, halfWidth: Px, damage: DamageSpecSchema, pierce: Int.min(1) })
    .optional(),
  /** Drone sprite (atlas frame); the world lists them in `world.droneVisualKeys`. */
  visualKey: z.string().min(1),
});

/**
 * `economy` (Ore Extractor): makes cash during rounds. Runtime: src/sim/behaviors/economy.ts;
 * reference content: src/data/examples/ore-extractor.ts. All cash amounts are whole dollars.
 * Payouts: `payouts` per round, one every `interval` seconds of round time (rate buffs apply);
 * any not yet made when the round ends are made at the round end, so short rounds pay in full.
 * Placed MID-ROUND (G2a F7): no timed payouts that round; at its end the tower gets the share of
 * `payouts` and `roundEndBonus` for the fraction of the round it stood (rounded half up).
 * Nothing accrues in the build phase (behavior rule 7).
 * Each payout of `amount` goes:
 *   - into the vault, if `vault` is set (capped at `vault.capacity`; any excess is lost);
 *   - else straight to the player (`delivery: 'auto'`, Auto-Collect);
 *   - else to an ore PICKUP at the tower (`delivery: 'pickup'`) that waits until the player
 *     collects (the `collectTower` command, `SIGNAL_COLLECT`). Pickups never expire.
 * Round end, after the payouts: `roundEndBonus` is paid directly, then the vault earns
 * `floor(stored × vault.interest)` (capped at capacity).
 * Collect pays every pickup and the whole vault. Signal `withdraw` (Central Reserve, via a
 * `signalBehavior` ability) pays the vault × (1 + `vault.withdrawBonus`), rounded down.
 * Selling the tower collects first, so nothing stored is lost.
 */
export const EconomyBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('economy'),
  amount: Int.min(1),
  payouts: Int.min(1),
  interval: PositiveSeconds,
  delivery: z.enum(['auto', 'pickup']).default('pickup'),
  roundEndBonus: NonNegInt.default(0),
  vault: z
    .object({
      capacity: Int.min(1),
      interest: z.number().min(0).max(1),
      withdrawBonus: z.number().nonnegative().default(0),
    })
    .optional(),
});
// ── end P2-02 ───────────────────────────────────────────────────────────────────────────────

// ── P5-00: pull, cone, reveal ───────────────────────────────────────────────────────────────

/**
 * `pull` (Gravity Well): every `interval` seconds, while at least one targetable unit is within
 * `range` (behavior override, else the tower's, after range buffs) of the tower, one pulse grabs
 * every such unit in STORE ORDER, at most `pierce` of them (omit = all; pierce buffs apply), and
 * moves it BACK along its lane by `distance` px (× `bossMul` on a boss layer), clamped at the lane
 * start. A grabbed unit is then immune to EVERY pull (any tower) for `regrabCooldown` seconds of
 * round time, so it can't be held forever; a unit still immune is skipped (not damaged, not
 * statused). Each grabbed unit then takes `damage` (optional crush) and the statuses (`status`,
 * then `statuses`), like `burst`. Domain: the tower's `targets` (a ground-only well never pulls
 * flyers). Phased units are never grabbed. Runtime: src/sim/behaviors/pull.ts; reference content:
 * src/data/examples/gravity-well.ts. Emits `towerFx` 'pull' (x0, y0 = tower, value = radius).
 */
export const PullBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('pull'),
  interval: PositiveSeconds,
  range: Px.optional(),
  /** Px moved back along the lane per grab. */
  distance: z.number().positive(),
  /** Multiplier on `distance` for boss layers (0 = bosses are never moved, but still crushed). */
  bossMul: Multiplier.default(0.25),
  /** Seconds (round time) a grabbed unit is immune to every pull. */
  regrabCooldown: Seconds,
  pierce: Int.min(1).optional(),
  damage: DamageSpecSchema.optional(),
  status: StatusApplicationSchema.optional(),
  statuses: z.array(StatusApplicationSchema).default([]),
  visualKey: z.string().min(1),
});

/**
 * `cone` (Inferno Projector): every `interval` seconds aim at the tower's target (targeting
 * mode, within `range`) and hit every targetable unit inside the arc of `angle` degrees (total
 * width, centred on the aim) and `length` px from the tower, NEAREST FIRST (ties: store order),
 * at most `pierce` units (omit = all; pierce buffs apply): `damage` (optional), then `status`,
 * then each of `statuses` (e.g. a burn), statuses also reaching the children the hit spawned.
 * A unit is inside when its hitbox touches the arc (centre inside the wedge, or within its size of
 * either edge). `length` is the flame's reach; keep `range` <= `length` so the target is always
 * inside. Runtime: src/sim/behaviors/cone.ts; reference: src/data/examples/inferno-cone.ts. Emits
 * `towerFx` 'cone' (x0, y0 = tower, x1, y1 = unit aim vector × length, value = angle).
 */
export const ConeBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('cone'),
  interval: PositiveSeconds,
  range: Px.optional(),
  /** Full arc width in degrees (0, 360]. */
  angle: z.number().positive().max(360),
  length: z.number().positive(),
  pierce: Int.min(1).optional(),
  damage: DamageSpecSchema.optional(),
  status: StatusApplicationSchema.optional(),
  statuses: z.array(StatusApplicationSchema).default([]),
  visualKey: z.string().min(1),
});

/**
 * `reveal` (Radar Array): a PURE DATA behavior run by the world (tick step 4, after the buffs,
 * before every tower's `update`). Each tick every live unit within `radius` (default: the tower's
 * range after range buffs) of the tower, centre to unit edge, is REVEALED for that tick: camo no
 * longer hides it from ANY tower or ability (it is targetable as if not camo). Leaving the radius
 * hides it again next tick. Domain-free (it reveals ground and air). With `strip: true` (Deep
 * Scan) a revealed unit LOSES the camo modifier for good; its children are then not camo either
 * (they inherit the stripped modifiers). Phased units are revealed too but stay untargetable.
 * Runtime: src/sim/world.ts `stepReveal`; reference: src/data/examples/radar-array.ts.
 */
export const RevealBehaviorSchema = z.object({
  ...BehaviorBase,
  kind: z.literal('reveal'),
  radius: Px.optional(),
  strip: z.boolean().default(false),
});
// ── end P5-00 ───────────────────────────────────────────────────────────────────────────────

/**
 * All behavior kinds. To add a kind (Wave 2.0):
 *  1. add `XxxBehaviorSchema` with `kind: z.literal('xxx')` and append it below;
 *  2. implement `BehaviorModule<'xxx'>` in `src/sim/behaviors/xxx.ts`, register it in
 *     `src/sim/behaviors/index.ts`;
 *  3. add a reference example in `src/data/examples/` and tests in `tests/sim/`.
 * Kinds: projectile; P2-01: burst, chain, beam, rampBeam, aura; P2-02: drone, economy;
 * P5-00: pull, cone, reveal.
 */
export const BehaviorDefSchema = z.discriminatedUnion('kind', [
  ProjectileBehaviorSchema,
  BurstBehaviorSchema, // P2-01
  ChainBehaviorSchema, // P2-01
  BeamBehaviorSchema, // P2-01
  RampBeamBehaviorSchema, // P2-01
  AuraBehaviorSchema, // P2-01
  DroneBehaviorSchema, // P2-02
  EconomyBehaviorSchema, // P2-02
  PullBehaviorSchema, // P5-00
  ConeBehaviorSchema, // P5-00
  RevealBehaviorSchema, // P5-00
]);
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
  /** Storm Gatling (self, 3× rate), Rally (range/radius), Overwatch-style buffs. */
  z
    .object({
      effect: z.literal('buffTowers'),
      selector: TowerSelectorSchema,
      buff: BuffSchema,
      duration: PositiveSeconds,
    })
    .refine((e) => e.buff.pathMods === undefined || e.selector.scope === 'self', {
      message: '`buff.pathMods` is only allowed with selector scope "self"',
      path: ['buff', 'pathMods'],
    }),
  /** Maelstrom: the source tower gains a behavior for `duration`. Its id must not collide. */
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
  /**
   * Spike Strip: a hazard on the track at the chosen point that pops `pops` layers. Needs
   * `targeting: 'point'`. Runtime (P3-02, src/sim/hazards.ts): the point snaps to the nearest
   * GROUND lane centre line and must lie within that lane's `halfWidth` (else the command is
   * rejected `invalidPlacement` / `offTrack`). Every ground unit that CROSSES the hazard's spot
   * while moving takes one hit of `damage` (full damage pipeline, overkill into children; pops
   * credited to the source tower, -1 for a support drop; tower buffs do NOT apply). Each hit
   * subtracts the layers it popped from `pops`; at 0 the hazard is gone (the last hit may pop a
   * few more than what was left). `duration` = seconds of ROUND time before it expires (paused in
   * the build phase); omit it to keep the hazard until its pops are used. Flying units never
   * touch it. A child that spawns BEHIND the hazard crosses it again (each crossing is a hit).
   */
  z.object({
    effect: z.literal('trackHazard'),
    pops: NonNegInt.min(1),
    damage: DamageSpecSchema,
    duration: PositiveSeconds.optional(),
    visualKey: z.string().min(1),
  }),
  /**
   * Deliver `signal` (+ `value`) to one behavior of the SOURCE tower through the module's
   * `onSignal` hook (src/sim/behaviors/types.ts). Each module documents the signals it handles.
   * Solar Lance: `{ behaviorId: 'main', signal: 'fill-ramp' }`; Central Reserve:
   * `{ behaviorId: 'bank', signal: 'withdraw' }`. Tower/hero abilities only (not support drops).
   */
  z.object({
    effect: z.literal('signalBehavior'),
    behaviorId: IdSchema,
    signal: IdSchema,
    value: z.number().default(0),
  }),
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
 * (TowerDef, tierA, tierB[, tierC]), NOT of purchase order, so UI previews, saves and replays
 * agree. Patches are taken in canonical order A1..A4 then B1..B4 (P6-00: A1..A5, B1..B5, C1..C5;
 * "both upgrade paths" below means "two different upgrade paths").
 *  1. Structural ops: removeBehavior → addBehavior → removeAbility → addAbility.
 *     Both upgrade paths touching (removing or adding) the same behavior/ability id is an error.
 *  2. Per stat path, within ONE upgrade path: tiers are bought in order, so a `set` of path K at
 *     tier t discards that same upgrade path's earlier `set`/`add`/`mul`/`append` on K AND ON
 *     EVERY PATH BENEATH K (`K.…`): setting `behaviors.main.projectile.damage` to a new object
 *     drops an earlier tier's `add` on `….damage.amount`. Likewise a tier that adds or removes
 *     behavior/ability X (a kind swap or restatement) discards that path's earlier ops under
 *     `behaviors.X.` / `abilities.X.`. Later tiers of that path stack on top again.
 *     Setting the same stat path from BOTH upgrade paths is an error. The other path's ops are
 *     never discarded: they always apply on top (and need `optional` if their target may be
 *     absent).
 *     One patch may not both `set` and `add`/`mul`/`append` the same stat path.
 *  3. Apply order: `set` (shallower paths first, so setting an object then a field inside it
 *     works) → `append` (canonical order) → value = (setOrBase + Σ add) × Π mul.
 * `set` may CREATE a field the schema allows but the base lacks (e.g. `behaviors.main.range`, or
 * a whole `behaviors.main.projectile.splash` object); its parent must exist. Typos still fail:
 * the result is re-parsed and unknown fields are errors.
 * Paths are strict: a missing target is an error, unless the path is listed in this patch's
 * `optional`, in which case the op is silently skipped in combinations where the target is
 * absent (use it when the other path swaps a behavior's kind). An `optional` entry must name a
 * path the same patch uses and must apply in at least one combination.
 *
 * Example (Hyperrail): `set: { 'behaviors.main.projectile.pierce': 100 }` gives pierce 100
 * whatever B2/B3 added, plus anything path A adds.
 */
export const UpgradePatchSchema = z.object({
  /** Numbers, booleans, strings, string arrays (e.g. `damage.bypassImmunity`) or objects. */
  set: z
    .record(
      StatPathSchema,
      z.union([
        z.number(),
        z.boolean(),
        z.string(),
        z.array(z.string()),
        z.record(z.string(), z.unknown()),
      ]),
    )
    .default({}),
  add: z.record(StatPathSchema, z.number()).default({}),
  mul: z.record(StatPathSchema, Multiplier).default({}),
  /** Elements appended to an array (e.g. a status for `behaviors.main.projectile.onHit`). */
  append: z.record(StatPathSchema, z.array(z.unknown()).min(1)).default({}),
  /** Stat paths whose ops in THIS patch are skipped when the target is absent. */
  optional: z.array(StatPathSchema).default([]),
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
  /** Tower XP needed before this tier can be bought (T3/T4/T5 gating). 0 = always available. */
  xpRequired: NonNegInt.default(0),
  patch: UpgradePatchSchema,
  /**
   * Tower art swaps (turret head) at T3+: `<tower visualKey>-<a|b|c><tier>`, e.g. `tower-laser-a3`,
   * `tower-laser-a5`, `tower-laser-c4` (P6-00 convention; src/game/input/placement.ts).
   */
  visualKey: z.string().min(1).optional(),
});
export type UpgradeDef = z.infer<typeof UpgradeDefSchema>;

// P6-00 begin: upgrade paths v2 (N paths × M tiers, crosspath rule; Colin 2026-11-29).
/**
 * Structural rule constants (not balance). A tower has 2 or 3 upgrade paths of 4 or 5 tiers
 * each (`src/data/patch.ts` `isLegalTiers`, `src/sim/upgrades.ts` `canUpgrade`):
 *  - every path's tier ≤ that path's tier count;
 *  - at most `MAX_OPEN_PATHS` (2) paths are above 0, so with 3 paths one always stays at 0;
 *  - at most ONE path is above `SECONDARY_PATH_CAP` (2): the main path goes to its top tier,
 *    the second open path stops at T2 (5-2-0, 2-0-5, 0-2-4; never 3-3-0 or 1-1-1).
 * For the original 2 paths × 4 tiers this is exactly the old 2×4 rule (4/2, 2/4, 3/2; not 3/3).
 */
export const MIN_PATHS = 2;
export const MAX_PATHS = 3;
/** Fewest tiers a path may have (the original content). */
export const MIN_PATH_TIERS = 4;
/** Most tiers a path may have (T5 "ultimates"). */
export const MAX_TIER = 5;
/** Tier count of the original 2×4 content; the default shape of `isLegalTiers`/`canUpgrade`. */
export const LEGACY_PATH_TIERS = 4;
export const SECONDARY_PATH_CAP = 2;
/** At most this many paths may be above tier 0 at once. */
export const MAX_OPEN_PATHS = 2;
/** @deprecated P6-00: towers have 2 or 3 paths (`def.paths.length`); kept for old imports. */
export const PATH_COUNT = 2;

/**
 * One upgrade path: 4 tiers (original content) or 5 (T5 ultimates, Wave 6). A tuple with a rest
 * element (not a union of tuples) so zod reports a wrong tier count at `paths.N.tiers`.
 */
export const UpgradePathSchema = z.object({
  name: z.string().min(1),
  tiers: z
    .tuple(
      [UpgradeDefSchema, UpgradeDefSchema, UpgradeDefSchema, UpgradeDefSchema],
      UpgradeDefSchema,
    )
    .refine((t) => t.length <= MAX_TIER, { message: `at most ${MAX_TIER} tiers per path` }),
});
export type UpgradePath = z.infer<typeof UpgradePathSchema>;
/** 2 paths (A, B) or 3 (A, B, C). Path ids are their index; upgrade "ids" are (path, tier). */
export const UpgradePathsSchema = z
  .tuple([UpgradePathSchema, UpgradePathSchema], UpgradePathSchema)
  .refine((p) => p.length <= MAX_PATHS, { message: `at most ${MAX_PATHS} upgrade paths` });
export type UpgradePaths = z.infer<typeof UpgradePathsSchema>;
// P6-00 end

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
  paths: UpgradePathsSchema, // P6-00: 2 or 3 paths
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
  // ── P5-00 (all optional, no defaults: absent = the feature is off) ──
  /**
   * Energy shield (Aegis): a separate HP pool in front of the layer. Every hit's damage (after
   * the immunity check and the vsBoss/vsFlying/fortified multipliers, vulnerable bonus included)
   * goes into the shield first; only the overflow reaches the layer, and a hit that breaks the
   * shield carries on into the layer and its children as usual. Any damage (burn ticks too)
   * restarts the `rechargeDelay` s countdown; after it the shield refills at `rechargeRate` HP/s
   * (round time only). The shield belongs to the LAYER: a new layer (pop, regen growth, heal)
   * starts with its own type's full shield (none if its def has none). Its HP scales like layer
   * HP (rules `unitHpMul`, freeplay). Freeze/stun/slow work normally on a shielded unit.
   * RBE: the shield counts as round(hp × 0.5) layers (src/data/rbe.ts). Emits `unitShieldBreak`.
   */
  shield: z
    .object({
      hp: Int.min(1),
      rechargeDelay: Seconds,
      rechargeRate: z.number().nonnegative(),
    })
    .optional(),
  /**
   * Phasing (Phantom, Burrower): while PHASED a unit still moves but is untargetable and can't be
   * damaged, statused, pulled or hit by AoE, splash, projectiles (they pass through), abilities
   * or track hazards. `timed`: a cycle of `off` s solid then `on` s phased, from the layer's spawn
   * (round time only), so a fresh unit is solid. `segments`: phased while its distance along the
   * lane, as a fraction of the lane length, lies in any [a, b] range (burrowing). A new layer
   * restarts the cycle.
   */
  phase: z
    .discriminatedUnion('mode', [
      z.object({ mode: z.literal('timed'), on: PositiveSeconds, off: PositiveSeconds }),
      z.object({
        mode: z.literal('segments'),
        ranges: z
          .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
          .min(1)
          .refine((rs) => rs.every(([a, b]) => a < b), { message: 'each range needs a < b' }),
      }),
    ])
    .optional(),
  /**
   * Healer (Mender): every `interval` s of round time restores up to `layers` layers on every
   * OTHER live, non-boss unit within `radius` px (centre to edge), in store order. One layer of
   * healing = refill a damaged multi-HP layer to full, else grow back one layer toward the unit's
   * regen ceiling (`origin`, the type its round spawned it as), never past it. Grown layers pay no
   * pop cash (like regen). Emits `unitHeal` per pulse.
   */
  healAura: z.object({ radius: Px, interval: PositiveSeconds, layers: Int.min(1) }).optional(),
  /**
   * Spawner (Hive Queen): every `interval` s of round time while alive, spawns `count` units of
   * type `unit` at its current lane position (spread behind it by `rules.childSpread`), unless
   * `maxAlive` of its trail spawns are already alive. Spawns inherit camo/regen/flying, start on
   * the spawner's lane, pay NO pop cash and are not part of the spawner's RBE: they cost lives
   * only if they themselves leak. The trail unit may not itself (or via children) have a
   * `spawnTrail`. Emits `unitSpawnTrail`.
   */
  spawnTrail: z
    .object({
      unit: IdSchema,
      count: Int.min(1),
      interval: PositiveSeconds,
      maxAlive: Int.min(1).optional(),
    })
    .optional(),
  // ── end P5-00 ──
});
export type UnitDef = z.infer<typeof UnitDefSchema>;
export type UnitDefInput = z.input<typeof UnitDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Rounds
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lane selector for a spawn group.
 * - `auto`: flying units take the air lane; ground units alternate across the map's ground lanes
 *   per the map's `laneAlternation` (P2-02: per unit, or per spawn group).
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
  tier: z.enum(['beginner', 'intermediate', 'advanced', 'expert']), // P5-58: + expert (Orbit Nine)
  /** Play-area size in logical px (1280×900 in v1.0). */
  size: z.object({ w: z.number().positive(), h: z.number().positive() }),
  lanes: z.array(LaneDefSchema).min(2),
  blocked: z.array(PolygonSchema).default([]),
  /** Only towers with `allowPadZones` may be placed inside these. */
  padZones: z.array(PolygonSchema).default([]),
  backgroundKey: z.string().min(1),
  /**
   * P2-02. How `lane: 'auto'` ground spawns alternate on a map with several ground lanes
   * (src/sim/rounds.ts `groundLaneFor`):
   *   unit   units alternate within a group (A, B, A, B, …); the lane that leads rotates per
   *          group and round, phase-shifted per match by seed mod n (P4-04: unit j of group g in
   *          round r takes ground lane (seed + r - 1 + g + j) mod n, so neither lane always leads)
   *   group  every unit of a group takes the same lane; group g of round r takes ground lane
   *          (r - 1 + g) mod n, so groups alternate within a round and the pattern shifts each round
   * Irrelevant with one ground lane. Flying units always take the air lane.
   */
  laneAlternation: z.enum(['unit', 'group']).default('unit'),
  /**
   * P4-04. Optional per-difficulty round pressure for this map: every round group's spawn count
   * becomes max(1, round(count × pressure)) (src/sim/rounds.ts `pressuredCount`), authored and
   * generated rounds alike. Keys are difficulty ids (validateAll checks them); a missing key or
   * a missing field means 1 (unchanged). Lets a map be eased or hardened per difficulty without
   * touching the shared round set. E.g. `{ "easy": 0.85, "medium": 0.92 }`.
   */
  roundPressure: z.record(z.string(), z.number().positive().max(4)).optional(),
});
export type MapDef = z.infer<typeof MapDefSchema>;
export type MapDefInput = z.input<typeof MapDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Heroes (P3-02 runtime: src/sim/heroes.ts; reference content: src/data/examples/hero-patterns.ts)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A hero is a tower-like unit with levels instead of upgrade paths. Level patches are cumulative
 * and follow the upgrade patch rules as ONE path (levels in order: a later `set` discards earlier
 * levels' `add`/`mul` on that stat). Heroes are buff targets (see `BuffSchema`).
 * Runtime (P3-02): placed with `placeHero` like a tower (same placement rules, never on pad
 * zones), at most ONE hero per match (a sold hero can't be placed again), the match's pick comes
 * from `WorldConfig.hero`. Levels 1..(1 + levels.length) from XP (`GameRules.hero`): rounds
 * survived + cash spent on towers/upgrades + XP bought with `buyHeroXp`. Abilities unlock with
 * `addAbility` in a level patch. A hero has no category (never matches a `categories` filter),
 * can't be upgraded, and sells for `sellValue` of its placement price (XP purchases are not
 * refunded) unless `sellable` is false. The world id is a tower id (`towerList()` includes it).
 */
export const HeroLevelSchema = z.object({
  /** Total XP at which this level is reached. Strictly ascending across `levels`. */
  xp: NonNegInt,
  description: z.string().min(1),
  patch: UpgradePatchSchema,
});
export const HeroDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  flavor: z.string().min(1),
  cost: NonNegInt,
  footprint: z.number().min(18).max(32),
  unlockLevel: Int.min(1).default(1),
  targetingModes: z.array(TargetingModeSchema).default([...TARGETING_MODES]),
  /** P3-02 (additive): must be in `targetingModes` when that is non-empty. */
  defaultTargeting: TargetingModeSchema.default('first'),
  base: TowerLoadoutSchema,
  /** levels[i] is reached at `xp` total; levels[0] is level 2. Uses the upgrade patch format. */
  levels: z.array(HeroLevelSchema).max(9),
  visualKey: z.string().min(1),
  /** P3-02 (additive): shop card / loadout portrait. Omit = `visualKey`. */
  portraitKey: z.string().min(1).optional(),
  /** P3-02 (additive): false = `sellTower` on this hero is rejected `sellingDisabled`. */
  sellable: z.boolean().default(true),
});
export type HeroDef = z.infer<typeof HeroDefSchema>;
export type HeroDefInput = z.input<typeof HeroDefSchema>;

// ─────────────────────────────────────────────────────────────────────────────
// Support drops, research, challenges, difficulty, rules
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A consumable bought with Shards (P3-02 runtime: the `useSupportDrop` command). The match gets
 * the player's inventory from `WorldConfig.supportDropInventory`; uses per match are
 * min(`maxPerMatch`, owned). Effects run like a tower ability WITHOUT a source tower: pops are
 * credited to no tower (-1), strikes hit both domains and camo, `buffTowers` must be `global`.
 * `allowedInChallenges: false` (Cash Crate) is rejected in mode 'challenge'. Reference content:
 * src/data/examples/support-drops.ts.
 */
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
export type SupportDropDefInput = z.input<typeof SupportDropDefSchema>;

// P5-58: Tower Labs (P5-63)
/**
 * P5-63 Tower Labs (src/data/labs.ts; P5-58 moved the schema here). Authoring check: five levels, buffs only on the four stats, ~3% steps (<= 5%) before the perk.
 */
export const LabBuffSchema = z
  .object({
    add: z
      .object({ range: z.number(), rate: z.number(), damage: z.number(), pierce: z.number() })
      .partial()
      .strict()
      .optional(),
    mul: z
      .object({
        range: z.number().min(1).max(1.2),
        rate: z.number().min(1).max(1.2),
        damage: z.number().min(1).max(1.2),
        pierce: z.number().min(1).max(1.2),
      })
      .partial()
      .strict()
      .optional(),
  })
  .strict();
export const LabDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  blurb: z.string().min(1),
  steps: z.array(LabBuffSchema).length(4),
  perk: z.object({
    name: z.string().min(1),
    description: z.string().min(1),
    buff: LabBuffSchema,
  }),
});
export type LabDef = z.infer<typeof LabDefSchema>;
// end P5-58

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
  /**
   * P3-02 (Nonstop): the next round starts the moment the current one has SPAWNED all its units
   * (its bonus is paid then); units still alive keep going. No build phase until the final round.
   */
  nonstop: z.boolean().default(false),
  /**
   * P3-02 (Zero Tolerance): lives never go up (research `livesPerRound` / `startLives` and
   * `grantLives` do nothing; a support drop with a `grantLives` effect is unavailable).
   */
  noLifeGain: z.boolean().default(false),
  /** P3-02: no hero this match (`placeHero` is rejected `towerLocked`). */
  heroesDisabled: z.boolean().default(false),
  /**
   * P5-58 (Daily "Fast units"): unit speed × this, on top of freeplay / late scaling. Applies to
   * every unit (bosses included) for the whole match.
   */
  unitSpeedMul: z.number().positive().default(1),
  /**
   * P5-58 (P5-64 Deflation / Half Cash): pop cash × this (0 = pops pay nothing; fractions pay
   * through the carry, like freeplay's income drop). Multiplies the round's pop rate after
   * freeplay / late scaling. Round bonuses are separate (`RoundDef.bonusOverride`).
   */
  popCashMul: z.number().min(0).max(1).default(1),
});
export type RuleModifiers = z.infer<typeof RuleModifiersSchema>;
export type RuleModifiersInput = z.input<typeof RuleModifiersSchema>;

/**
 * A Challenge = a difficulty + rule modifiers (PLAN §1.8). P3-02: applied by passing its id as
 * `WorldConfig.challenge` (mode 'challenge', `difficultyId` must equal `difficulty`); its
 * `rules` are layered under `WorldConfig.rules`. Reference content: src/data/examples/challenges.ts.
 */
export const ChallengeDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  /** Difficulty the challenge is played on. */
  difficulty: IdSchema,
  rules: RuleModifiersSchema,
  /** P3-02 (additive): banner / map-select icon. */
  iconKey: z.string().min(1).optional(),
  /**
   * P5-58: match-level overrides of the difficulty for this challenge (Boss Rush). Each field
   * replaces the difficulty's own value; the difficulty still supplies everything else (price
   * multiplier, lives unless `rules.livesOverride`). With `roundSet`, the map's `roundPressure`
   * does not apply (it tunes the Standard rounds) and `lateScaling` is dropped when it would
   * start at or past the challenge's final round. Meta: `shardMultiplier` replaces the
   * difficulty's in the shard award.
   */
  roundSet: IdSchema.optional(),
  startCash: NonNegInt.optional(),
  finalRound: Int.min(1).optional(),
  shardMultiplier: Multiplier.optional(),
});
export type ChallengeDef = z.infer<typeof ChallengeDefSchema>;
export type ChallengeDefInput = z.input<typeof ChallengeDefSchema>;

/**
 * Permanent effects of a research node, for the whole match (P3-02 runtime; reference content:
 * src/data/examples/research-patterns.ts). Effects of all owned nodes add up.
 *   towerBuff      a permanent buff (source -1) on every tower the selector picks. Scope must be
 *                  `global`, no `pathMods`; filter with `towerIds` / `categories` (tower families)
 *   startCash      + cash at match start
 *   startLives     + lives at match start (P3-02; ignored with `livesOverride` / `noLifeGain`)
 *   livesPerRound  + lives at every round end (Core regen; reason 'research')
 *   roundBonus     + cash on every end-of-round bonus (P3-02)
 * P5-58 (Command branch). Multipliers of several owned nodes MULTIPLY (two ×0.95 = ×0.9025):
 *   heroXpMul           × hero XP EARNED (round ends and cash spent; `buyHeroXp` still buys
 *                       exactly to the next level)
 *   abilityCooldownMul  × the cooldown an ability goes on after use (towers and heroes; not
 *                       `initialCooldown`). Below 1 = faster.
 *   supportDropPowerMul × Support Drop strength: `strike` damage and `trackHazard` pops (rounded
 *                       half up, at least 1). Cash and lives drops are unchanged (economy).
 */
export const ResearchEffectSchema = z.discriminatedUnion('effect', [
  z.object({ effect: z.literal('towerBuff'), selector: TowerSelectorSchema, buff: BuffSchema }),
  z.object({ effect: z.literal('startCash'), add: Int }),
  z.object({ effect: z.literal('livesPerRound'), add: NonNegInt }),
  z.object({ effect: z.literal('startLives'), add: NonNegInt }), // P3-02
  z.object({ effect: z.literal('roundBonus'), add: NonNegInt }), // P3-02
  // P5-58
  z.object({ effect: z.literal('heroXpMul'), mul: z.number().positive().max(4) }),
  z.object({ effect: z.literal('abilityCooldownMul'), mul: z.number().positive().max(1) }),
  z.object({ effect: z.literal('supportDropPowerMul'), mul: z.number().positive().max(4) }),
  // end P5-58
]);
export type ResearchEffect = z.infer<typeof ResearchEffectSchema>;
export const ResearchNodeDefSchema = z.object({
  id: IdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  branch: z.enum(['kinetic', 'ordnance', 'tech', 'logistics', 'command']), // P5-58: + command
  cost: Int.min(1).default(1),
  requires: z.array(IdSchema).default([]),
  effects: z.array(ResearchEffectSchema).min(1),
});
export type ResearchNodeDef = z.infer<typeof ResearchNodeDefSchema>;
export type ResearchNodeDefInput = z.input<typeof ResearchNodeDefSchema>;

export const DifficultyDefSchema = z
  .object({
    id: IdSchema,
    name: z.string().min(1),
    lives: Int.min(1),
    startCash: NonNegInt,
    priceMultiplier: z.number().positive(),
    finalRound: Int.min(1),
    shardMultiplier: Multiplier,
    roundSet: IdSchema,
    /**
     * P5-58 (P5-64 Breach): rule modifiers every match on this difficulty plays with (e.g.
     * `noLifeGain`). Layering: difficulty rules, then a challenge's `rules` (a challenge's rules
     * are fully parsed, so they REPLACE these field by field), then `WorldConfig.rules`.
     */
    rules: RuleModifiersSchema.partial().optional(),
    /**
     * G4-fix-balance-2. Optional late-round scaling for this difficulty, in every mode: for
     * rounds past `fromRound`, with k = min(round, finalRound) − fromRound,
     *   layer HP × (1 + hpPerRound × k)   (multi-HP layers only, like freeplay HP scaling)
     *     Layer HP is rounded per layer (round(base × hpMul)), so small layers move in steps: a 4-HP
     *     layer is unchanged until hpMul reaches 1.125 and only large layers and bosses follow the
     *     stated curve smoothly.
     *   unit speed × (1 + speedPerRound × k)
     *   pop cash × popCashMul (default 1) for every round past `fromRound` (like the late income
     *   drop of the genre; freeplay's `popIncomeMul` multiplies on top past its drop round)
     * HP and speed add pressure without adding income (raising a round's RBE pays for itself).
     * k stops growing at `finalRound`; freeplay scaling adds on top of it
     * (src/sim/rounds.ts `roundScaling`). Absent = no late scaling (pre-G4 content).
     */
    lateScaling: z
      .object({
        fromRound: Int.min(1),
        hpPerRound: z.number().min(0),
        speedPerRound: z.number().min(0),
        popCashMul: z.number().positive().max(1).optional(),
      })
      .optional(),
  })
  .refine((d) => d.lateScaling === undefined || d.lateScaling.fromRound < d.finalRound, {
    message:
      'lateScaling.fromRound must be below finalRound (it would never apply outside freeplay)',
    path: ['lateScaling', 'fromRound'],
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
  /**
   * Undo refund: applies only while the tower is UNUSED (has not fired, damaged, applied a status,
   * generated cash or used an ability) and it is still the build phase it was placed in.
   * Otherwise `sellRefund` applies. (G0 F4; docs/requests.md.)
   */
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
  /**
   * P4-03. Ceiling for lives REGEN (research `livesPerRound`, Core regen, at round end):
   *   'startLives'  regen never lifts lives above the match's starting lives (difficulty lives
   *                 + research `startLives`, or a challenge's `livesOverride`); regen at or
   *                 above it adds nothing
   *   'none'        no ceiling
   * Explicit +lives effects (abilities/drops with `grantLives`, e.g. Shield Patch) ignore it and
   * may go above. Absent = 'none' (pre-P4-03 content).
   */
  livesRegenCap: z.enum(['startLives', 'none']).optional(),
  /**
   * G5-D1. Live-unit SOFT cap (performance safety net). While this many units or more are alive,
   * NEW spawns wait: the round's group schedule is held (`WorldState.spawnHold`) and due trail
   * spawns wait, both resuming in order below the cap, so nothing is skipped. Pops always yield
   * their children (RBE and cash stay exact), so the count can pass it by what is already alive.
   * Normal play peaks at a few hundred. Absent = no cap.
   */
  liveUnitSoftCap: Int.min(1).optional(),
  // G6 begin
  /**
   * G6-fix-t5 (Colin 2026-11-29: one ultimate per tower type). At most this many towers of ONE type may own a
   * Tier 5 (tier ≥ 5 on any path) at a time. Buying a T5 while that many towers of the type
   * already have one is rejected as `tierLimit` (src/sim/world.ts). Selling a T5 tower frees the
   * slot. Sandbox mode ignores it. Absent = no limit (pre-G6 content).
   */
  maxT5PerType: Int.min(1).optional(),
  // G6 end
  freeplay: z.object({
    /** Pop income multiplier once past `popIncomeDropRound`. */
    popIncomeDropRound: Int.min(1),
    popIncomeMul: Multiplier,
    /**
     * P2-02. In freeplay, round r past the difficulty's `finalRound` (k = r - finalRound) spawns
     * units with speed × (1 + speedScalePerRound × k), and layers with MORE THAN 1 HP (shells,
     * bosses) with HP × (1 + hpScalePerRound × k), rounded half up, never below the authored HP
     * (G2a F3). 1-HP layers never scale (no doubling cliff). Pop income past
     * `popIncomeDropRound` is `cashPerLayer × popIncomeMul` per pop, paid in WHOLE dollars
     * through a carry (`WorldState.popCarry`): with 0.5, every second pop pays $1. Sandbox mode
     * scales like freeplay past the final round (`sandboxSkipToRound`).
     */
    hpScalePerRound: z.number().nonnegative(),
    speedScalePerRound: z.number().nonnegative(),
  }),
  /**
   * P3-02. Hero XP (src/sim/heroes.ts). Omitted = heroes never gain XP and `buyHeroXp` is
   * rejected. XP for surviving round r = xpPerRoundBase + xpPerRound × r (at its round end);
   * every $1 spent on towers and upgrades while the hero is on the map gives `xpPerCashSpent`
   * XP; bought XP costs `cashPerXp` per XP point (× the difficulty price multiplier, rounded like
   * prices, at least `priceRounding`). `buyHeroXp` always buys exactly up to the next level.
   */
  hero: z
    .object({
      xpPerRoundBase: z.number().nonnegative(),
      xpPerRound: z.number().nonnegative(),
      xpPerCashSpent: z.number().nonnegative(),
      cashPerXp: z.number().positive(),
    })
    .optional(),
  /** P2-02. Freeplay round generator (src/data/roundgen.ts). Required by `createRoundGenerator`. */
  roundgen: z
    .object({
      /** RBE budget of round r = rbeBase + rbePerRound × r + rbePerRound2 × r². */
      rbeBase: z.number().nonnegative(),
      rbePerRound: z.number().nonnegative(),
      rbePerRound2: z.number().nonnegative(),
      /** Spawn groups per round: uniform in [groupsMin, groupsMax]. */
      groupsMin: Int.min(1),
      groupsMax: Int.min(1),
      /** A group picks uniformly among the `choices` heaviest unit types that fit its budget. */
      choices: Int.min(1),
      /** Most units in one group (a group never exceeds its budget share by more than one unit). */
      maxCount: Int.min(1),
      /** Seconds each group spawns over: min(durationMax, durationBase + durationPerRound × r). */
      durationBase: PositiveSeconds,
      durationPerRound: Seconds,
      durationMax: PositiveSeconds,
      /** Per-group modifier chances (non-boss units for camo/regen/flying; fortifiable for fortified). */
      camoChance: z.number().min(0).max(1),
      regenChance: z.number().min(0).max(1),
      flyingChance: z.number().min(0).max(1),
      fortifiedChance: z.number().min(0).max(1),
      /**
       * P5-60 (optional): one extra "special" group per round of a unit picked uniformly from
       * these ids (the Wave 5 mechanic units, which are too light for the heaviest-fit rule to
       * ever pick), worth `specialShare` of the budget; the other groups share the rest. Drawn
       * after the regular groups. Absent = no special group (pre-P5-60 freeplay).
       */
      specialUnits: z.array(IdSchema).min(1).optional(),
      specialShare: z.number().min(0).max(0.5).optional(),
      // G6 begin
      /**
       * G6 (Colin: several big bosses on screen at once): a group of BOSS units spawns at most
       * this many seconds apart (the group's spacing is min(duration / count, this)), so two or
       * more arrive together. Absent = bosses spread over the whole duration (pre-G6 freeplay).
       */
      bossSpacingMax: PositiveSeconds.optional(),
      // G6 end
    })
    .refine((g) => g.groupsMin <= g.groupsMax, 'groupsMin must be <= groupsMax')
    .optional(),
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
// Meta: progression table, player settings, saved profile (P3-01; moved here in G3 F6).
// src/meta/schema.ts and src/meta/settings.ts re-export these for compatibility.
// ─────────────────────────────────────────────────────────────────────────────

/** The progression table (`src/data/progression.ts`; the math is src/meta/progression.ts). */
export const ProgressionSchema = z
  .object({
    maxLevel: z.number().int().min(2),
    levelXp: z.array(z.number().int().positive()),
    researchPointsPerLevel: NonNegInt,
    matchXp: z.object({
      perRound: z.number().nonnegative(),
      winBonus: z.number().nonnegative(),
      difficultyMul: z.record(z.string(), z.number().positive()),
      challengeMul: z.number().positive(),
      freeplayPerRound: z.number().nonnegative(),
    }),
    shards: z.object({
      perRound: z.number().nonnegative(),
      winBonus: z.number().nonnegative(),
      firstWin: z.record(z.string(), NonNegInt),
      challengeFirstWin: NonNegInt,
      freeplayPerRound: z.number().nonnegative(),
    }),
    towerXp: z.object({
      perPop: z.number().nonnegative(),
      perCash: z.number().nonnegative(),
      maxPerMatch: z.number().int().positive(),
    }),
    medals: z.record(z.string(), z.string().min(1)),
    challengeUnlockDifficulty: z.string().min(1),
    supportDropMaxOwned: z.number().int().positive(),
    /**
     * P5-62 / P5-58 (folded in): extra research points, `pointsPerMap` for every map won on a
     * Standard difficulty whose medal kind is `medalKind` (once per map).
     */
    researchBonus: z.object({ medalKind: z.string().min(1), pointsPerMap: NonNegInt }),
  })
  .refine((p) => p.levelXp.length === p.maxLevel - 1, 'levelXp needs maxLevel - 1 entries')
  .refine(
    (p) => p.levelXp.every((v, i) => i === 0 || v > (p.levelXp[i - 1] ?? 0)),
    'levelXp must be strictly increasing',
  );
export type Progression = z.infer<typeof ProgressionSchema>;

const volume = (fallback: number) =>
  z
    .number()
    .catch(fallback)
    .transform((v) => (v < 0 ? 0 : v > 1 ? 1 : v));

/**
 * Player settings (PLAN §1.12). Never fails: anything (garbage, a missing field, a non-object)
 * parses to valid settings, each bad field falling back to its default (the defaults ARE this
 * schema: `SettingsSchema.parse({})`). Volumes are clamped to 0..1; unknown keys are dropped.
 */
/**
 * G5 F8: format version of a stored settings object. 1.0.x objects have no `settingsVersion`
 * (= version 1) and stored `graphics: 'high'` as their DEFAULT, so nobody chose it: the step
 * 1 → 2 (`migrateSettingsRaw`) maps a stored 'high' to 'auto' once and keeps 'low'. From version
 * 2 on, every stored graphics value is the player's choice and is kept.
 */
export const SETTINGS_VERSION = 2;

/**
 * G5 F8: the one-time settings migration, on the raw object (before validation). Pure; a
 * non-object becomes {} (all defaults). Runs inside `SettingsSchema`, so every path that parses
 * settings (the settings store, a stored profile's mirror, an imported save code) gets it.
 */
export function migrateSettingsRaw(v: unknown): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    return { settingsVersion: SETTINGS_VERSION };
  }
  const o = v as Record<string, unknown>;
  if (o.settingsVersion !== undefined) return { ...o, settingsVersion: SETTINGS_VERSION };
  return {
    ...o,
    graphics: o.graphics === 'high' ? 'auto' : o.graphics,
    settingsVersion: SETTINGS_VERSION,
  };
}

export const SettingsSchema = z.preprocess(
  migrateSettingsRaw,
  z.object({
    musicVolume: volume(0.5),
    sfxVolume: volume(0.8),
    // P5-30: 'auto' (the default) switches between High and Low from the measured frame time.
    graphics: z.enum(['auto', 'low', 'high']).catch('auto'),
    autoStart: z.boolean().catch(false),
    unlockAll: z.boolean().catch(false),
    // P5-58: Reduce motion. null = follow the OS `prefers-reduced-motion` (the default, resolved
    // by the game layer: `effectiveReduceMotion` in src/meta/settings.ts); true/false = the
    // player's choice, which wins over the OS.
    reduceMotion: z.boolean().nullable().catch(null),
    // G5 F8: written on every save, so a later load knows the graphics value was chosen.
    // Optional in the type only (hand-built Settings in tests); every parse sets it.
    settingsVersion: z.literal(SETTINGS_VERSION).optional(),
  }),
);
export type SettingsData = z.output<typeof SettingsSchema>;

/** Current profile format. Bump it with a migration in `src/meta/profile.ts`. */
export const PROFILE_VERSION = 1;

const MetaCount = z.record(z.string(), NonNegInt);

/** Best result per medal key (`medalKey()`): a medal is earned once `wins > 0`. */
export const MedalRecordSchema = z.object({
  wins: NonNegInt,
  /** Highest round reached (wins and losses). */
  bestRound: NonNegInt,
});
export type MedalRecord = z.infer<typeof MedalRecordSchema>;

export const ProfileStatsSchema = z.object({
  matches: NonNegInt.default(0),
  wins: NonNegInt.default(0),
  losses: NonNegInt.default(0),
  roundsSurvived: NonNegInt.default(0),
  pops: NonNegInt.default(0),
  xpEarned: NonNegInt.default(0),
  shardsEarned: NonNegInt.default(0),
  bestRound: NonNegInt.default(0),
});
export type ProfileStats = z.infer<typeof ProfileStatsSchema>;

/** G5 F5: the daily crate's claim state (`DailyState` in src/meta/extras.ts is the same shape). */
export const DailyStateSchema = z.object({
  /** UTC date key of the last claimed crate (`YYYY-MM-DD`), '' = never. */
  lastClaim: z.string(),
  /** Consecutive UTC days claimed, ending at `lastClaim`. */
  streak: NonNegInt,
  /** Awarded matches left that earn the XP boost. */
  boostMatches: NonNegInt,
});

/**
 * The persisted player profile (PLAN §1.7, §2.6). JSON-safe. `level` is stored for display but
 * always re-derived from `xp` on load (`normalizeProfile` in src/meta/profile.ts), so it can't
 * drift.
 */
export const ProfileSchema = z.object({
  version: z.literal(PROFILE_VERSION),
  /** ms since epoch of the last change (meta layer only; never read by the sim). */
  updatedAt: z.number().nonnegative(),
  /** Total player XP ever earned. */
  xp: NonNegInt,
  level: z.number().int().min(1),
  shards: NonNegInt,
  /** Tower XP per tower type id (gates T3/T4 via `UpgradeDef.xpRequired`). */
  towerXp: MetaCount,
  /** Tower / hero ids granted by level-ups so far (for "new!" badges; the sim gates by level). */
  unlocks: z.array(z.string()),
  /** Owned research node ids, in purchase order. */
  research: z.array(z.string()),
  medals: z.record(z.string(), MedalRecordSchema),
  /** Support Drop inventory (bought with Shards), per drop id. */
  supportDrops: MetaCount,
  /** Mirror of the settings store (exported with the code; localStorage stays the source). */
  settings: SettingsSchema,
  stats: ProfileStatsSchema,
  /**
   * G3 F4: idempotency tokens of the last match awards paid (`awardToken` in src/meta/session.ts,
   * newest last, capped). Optional: profiles written before G3 have none.
   */
  paidAwards: z.array(z.string()).optional(),
  // ── G5 F2 / F5: Shard-bearing state that used to live per device. Optional, so 1.0.1 and
  // early wave-5 profiles still parse (profile version unchanged). Absent = not folded in yet:
  // `MetaService` folds the old per-device keys in once at load (`foldDeviceState` in
  // src/meta/profileState.ts) and from then on the profile is the only source. They travel in
  // save codes and in the mirror like every other profile field. Read them through
  // `profileLabs` / `profileAchievements` / `profileDaily` (src/meta/profileState.ts).
  /** Tower Lab level per Lab id (= tower id), 1..max (absent = 0). Bought with Shards (P5-63). */
  labs: MetaCount.optional(),
  /** Unlocked achievement id -> UTC day key (`YYYY-MM-DD`). Each paid its Shards once (P5-66). */
  achievements: z.record(z.string(), z.string()).optional(),
  /** Daily crate state (P5-65): it pays Shards, so claiming twice must be impossible. */
  daily: DailyStateSchema.optional(),
});
export type Profile = z.infer<typeof ProfileSchema>;

/** Current in-progress match save format (`src/meta/matchSave.ts`; P4-02 moved the shape here). */
export const MATCH_SAVE_VERSION = 1;

const SaveCountSchema = z.record(z.string(), z.number().int().min(0));

/**
 * An in-progress match save as stored (PLAN §2.6; `MatchSave` in src/meta/matchSave.ts is the
 * typed view). Every field the game reads must be listed: `checkMatchSave` returns the PARSED
 * value, so anything missing here is stripped. The world snapshot is opaque (`world.restore`
 * validates it).
 */
export const MatchSaveSchema = z.object({
  version: z.literal(MATCH_SAVE_VERSION),
  matchId: z.string().min(1).optional(),
  savedAt: z.number(),
  config: z.object({
    mapId: z.string().min(1),
    difficultyId: z.string().min(1),
    mode: z.enum(['standard', 'sandbox', 'challenge']),
    challengeId: z.string().optional(),
    heroId: z.string().nullable().optional(),
    drops: SaveCountSchema.optional(),
  }),
  label: z.object({ mapName: z.string(), round: z.number().int().min(0) }),
  inputs: z.object({
    unlocks: z
      .object({
        unlockAll: z.boolean(),
        playerLevel: z.number().int(),
        towerXp: SaveCountSchema,
        // P5-56: live tower XP rates (`Unlocks.xpRates`); absent in older saves
        xpRates: z
          .object({
            perPop: z.number().nonnegative(),
            perCash: z.number().nonnegative(),
            maxPerMatch: z.number().int().positive(),
          })
          .optional(),
      })
      .optional(),
    research: z.array(z.string()).optional(),
    supportDropInventory: SaveCountSchema.optional(),
    hero: z.string().nullable().optional(),
  }),
  progress: z.object({
    awarded: z.boolean(),
    pops: SaveCountSchema,
    cash: SaveCountSchema,
    dropsConsumed: SaveCountSchema,
    /** P5-56: tower XP already paid per type this match (Freeplay: the win). Absent = legacy. */
    xpPaid: SaveCountSchema.optional(),
  }),
  snapshot: z.looseObject({ v: z.number(), seed: z.number(), contentHash: z.string() }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Authoring helpers (identity functions that give autocomplete on the INPUT type)
// ─────────────────────────────────────────────────────────────────────────────

export const defineTower = (def: TowerDefInput): TowerDefInput => def;
export const defineUnits = (defs: UnitDefInput[]): UnitDefInput[] => defs;
export const defineRoundSet = (def: RoundSetInput): RoundSetInput => def;
export const defineMap = (def: MapDefInput): MapDefInput => def;
// P3-02
export const defineHero = (def: HeroDefInput): HeroDefInput => def;
export const defineResearch = (defs: ResearchNodeDefInput[]): ResearchNodeDefInput[] => defs;
export const defineSupportDrops = (defs: SupportDropDefInput[]): SupportDropDefInput[] => defs;
export const defineChallenges = (defs: ChallengeDefInput[]): ChallengeDefInput[] => defs;
