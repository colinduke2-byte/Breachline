/**
 * Research presets for bot loadouts (P4-01). Each preset is a LEGAL 10-point build (max player
 * level 10 = 10 points; `requires` respected), because the world does not check legality.
 * tests/balance/loadouts.test.ts checks costs and prerequisites against `content.research`.
 */
export const RESEARCH_PRESETS: Record<string, readonly string[]> = {
  none: [],
  /** Pulse / Scatter / Sniper. */
  kinetic: [
    'kinetic-1',
    'kinetic-2',
    'kinetic-3',
    'kinetic-4',
    'kinetic-5',
    'logistics-1',
    'logistics-3',
    'logistics-2',
    'logistics-4',
  ],
  /** Missile / Drone. */
  ordnance: [
    'ordnance-1',
    'ordnance-2',
    'ordnance-3',
    'ordnance-4',
    'ordnance-5',
    'logistics-1',
    'logistics-3',
    'logistics-2',
    'logistics-4',
  ],
  /** Arc / Laser / Cryo. */
  tech: [
    'tech-1',
    'tech-2',
    'tech-3',
    'tech-4',
    'tech-5',
    'logistics-1',
    'logistics-3',
    'logistics-2',
    'logistics-4',
  ],
  /** Cash and lives first. */
  logistics: [
    'logistics-1',
    'logistics-2',
    'logistics-3',
    'logistics-4',
    'logistics-5',
    'tech-1',
    'kinetic-1',
    'kinetic-2',
    'ordnance-1',
  ],
  /** P5-60: the Wave 5 tower nodes (Inferno, Gravity Well, Radar) plus the logistics core. */
  field: [
    'ordnance-1',
    'ordnance-11',
    'tech-1',
    'tech-11',
    'tech-12',
    'logistics-1',
    'logistics-3',
    'logistics-2',
    'logistics-4',
    'kinetic-1',
  ],
};

/** Points a preset may spend (player level 10). */
export const RESEARCH_POINTS = 10;
