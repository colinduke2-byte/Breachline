/**
 * Ambient layer data types (P7-51). Pure data: a theme is a list of layers, a layer is one kind of
 * decoration (fireflies, lava flow, gulls...) described by numbers only, so every map can be
 * tuned without touching the engine in `../Ambient.ts`.
 */

export type AmbientMode =
  /** Wraps around the play area (or a `band` of it), with a sine sway. */
  | 'drift'
  /** A swirling column of puffs around a slowly wandering centre (route kept off the lanes). */
  | 'devil'
  /** Fixed spot off the path, rotating back and forth. */
  | 'sway'
  /** Spawns at its anchor, rises (or falls, if `rise` < 0) and fades, looping with its period. */
  | 'rise'
  /** Fixed anchor, soft alpha and size pulse (`flicker` makes it irregular, like a lamp). */
  | 'pulse'
  /** Fixed anchor, blinks on for `duty` of each cycle (beacons, console lights, glints). */
  | 'blink'
  /** A long streak pivoting around its anchor (searchlight); `vx` range holds the base angle. */
  | 'sweep'
  /** A rare traveller crossing the map once per period (gull, ship, tumbleweed). */
  | 'cross'
  /** Fixed anchor, bobs up and down with a small tilt (lily pads, buoys). */
  | 'bob'
  /** Orbits its anchor, spiralling inwards while fading (portal and rift sparks). */
  | 'swirl';

export type AmbientFrame = 'dot' | 'puff' | 'streak' | 'ring' | 'shard';

export type Range = readonly [number, number];
export type Pt = readonly [number, number];

/** Where a layer's sprites live. Sprite k takes entry `k % length`. Default: anywhere. */
export interface AmbientRegion {
  /** Indices into `map.blocked` (water, lava, crystal mounds...). */
  poly: readonly number[];
  /** `random` picks a point inside the polygon, `center` uses its middle. */
  at: 'random' | 'center';
}

export interface AmbientLayer {
  mode: AmbientMode;
  count: number;
  frame: AmbientFrame;
  /** Tints, picked per particle. */
  tints: readonly number[];
  additive: boolean;
  /** Display size range, px (for a streak: its length; thickness is `aspect` of it). */
  size: Range;
  /** Alpha range. */
  alpha: Range;
  /** Velocity range, px per second (x then y, each [min, max]). For `sweep`: base angle, rad. */
  vx: Range;
  vy: Range;
  /** Sway amplitude px (drift, rise, swirl radius, bob, cross) or radians (sway, sweep). */
  sway: number;
  /** Sway frequency in Hz (cycles per crossing for `cross`). */
  swayHz: number;
  /** Alpha pulses/blinks at this rate in Hz (0 = steady). */
  twinkleHz: number;
  /** Sprite is above towers, under units (true) or on the ground under the towers (false). */
  air: boolean;
  /** Restrict drift particles to a band of the play area (fractions of its height). */
  band?: Range;
  /** Hand-placed anchor points in the 1280x900 map space (see the bg generators). */
  anchors?: readonly Pt[];
  /** Random offset around the anchor, px. */
  jitter?: number;
  /** Place inside map polygons instead of at points. */
  region?: AmbientRegion;
  /** Cycle length range, seconds (rise, swirl, blink, cross). */
  period?: Range;
  /** Distance travelled upward over one life, px (negative = falls). */
  rise?: number;
  /** Size growth over one life (1 = doubles). */
  grow?: number;
  /** Fraction of the cycle that is "on" (blink) or spent crossing (cross). */
  duty?: number;
  /** Irregular lamp flicker for `pulse`. */
  flicker?: boolean;
  /** Streak thickness as a fraction of its length (default 0.22). */
  aspect?: number;
  /** `cross`: x span of the trip (default the whole map plus margins). */
  span?: Range;
  /** `cross`: wing-flap cycles per crossing (squashes the height). */
  flap?: number;
  /** `cross`: bounce instead of a sine bob. */
  hop?: boolean;
  /** Layer that stays on in Graphics Low (exactly one cheap layer per theme). */
  lowKeep?: boolean;
}

export interface AmbientTheme {
  layers: readonly AmbientLayer[];
}

export type Polygon = readonly (readonly [number, number])[];

/** Minimal map geometry the layer needs (a `MapDef` satisfies it). */
export interface AmbientMapGeometry {
  id: string;
  size: { w: number; h: number };
  lanes: readonly { points: readonly (readonly [number, number])[]; halfWidth?: number }[];
  blocked?: readonly Polygon[];
}
