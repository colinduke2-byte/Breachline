/**
 * P7-52 "bosses as events": presentation constants for the boss entrance, the stacked boss HP
 * bars, the HP-driven damage states and the multi-stage death. Visual only (no balance numbers):
 * times in ms, sizes in logical px (play area 1280×900), colours 0xRRGGBB.
 *
 * Graphics Low: no darken, no slow-mo, a simpler explosion (flash + fireball + ring), fewer
 * sparks, sparser smoke. Reduce motion: no shake, no slow-mo, no siren pulse, no camera nudge.
 */
export const BOSS_FX = {
  /** Entrance: banner + siren edge + darken + camera nudge + name cards. */
  entrance: {
    /**
     * G7-D5: the banner sits just under the stacked boss bars (4 rows end at y 153) and above the
     * play-area centre, so the lanes stay visible. Whole entrance (slide in + hold + out) <= 2 s.
     */
    bannerY: 170,
    bannerW: 520,
    bannerH: 64,
    /**
     * G7-D5: delay before the banner when the HUD round splash shows BOSS ROUND in the same
     * second, so a boss round does not get two banners at once. Wired in BossEntrance (G7-D1-opus):
     * a boss whose entrance would start within `splashWindowMs` of the round start waits.
     */
    afterSplashDelayMs: 600,
    splashWindowMs: 1000,
    /** Slide in from the left (ease-out-back), hold, slide out to the right. */
    slideInMs: 320,
    holdMs: 1380,
    slideOutMs: 300,
    /** Siren: the banner fill alternates every `sirenMs`. */
    sirenMs: 380,
    fillA: 0x7a1020,
    fillB: 0xc8202e,
    stripe: 0xffd84a,
    ink: 0x0b1020,
    textColor: '#ffe27a',
    fontPx: 28,
    /** Screen-edge siren pulses (red vignette) over the first `edgeMs`. */
    edgeMs: 1800,
    edgePulses: 3,
    edgeAlpha: 0.5,
    /** "Darken" (black over the play area, under the HUD): ramps in, holds, ramps out. */
    darkenMs: 400,
    darkenAlpha: 0.22,
    /** Camera nudge toward the spawn point: out and back. */
    nudgePx: 14,
    nudgeMs: 1000,
    /** Converging reticle on the spawn point. */
    reticleMs: 900,
    reticleStart: 220,
    reticleEnd: 46,
    reticleColor: 0xff5a5a,
    /** Name cards (icon, name, HP) stacked under the banner; one per boss TYPE per round. */
    card: {
      w: 300,
      h: 44,
      gap: 6,
      /** Gap between the banner and the first card. */
      top: 14,
      max: 3,
      slideMs: 220,
      /** Cards stay this long after the LAST card was added, then fade over `fadeMs`. */
      holdMs: 1400,
      fadeMs: 280,
      iconPx: 32,
      fill: 0x1a1426,
      /** G7-D5: translucent card fill. */
      fillAlpha: 0.7,
      edge: 0xff5d5d,
      nameColor: '#ffffff',
      hpColor: '#ffd0d0',
      namePx: 18,
      hpPx: 13,
    },
    /** Depths: darken under the HUD panels (1000), banner and cards over the HUD overlay. */
    darkenDepth: 900,
    depth: 1150,
  },
  /** Stacked boss HP bars over the top of the play area. */
  bars: {
    /** Centre x and top y; the FIRST row is exactly the HUD's BOSS_BAR_RECT (it covers it). */
    cx: 640,
    y: 14,
    w: 520,
    h: 40,
    /** Rows after the first are slimmer. */
    smallW: 440,
    smallH: 28,
    gap: 5,
    max: 4,
    radius: 12,
    inset: 4,
    /** Pad drawn around the first row so the HUD bar's outline under it never shows. */
    coverPad: 3,
    panel: 0x121c30,
    ink: 0x0b1020,
    fill: 0xff5d5d,
    /** Fill once the boss is past `dangerProgress` of its lane (about to leak). */
    dangerFill: 0xff2a3a,
    dangerProgress: 0.8,
    dangerPulseMs: 500,
    ghost: 0xffe6a8,
    ghostHoldMs: 450,
    ghostPerSec: 0.55,
    /** Shield strip (cyan) along the top of the fill. */
    shield: 0x7fe3ff,
    shieldH: 6,
    /** White flash over a row when its boss crosses a damage stage. */
    stageFlashMs: 300,
    stageFlashAlpha: 0.75,
    fontPx: 20,
    smallFontPx: 16,
    textColor: '#ffffff',
    depth: 1101,
  },
  /** HP-driven damage states (the dmg-0/1/2 art itself is UnitOverlays'). */
  damage: {
    /** Sparks at each stage transition. */
    sparkCount: 16,
    sparkLowCount: 6,
    sparkMs: 560,
    sparkSpeed: 300,
    sparkDrag: 2.4,
    sparkLen: 14,
    sparkColors: [0xffffff, 0xffe27a, 0xffa53a],
    sparkPool: 128,
    /** Smoke puffs behind a boss at or below the last threshold. */
    smokeHpFrac: 0.25,
    smokeEveryMs: 110,
    smokeLowEveryMs: 240,
    smokeMs: 1200,
    smokeRise: 70,
    smokeR0: 0.16,
    smokeR1: 0.42,
    smokeAlpha: 0.55,
    smokeColor: 0x3a3f4f,
    smokePool: 96,
    /** Bosses tracked at once (more are ignored for fx). */
    trackMax: 24,
    sparkDepth: 41,
    /** Under the unit sprites (20): the trail never hides the boss art. */
    smokeDepth: 19,
  },
  /** Multi-stage death: flash → fireball → debris shards → shockwave ring → smoke. */
  death: {
    slots: 6,
    flashMs: 140,
    flashR: 0.9,
    fireballStartMs: 40,
    fireballMs: 620,
    fireballR: 1.25,
    fireballPuffs: 7,
    fireballColors: [0xfff2b0, 0xffb02e, 0xff5a1f],
    debrisStartMs: 90,
    debrisMs: 1000,
    debrisCount: 16,
    debrisLowCount: 0,
    debrisSpeed: 340,
    debrisGravity: 560,
    debrisSize: 0.14,
    ringStartMs: 120,
    ringMs: 620,
    ringR: 2.6,
    ringColor: 0xfff2d0,
    smokeStartMs: 260,
    smokeMs: 1500,
    smokeCount: 9,
    smokeLowCount: 0,
    smokeColor: 0x4a4f60,
    smokeAlpha: 0.5,
    smokeRise: 50,
    totalMs: 1800,
    /** Screen flash only on the last boss alive. */
    screenFlashMs: 160,
    screenFlashAlpha: 0.6,
    /** Shake: intensity per px of boss hitbox size, capped; the final kill shakes longer. */
    shakePerSize: 0.00011,
    shakeMax: 0.009,
    shakeMs: 260,
    finalShakeMs: 520,
    /** Shake wobble frequencies (rad per ms), as Effects' own shake. */
    shakeFreqX: 0.11,
    shakeFreqY: 0.137,
    /** Visual slow-mo on the final kill: the sim paces at `slowMoScale` for `slowMoMs`. */
    slowMoMs: 150,
    slowMoScale: 0.3,
    ink: 0x141a2b,
    depth: 42,
  },
} as const;
