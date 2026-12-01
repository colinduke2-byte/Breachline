/**
 * P7-50 FX spec contract: the TYPES and the zod SCHEMA of the per-tower, per-tier attack look.
 * The table itself is `render/fx/towerFx.ts` (`TOWER_FX`); docs/art/FX-SPEC.md explains how to
 * fill it in. Presentation only: nothing here is read by the sim (golden rules 2 and 3).
 *
 * One tower type = one `TowerFxDef`:
 *
 *   'pulse-turret': {
 *     base: { muzzle: {...}, projectile: {...}, impact: {...}, beam: {...}, lights: {...} },
 *     tiers: {                       // optional overrides, by path letter + tier
 *       a3: { muzzle: { scale: 1.3 } },            // a PATCH: only the fields that change
 *       a5: { impact: { kind: 'splash', color: 0xffd54a } },
 *     },
 *   }
 *
 * Resolution (`resolveTowerFx` in resolveFx.ts): take the tower's highest path (the one above
 * T2 when there is one), walk its tier down from the current tier to 1 and use the first patch
 * that exists, merged over `base` (each block merged field by field). No patch = `base`.
 *
 * Sprite keys (`muzzle.sprite`, `projectile.sprites` values) are either
 * - `fx:<frame>`: a frame of the runtime FX sheet (`FX_FRAMES`, drawn by fxSheet.ts), or
 * - any loaded texture key (atlas art such as `proj-scatter-nova`).
 * Colours are 0xRRGGBB numbers. Sizes are multipliers of the renderer's base size unless noted.
 */
import { z } from 'zod';

/** Frames of the runtime FX sheet (render/fx/fxSheet.ts). Use them as `fx:<frame>`. */
export const FX_FRAMES = [
  'glow', // soft round light, white core
  'flash', // 4-point star flash (muzzles, pings)
  'burst', // 8-point spiky burst (big muzzles, explosions)
  'fan', // forward fan flash pointing +x (shotgun / cone muzzles)
  'ring', // crisp ring (shockwaves)
  'spark', // thin streak pointing +x (sparks, debris trails)
  'shard', // kite shard pointing +x (shatter, armour chips)
  'crystal', // 6-point ice crystal (frost)
  'flame', // flame lick pointing up (burn, embers)
  'bolt', // jagged lightning bolt along +x (shock)
  'droplet', // round droplet with a highlight (splash)
  'smoke', // very soft puff (trails, dust)
  'coin', // gold coin with a rim (sell, cash)
  'ribbon', // soft horizontal bar (ribbon trails, beams)
] as const;
export type FxFrame = (typeof FX_FRAMES)[number];

/** Impact kinds (render/fx/ImpactFx.ts has one pooled recipe per kind). */
export const IMPACT_KINDS = [
  'spark',
  'ring',
  'splash',
  'shatter',
  'frost',
  'burn',
  'shock',
] as const;
export type ImpactKind = (typeof IMPACT_KINDS)[number];

/** Path letters and tiers a `tiers` key may use: `a1`..`c5` (T3–T5 are the usual ones). */
export const FX_TIER_KEYS = ['a', 'b', 'c'].flatMap((l) =>
  [1, 2, 3, 4, 5].map((t) => `${l}${t}`),
) as readonly TierKey[];
export type TierKey = `${'a' | 'b' | 'c'}${1 | 2 | 3 | 4 | 5}`;

const color = z.number().int().min(0).max(0xffffff);
const spriteKey = z
  .string()
  .min(1)
  .refine((k) => !k.startsWith('fx:') || (FX_FRAMES as readonly string[]).includes(k.slice(3)), {
    message: 'unknown fx: frame (see FX_FRAMES)',
  });

/** Muzzle flash at the barrel on every shot (projectiles, chains, beams; bursts at the tower). */
export const MuzzleSchema = z.strictObject({
  /** `fx:<frame>` or a texture key; drawn pointing along the shot (+x art). */
  sprite: spriteKey,
  /** × the base muzzle size (`FX_TUNING.muzzle.basePx`). 0 = no muzzle flash. */
  scale: z.number().min(0).max(4),
  color,
  /** Life in ms. */
  ms: z.number().min(16).max(600),
});

