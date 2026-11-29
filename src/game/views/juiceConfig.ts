/**
 * Presentation constants for the P5-51 juice and motion pass (boss feel, round feel, transitions,
 * press springs, count-ups). Pure view tuning, NOT balance. Times are real ms.
 */
export const JUICE = {
  /** Where the HUD draws its boss bar (src/game/ui/hud/Hud.ts `renderBoss`); the juice overlays it. */
  bossBar: { x: 640 - 260, y: 14, w: 520, h: 40, inset: 4 },
  /** Boss-bar feel. */
  bar: {
    /** The ghost (trailing) bar holds this long after a hit, then eases down at `ghostPerSec`. */
    ghostHoldMs: 450,
    ghostPerSec: 0.55,
    ghostColor: 0xffe6a8,
    /** A drop of at least this fraction of max HP since the last frame spawns a falling chunk. */
    chunkMinFrac: 0.012,
    chunkPool: 8,
    chunkMs: 650,
    chunkFallPx: 90,
    chunkColor: 0xff6b6b,
    /** Phase cracks: shown once HP fraction <= each threshold (descending). */
    phases: [0.66, 0.33],
    crackColor: 0x0b1020,
    crackWidth: 3,
    /** Phase crossing: the crack grows and a white flash runs over the bar. */
    phaseGrowMs: 260,
    phaseFlashMs: 300,
    phaseFlashAlpha: 0.7,
    depth: 1101,
  },
  /** Boss entry warning. */
  warning: {
    ms: 2600,
    bannerY: 118,
    bannerW: 560,
    bannerH: 70,
    /** Siren: banner flashes this often. */
    sirenMs: 420,
    fillA: 0x7a1020,
    fillB: 0xc8202e,
    stripe: 0xffd84a,
    textColor: '#ffe27a',
    fontPx: 34,
    /** Screen-edge pulse: width of the red edge band and number of pulses. */
    edgePx: 70,
    edgePulses: 3,
    edgeAlpha: 0.45,
    /** Converging reticle on the spawn point (the "push-in"; a camera zoom would scale the HUD). */
    reticleMs: 900,
    reticleStart: 220,
    reticleEnd: 46,
    reticleColor: 0xff5a5a,
    depth: 1150,
  },
  /** Boss death sequence: staged crack, flash, debris. */
  death: {
    crackMs: 260,
    flashStartMs: 260,
    flashMs: 140,
    flashAlpha: 0.75,
    debrisStartMs: 300,
    debrisMs: 760,
    debrisCount: 14,
    debrisLowCount: 0,
    debrisSpeed: 260,
    debrisGravity: 520,
    debrisSize: 10,
    debrisColors: [0x6b7a90, 0xffb84a, 0xd9e2f2],
    totalMs: 1100,
    /** Cracks: radial segments from the death point. */
    crackCount: 7,
    crackLen: 120,
    crackColor: 0xffffff,
    /** Mini sequence for a boss layer that is not the last boss alive. */
    miniCrackCount: 3,
    miniCrackLen: 60,
    shakeMs: 220,
    shakeIntensity: 0.006,
    depth: 41,
  },
  /** Round banners. */
  round: {
    bannerMs: 1500,
    bannerY: 200,
    slidePx: 60,
    fontPx: 54,
    clearedFontPx: 34,
    clearedMs: 1700,
    clearedY: 262,
    textColor: '#ffffff',
    clearedColor: '#7dffb0',
    milestoneEvery: 10,
    milestoneMs: 2400,
    milestoneColor: '#ffd84a',
    milestoneFontPx: 76,
    milestoneRingMs: 900,
    milestoneRingRadius: 300,
    stroke: '#0b1020',
    depth: 1140,
  },
  /** Leak feedback. */
  leak: {
    vignetteMs: 520,
    vignetteAlpha: 0.65,
    /** Bigger lives lost deepen the pulse, capped. */
    perLifeAlpha: 0.04,
    maxAlpha: 0.85,
    /** Life counter shake (the side panel's lives text sits at this spot, see Hud `buildTop`). */
    counterX: 1280 + 12 + 4,
    counterY: 58,
    shakeMs: 420,
    shakePx: 7,
    shakeHz: 28,
    floatMs: 800,
    floatRisePx: 34,
    color: '#ff5a5a',
    fontPx: 30,
    depth: 1210,
  },
  /** Scene transitions. */
  transition: {
    /** Hard cap (card: <= 250 ms). */
    maxMs: 250,
    outMs: 140,
    inMs: 200,
    color: [11, 16, 32] as const,
  },
  /** Button press feel. */
  press: { down: 0.94, downMs: 70, upMs: 190 },
  /** Match-end count-up. */
  countUp: { ms: 900, staggerMs: 120 },
} as const;
