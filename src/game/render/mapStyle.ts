/**
 * P7-00 view-side map style table: the per-map colour grade (and vignette strength) of the post
 * stack. Presentation only: NOT map JSON and NOT sim data. 7B map builders add or tune a row per
 * map; a map without a row (or without `grade`) gets `NEUTRAL_GRADE` (the identity matrix).
 *
 * Grade fields (all optional, neutral = 0 / no tint):
 * - `saturation`: -1..1, added saturation (0.1 = +10%).
 * - `contrast`: -1..1, contrast around mid-grey.
 * - `brightness`: -1..1, added to every channel (0.03 = +3%).
 * - `tint` + `tintAmount`: mix toward a colour multiply (0xRRGGBB, 0..1); warms / cools a map.
 */
export interface MapGrade {
  saturation?: number;
  contrast?: number;
  brightness?: number;
  tint?: number;
  tintAmount?: number;
}

export interface MapStyle {
  grade?: MapGrade;
  /**
   * Overrides `RENDER.post.vignette.strength` for this map. G7 F6: keep every pad zone centre at
   * most `VIGNETTE_PAD_MAX` dark (`vignetteDarkness`; tests/ui/g7-bloom-contract.test.ts).
   */
  vignette?: number;
  /**
   * G7 F2: overrides `RENDER.post.bloom.threshold` (per channel, 0..1) for this map. Prefer
   * capping the background's fills; raise this only for a map whose ground must stay pale.
   */
  bloomThreshold?: number;
}

/** G7 F6: the most a pad zone's centre may be darkened by the vignette (0..1). */
export const VIGNETTE_PAD_MAX = 0.35;

export const NEUTRAL_GRADE: Readonly<Required<MapGrade>> = {
  saturation: 0,
  contrast: 0,
  brightness: 0,
  tint: 0xffffff,
  tintAmount: 0,
};

export const MAP_STYLE: Readonly<Record<string, MapStyle>> = {
  'verdant-hollow': {
    grade: { saturation: 0.12, contrast: 0.06, tint: 0xe8fff0, tintAmount: 0.35 },
  },
  'tidewater-docks': {
    grade: { saturation: 0.08, contrast: 0.08, tint: 0xe6f2ff, tintAmount: 0.4 },
    vignette: 0.18, // G7 F6: the default 0.22 left the right pad 41% dark
  },
  'cinder-rift': {
    grade: { saturation: 0.1, contrast: 0.05, brightness: 0.02, tint: 0xfff0e0, tintAmount: 0.4 },
    vignette: 0.22, // G7 F6: was 0.3, which hid the left landing pad (43% dark)
  },
  'crystal-caverns': {
    grade: { saturation: 0.1, contrast: 0.08, tint: 0xf2ecff, tintAmount: 0.35 },
    vignette: 0.18, // G7 F6: was 0.3 (pads 55% dark)
  },
  'rimeholm-colony': {
    grade: { saturation: 0.04, contrast: 0.06, tint: 0xeef6ff, tintAmount: 0.4 },
  },
  'orbit-nine': { grade: { saturation: 0.06, contrast: 0.08 }, vignette: 0.22 }, // G7 F6: was 0.3
  'dustfall-mine': {
    grade: { saturation: 0.06, contrast: 0.06, tint: 0xfff4e4, tintAmount: 0.35 },
  },
};

/** The full grade for `mapId` (missing fields neutral). Pure. */
export function gradeFor(mapId: string): Required<MapGrade> {
  const g = MAP_STYLE[mapId]?.grade;
  return { ...NEUTRAL_GRADE, ...(g ?? {}) };
}

/** Vignette strength for `mapId` (`fallback` = RENDER.post.vignette.strength). Pure. */
export function vignetteFor(mapId: string, fallback: number): number {
  return MAP_STYLE[mapId]?.vignette ?? fallback;
}

/** G7 F2: per-channel bloom threshold for `mapId` (`fallback` = RENDER.post.bloom.threshold). */
export function bloomThresholdFor(mapId: string, fallback: number): number {
  return MAP_STYLE[mapId]?.bloomThreshold ?? fallback;
}

/**
 * G7 F6: how much Phaser's vignette filter darkens the pixel at normalised canvas coords (u, v)
 * (0 = untouched, 1 = black), mirroring `FilterVignette.frag`: inside `radius` of (x, y) it mixes
 * toward black by `sin(d / radius * 3.14 * strength)`, outside it is fully black. Pure.
 */
export function vignetteDarkness(
  u: number,
  v: number,
  vig: { x: number; y: number; radius: number },
  strength: number,
): number {
  const d = Math.hypot(u - vig.x, v - vig.y);
  if (d > vig.radius) return 1;
  return Math.sin((d / vig.radius) * 3.14 * strength);
}

/** Rec. 709 luma weights (saturation pivots on luminance). */
const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

/**
 * The 4×5 colour matrix (row-major, 20 numbers, offsets in 0..1 units as Phaser's ColorMatrix
 * uses) of a grade: saturation, then contrast, then brightness, then the tint multiply. The
 * neutral grade gives the identity. Pure (allocates the result; call once per map).
 */
export function gradeMatrix(grade: Required<MapGrade>): number[] {
  // saturation (luma-preserving)
  const s = 1 + grade.saturation;
  const sr = (1 - s) * LR;
  const sg = (1 - s) * LG;
  const sb = (1 - s) * LB;
  // contrast c around 0.5: out = c * in + 0.5 * (1 - c)
  const c = 1 + grade.contrast;
  const off = 0.5 * (1 - c) + grade.brightness;
  // tint: per-channel multiply mixed with white by tintAmount
  const a = Math.max(0, Math.min(1, grade.tintAmount));
  const tr = 1 - a + (a * ((grade.tint >> 16) & 0xff)) / 255;
  const tg = 1 - a + (a * ((grade.tint >> 8) & 0xff)) / 255;
  const tb = 1 - a + (a * (grade.tint & 0xff)) / 255;
  const row = (k: number, t: number): number[] => [
    t * c * (sr + (k === 0 ? s : 0)),
    t * c * (sg + (k === 1 ? s : 0)),
    t * c * (sb + (k === 2 ? s : 0)),
    0,
    t * off,
  ];
  return [...row(0, tr), ...row(1, tg), ...row(2, tb), 0, 0, 0, 1, 0];
}

/** Applies a 4×5 matrix to an RGB triple in 0..1 (tests / tooling). Pure. */
export function applyMatrix(m: readonly number[], r: number, g: number, b: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < 3; k++) {
    const o = k * 5;
    out.push(
      (m[o] as number) * r +
        (m[o + 1] as number) * g +
        (m[o + 2] as number) * b +
        (m[o + 4] as number),
    );
  }
  return out;
}
