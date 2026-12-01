/**
 * P7-00 render tuning: the post stack, combat lights, tower presence and grounding. Presentation
 * only (no balance values, nothing the sim reads). Every effect here has a Graphics Low path
 * (off or cheaper) and respects Reduce motion; see the field docs.
 */
export const RENDER = {
  /**
   * Post stack (High only; Low turns it all off). A CaptureFrame at `depth` copies the world
   * (everything below the HUD at 1000+) and a full-screen image redraws it through
   * bloom → color grade → vignette. See `render/PostFx.ts`.
   */
  post: {
    depth: 999,
    textureKey: '__p7-world-post',
    /**
     * Threshold bloom. Phaser's threshold works PER CHANNEL (`clamp((c - t) / (1 - t))`), so the
     * contract (G7 F2) is on the brightest channel: non-glow art keeps every channel at or below
     * `threshold` (0.93 = 237/255; the light pad `#c9d3ea` peaks at 0.918), glow parts use the
     * STYLE-v2 accents, which all have a channel at 1.0. Map backgrounds are checked by
     * tests/ui/g7-bloom-contract.test.ts (at most 3% of pixels over). A map can raise it with
     * `MAP_STYLE[id].bloomThreshold`. A luma threshold was rejected: it would stop the magenta,
     * indigo, blue and orange accents (luma 0.3-0.5) from blooming at all.
     * Blur radius in px per step, steps = blur passes, amount = additive strength.
     */
    bloom: { threshold: 0.93, blurRadius: 2.5, blurSteps: 2, blurQuality: 0, amount: 0.75 },
    /** Vignette centred on the play area (normalised to the full 1600 × 900 canvas). */
    vignette: { x: 0.4, y: 0.5, radius: 0.7, strength: 0.22 },
  },
  /** Pooled additive light flashes (`render/LightPool.ts`, fed by `render/CombatLights.ts`). */
  lights: {
    textureKey: '__p7-light',
    texSize: 128,
    depth: 39,
    /** Concurrent lights (oldest recycled) and new lights per frame, per graphics level. */
    capHigh: 96,
    capLow: 16,
    budgetHigh: 24,
    budgetLow: 4,
    /** Envelope: share of the life spent ramping up, then a quadratic fade; radius growth. */
    attack: 0.15,
    grow: 0.35,
    /** Reduce motion: peak alpha × this and no growth. */
    reduceAlpha: 0.5,
    /** Per source: radius px, life ms, peak alpha. `low` = still shown on Graphics Low. */
    kinds: {
      muzzle: { radius: 34, lifeMs: 90, peak: 0.7, low: false },
      impact: { radius: 46, lifeMs: 150, peak: 0.75, low: false },
      explosion: { radius: 96, lifeMs: 260, peak: 0.85, low: true },
      beam: { radius: 40, lifeMs: 110, peak: 0.65, low: false },
      burst: { radius: 110, lifeMs: 240, peak: 0.6, low: true },
      pop: { radius: 26, lifeMs: 110, peak: 0.55, low: false },
    },
  },
  /** Tower presence. */
  tower: {
    /**
     * Render size of tower art (base, head, mods, ghost), about 25% over the old 64 px. Render
     * only: footprints, ranges, picking and the HUD-overlap rule keep `FEEL.towerDisplay`.
     */
    artSize: 80,
    /** Idle motion (off on Low / Reduce motion): head sweep after `idleAfterMs` without a turn. */
    idleAfterMs: 1400,
    /** Fade-in time of the sweep once idle (no snap), ms. */
    idleBlendMs: 600,
  },
  /** Grounding (soft blob shadows, light from the top-left so they fall down-right). */
  shadow: {
    tower: { dx: 5, dy: 8, widthScale: 1.0, squash: 0.62, alpha: 0.34 },
    unit: { dx: 3, dy: 5, widthScale: 1.0, squash: 0.55, alpha: 0.3 },
  },
} as const;

export type LightKind = keyof typeof RENDER.lights.kinds;