/** Ribbon or particle trail behind every projectile of the tower. */
export const TrailSchema = z.strictObject({
  /** `ribbon`: a tapering glow strip; `particle`: puffs left behind (smoke, embers, sparkles). */
  kind: z.enum(['ribbon', 'particle']),
  color,
  /** Ribbon: length in px. Particle: px between two puffs (smaller = denser). */
  length: z.number().min(4).max(240),
  /** Ribbon width / puff size in px at the head. */
  width: z.number().min(1).max(40),
  /** Particle trails: frame of the puff (default `smoke`). */
  frame: z.enum(FX_FRAMES).optional(),
});

/** How the projectile itself is drawn. */
export const ProjectileSchema = z.strictObject({
  /** × the projectile's base display size. */
  scale: z.number().min(0.2).max(4),
  /** Spin in rad/s (0 = points along its flight, the default). */
  spin: z.number().min(-60).max(60),
  /**
   * Optional sprite swaps: sim projectile `visualKey` → texture key (`proj-pulse` → `fx:glow`).
   * Projectiles whose key is not listed keep their own art.
   */
  sprites: z.record(z.string(), spriteKey).optional(),
  /** Optional tint (0xffffff = none). */
  tint: color.optional(),
  /** Trail, or null for none. */
  trail: TrailSchema.nullable(),
});

/** Where a shot lands: on every pop credited to the tower, splash detonations and beam ends. */
export const ImpactSchema = z.strictObject({
  kind: z.enum(IMPACT_KINDS),
  color,
  /** × the kind's base size (1 = a normal hit, 2 = a big explosion). */
  size: z.number().min(0.2).max(4),
});

/** Beam towers (chain lightning, hitscan tracers, instant and ramping beams). */
export const BeamSchema = z.strictObject({
  /** The bright centre line. */
  core: color,
  /** The glow around it (High only). */
  edge: color,
  /** × the renderer's base thickness for that beam kind. */
  width: z.number().min(0.2).max(4),
  /** Lightning zig-zag amplitude in px (chains; ignored by straight beams). */
  jitter: z.number().min(0).max(40),
});

/** Combat light flashes (render/CombatLights.ts) of this tower. */
export const LightsSchema = z.strictObject({
  /** × the light kind's radius (0 = no lights from this tower). */
  intensity: z.number().min(0).max(3),
});

export const FxEntrySchema = z.strictObject({
  muzzle: MuzzleSchema,
  projectile: ProjectileSchema,
  impact: ImpactSchema,
  beam: BeamSchema,
  lights: LightsSchema,
});

/** A tier patch: any subset of the blocks, each with any subset of its fields. */
export const FxPatchSchema = z.strictObject({
  muzzle: MuzzleSchema.partial().optional(),
  projectile: ProjectileSchema.partial().optional(),
  impact: ImpactSchema.partial().optional(),
  beam: BeamSchema.partial().optional(),
  lights: LightsSchema.partial().optional(),
});

export const TowerFxDefSchema = z.strictObject({
  base: FxEntrySchema,
  tiers: z
    .partialRecord(z.enum(FX_TIER_KEYS as unknown as [TierKey, ...TierKey[]]), FxPatchSchema)
    .optional(),
});

export const TowerFxTableSchema = z.record(z.string(), TowerFxDefSchema);

export type MuzzleFx = z.infer<typeof MuzzleSchema>;
export type TrailFx = z.infer<typeof TrailSchema>;
export type ProjectileFx = z.infer<typeof ProjectileSchema>;
export type ImpactFx = z.infer<typeof ImpactSchema>;
export type BeamFx = z.infer<typeof BeamSchema>;
export type LightsFx = z.infer<typeof LightsSchema>;
/** A fully resolved look: what the renderers read. */
export type FxEntry = z.infer<typeof FxEntrySchema>;
export type FxPatch = z.infer<typeof FxPatchSchema>;
export type TowerFxDef = z.infer<typeof TowerFxDefSchema>;
export type TowerFxTable = z.infer<typeof TowerFxTableSchema>;

/** Is `key` a runtime FX sheet frame reference (`fx:<frame>`)? */
export function isFxFrameKey(key: string): boolean {
  return key.startsWith('fx:');
}
