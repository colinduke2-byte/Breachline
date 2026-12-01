/** P7-21: tuning for the victory / defeat flourishes (presentation only, not balance). */
export const MATCH_END_FX = {
  /** Victory confetti: tower accent colours (docs/art/STYLE-v2.md). */
  confettiColors: [
    0x4fd8ff, 0xff4f8b, 0x9ef0ff, 0xc8ff4f, 0xffd54a, 0x5ea8ff, 0xff7a3d, 0xb98cff, 0xffb02e,
    0x7d5cff, 0x5effc2, 0xffcf6b,
  ],
  confettiPool: 44,
  confettiLowPool: 0,
  /** Pieces keep respawning this long, then drain. */
  confettiRunMs: 5200,
  confettiFall: { min: 170, max: 330 },
  confettiSway: { amp: 40, speed: 2.2 },
  confettiSize: { min: 0.55, max: 1.1 },
  /** Stamped stars flanking VICTORY: offsets from the panel centre, outermost first. */
  stars: { dx: [410, 290], size: 54, startMs: 500, stepMs: 260, stampMs: 300, fromScale: 2.6 },
  /** Defeat: edge pulse. */
  edge: { color: 0xff2a3a, steps: 16, thickness: 9, minAlpha: 0.25, maxAlpha: 0.85, pulseMs: 900 },
  /** Defeat: cracking base emblems flanking DEFEAT. */
  base: { dx: 360, size: 70, startMs: 450, crackMs: 1100, shakePx: 3 },
  depthEdge: 0,
} as const;
