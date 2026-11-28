/** Sandbox panel layout and limits (logical px). Presentation only. */
export const SANDBOX_UI = {
  depth: 1500,
  /** Highest round the "skip to round" stepper offers. */
  maxRound: 150,
  tab: { x: 14, y: 14, w: 190, h: 52 },
  panel: { x: 14, y: 74, w: 400, h: 640 },
  pad: 16,
  rowH: 56,
  gap: 12,
  /** Stepper presets for the round row. */
  roundSteps: [-10, -1, 1, 10] as const,
} as const;
