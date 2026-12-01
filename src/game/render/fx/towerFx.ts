/**
 * P7-50 THE tower FX table: the attack look of every tower, per tier. The contract (types, zod
 * schema, sprite keys) is render/fx/fxSpec.ts; the guide for filling it in is
 * docs/art/FX-SPEC.md. Presentation only.
 *
 * This is the STARTER spec (Opus, P7-50): every tower has a `base` close to its pre-7B look
 * (recoloured to its STYLE-v2 accent) and a few tier patches so T3–T5 already read differently.
 * The per-tower Sonnet cards (P7-6x) own their tower's row: replace it freely, keep the shape.
 *
 * How to add a tier look (pattern to copy):
 *
 *   tiers: {
 *     a3: { muzzle: { scale: 1.3 }, projectile: { trail: { kind: 'ribbon', color: 0x4fd8ff, length: 48, width: 7 } } },
 *     a5: { impact: { kind: 'splash', color: 0xffd54a, size: 1.6 }, lights: { intensity: 1.6 } },
 *   }
 *
 * A patch lists only what changes. a4 without its own patch uses a3's; a5 without one uses a4's
 * (and so on down to `base`). The table is validated with zod when this module loads.
 */
import { TowerFxTableSchema, type FxEntry, type TowerFxTable } from './fxSpec';

/** STYLE-v2 gold trim, used by most T5 looks. */
const GOLD = 0xffd54a;

/**
 * The fallback look: exactly the pre-7B hard-coded look (a pale muzzle dot, no trail, kinetic
 * sparks, the old chain colours). Used for towers and heroes without a row; `defaultFxFor`
 * recolours it by damage type and accent.
 */
export const DEFAULT_FX: FxEntry = {
  muzzle: { sprite: 'fx:glow', scale: 0.8, color: 0xfff2b0, ms: 70 },
  projectile: { scale: 1, spin: 0, trail: null },
  impact: { kind: 'spark', color: 0xffc860, size: 1 },
  beam: { core: 0xb9f3ff, edge: 0x4fd8ff, width: 1, jitter: 9 },
  lights: { intensity: 1 },
};

const RAW: TowerFxTable = {
  // ── Pulse Turret (P7-60): cyan bolts. A = heavier gun (burst muzzle, fat white-hot bolts),
  //    B = rail (thin long streak sprites, shatter then gold shock), C = uplink (mint rings) ──
  'pulse-turret': {
    base: {
      muzzle: { sprite: 'fx:flash', scale: 0.9, color: 0x9ff0ff, ms: 70 },
      projectile: {
        scale: 1,
        spin: 0,
        trail: { kind: 'ribbon', color: 0x4fd8ff, length: 30, width: 5 },
      },
      impact: { kind: 'spark', color: 0x9ff0ff, size: 0.9 },
      beam: { core: 0xe8fbff, edge: 0x4fd8ff, width: 1, jitter: 6 },
      lights: { intensity: 1 },
    },
    tiers: {
      a2: {
        muzzle: { scale: 0.95 },
        projectile: { trail: { kind: 'ribbon', color: 0x4fd8ff, length: 30, width: 6 } },
      },
      a3: {
        muzzle: { sprite: 'fx:burst', scale: 0.9, ms: 60 },
        projectile: {
          scale: 1.1,
          trail: { kind: 'ribbon', color: 0x4fd8ff, length: 24, width: 6 },
        },
        impact: { kind: 'spark', color: 0x9ff0ff, size: 1.05 },
      },
      a4: {
        muzzle: { sprite: 'fx:burst', scale: 1, color: 0xffffff, ms: 60 },
        projectile: {
          scale: 1.2,
          tint: 0xd8f8ff,
          trail: { kind: 'ribbon', color: 0xbff6ff, length: 34, width: 8 },
        },
        impact: { kind: 'spark', color: 0xffffff, size: 1.2 },
        lights: { intensity: 1.2 },
      },
      a5: {
        muzzle: { sprite: 'fx:burst', scale: 1.4, color: GOLD },
        projectile: {
          scale: 1.4,
          tint: 0xfff0b0,
          trail: { kind: 'ribbon', color: GOLD, length: 40, width: 10 },
        },
        impact: { kind: 'splash', color: GOLD, size: 1.2 },
        lights: { intensity: 1.5 },
      },
      b2: { impact: { kind: 'spark', color: 0xffffff, size: 1 } },
      b3: {
        muzzle: { sprite: 'fx:fan', scale: 0.9, color: 0xbff6ff },
        projectile: {
          scale: 1.3,
          sprites: { 'proj-pulse': 'fx:spark' },
          trail: { kind: 'ribbon', color: 0x9ff0ff, length: 80, width: 3 },
        },
        impact: { kind: 'shatter', color: 0xbff6ff, size: 1 },
      },
      b4: {
        muzzle: { sprite: 'fx:fan', scale: 1, color: 0xffffff },
        projectile: {
          scale: 1.5,
          sprites: { 'proj-pulse': 'fx:spark' },
          trail: { kind: 'ribbon', color: 0xffffff, length: 120, width: 4 },
        },
        impact: { kind: 'shatter', color: 0xffffff, size: 1.2 },
        lights: { intensity: 1.2 },
      },
      b5: {
        muzzle: { sprite: 'fx:fan', scale: 1.4, color: GOLD },
        projectile: {
          scale: 1.8,
          tint: 0xfff0b0,
          sprites: { 'proj-pulse': 'fx:spark' },
          trail: { kind: 'ribbon', color: GOLD, length: 160, width: 6 },
        },
        impact: { kind: 'shock', color: GOLD, size: 1.3 },
        lights: { intensity: 1.5 },
      },
      c3: {
        muzzle: { color: 0x5effc2 },
        projectile: { trail: { kind: 'ribbon', color: 0x5effc2, length: 34, width: 5 } },
        impact: { kind: 'ring', color: 0x5effc2, size: 0.9 },
      },
      c4: {
        muzzle: { sprite: 'fx:ring', scale: 0.9, color: 0x5effc2 },
        projectile: {
          tint: 0xd8fff0,
          trail: { kind: 'ribbon', color: 0x9fffe0, length: 40, width: 6 },
        },
        impact: { kind: 'ring', color: 0x9fffe0, size: 1.15 },
        lights: { intensity: 1.2 },
      },
      c5: {
        muzzle: { sprite: 'fx:burst', scale: 1.3, color: GOLD },
        projectile: {
          scale: 1.2,
          tint: 0xe0fff4,
          trail: { kind: 'ribbon', color: GOLD, length: 44, width: 7 },
        },
        impact: { kind: 'shock', color: 0x5effc2, size: 1.3 },
        beam: { core: 0xffffff, edge: GOLD },
        lights: { intensity: 1.5 },
      },
    },
  },
  // ── Laser Lance (P7-60): magenta ramp beam. A = hotter + thicker (magenta → orange → gold),
  //    B = prisms (thin cool beams, shatter), C = wide scatter fan (rings, violet/pink) ──
  'laser-lance': {
    base: {
      muzzle: { sprite: 'fx:glow', scale: 0.9, color: 0xff9ac0, ms: 90 },
      projectile: { scale: 1, spin: 0, trail: null },
      impact: { kind: 'burn', color: 0xff4f8b, size: 0.8 },
      beam: { core: 0xffe0ec, edge: 0xff4f8b, width: 1, jitter: 0 },
      lights: { intensity: 1 },
    },
    tiers: {
      a2: { beam: { width: 1.1 }, muzzle: { scale: 1 } },
      a3: {
        muzzle: { scale: 1.1, color: 0xffb08a },
        beam: { width: 1.3, core: 0xfff0e6, edge: 0xff6a3d },
        impact: { kind: 'burn', color: 0xff7a3d, size: 1 },
      },
      a4: {
        muzzle: { sprite: 'fx:burst', scale: 1.1, color: 0xffe0a0 },
        beam: { width: 1.55, core: 0xffffff, edge: 0xffb02e },
        impact: { kind: 'burn', color: 0xffd54a, size: 1.2 },
        lights: { intensity: 1.3 },
      },
      a5: {
        muzzle: { sprite: 'fx:burst', scale: 1.5, color: GOLD, ms: 120 },
        beam: { core: 0xffffff, edge: GOLD, width: 1.9 },
        impact: { kind: 'burn', color: GOLD, size: 1.5 },
        lights: { intensity: 1.7 },
      },
      b2: {
        beam: { edge: 0xb98cff, width: 0.95 },
        impact: { kind: 'shatter', color: 0xffc2da, size: 0.8 },
      },
      b3: {
        muzzle: { color: 0xffd0a8 },
        beam: { width: 0.85, core: 0xfff0e0, edge: 0xff7a5c },
        impact: { kind: 'shatter', color: 0xffc2a0, size: 0.9 },
      },
      b4: {
        muzzle: { sprite: 'fx:burst', scale: 0.85, color: 0xe0f4ff },
        beam: { width: 0.8, core: 0xe8f4ff, edge: 0xb98cff },
        impact: { kind: 'shatter', color: 0xffffff, size: 1.1 },
        lights: { intensity: 1.2 },
      },
      b5: {
        muzzle: { sprite: 'fx:burst', scale: 1.4, color: GOLD },
        beam: { width: 1.15, core: 0xffffff, edge: 0x9ef0ff },
        impact: { kind: 'shatter', color: GOLD, size: 1.3 },
        lights: { intensity: 1.6 },
      },
      c3: {
        muzzle: { sprite: 'fx:fan', scale: 1.1, color: 0xffa0c8 },
        beam: { width: 1.05, edge: 0xff7ab0 },
        impact: { kind: 'ring', color: 0xff9ac0, size: 0.9 },
      },
      c4: {
        muzzle: { sprite: 'fx:fan', scale: 1.3, color: 0xe0b0ff },
        beam: { width: 1.15, edge: 0xc070ff },
        impact: { kind: 'ring', color: 0xd0a0ff, size: 1.1 },
        lights: { intensity: 1.25 },
      },
      c5: {
        muzzle: { sprite: 'fx:burst', scale: 1.4, color: 0xff4fd8 },
        beam: { core: 0xffffff, edge: 0xff4fd8, width: 1.35 },
        impact: { kind: 'shock', color: GOLD, size: 1.3 },
        lights: { intensity: 1.5 },
      },
    },
  },
  // ── Cryo Emitter (P7-60): icy pulses. A = deep cold (bigger frost, white), B = lances (shatter
  //    ribbons), C = mines (splash, crystal trails) ──
  'cryo-emitter': {
    base: {
      muzzle: { sprite: 'fx:ring', scale: 1.2, color: 0xbff8ff, ms: 160 },
      projectile: {
        scale: 1,
        spin: 0,
        trail: { kind: 'particle', color: 0xd6fbff, length: 14, width: 7, frame: 'crystal' },
      },
      impact: { kind: 'frost', color: 0x9ef0ff, size: 0.9 },
      beam: { core: 0xeaffff, edge: 0x9ef0ff, width: 1, jitter: 4 },
      lights: { intensity: 1 },
    },
    tiers: {
      a2: { impact: { size: 1 } },
      a3: {
        muzzle: { scale: 1.3, color: 0xd6fbff },
        impact: { kind: 'frost', color: 0xbff8ff, size: 1.1 },
        lights: { intensity: 1.2 },
      },
      a4: {
        muzzle: { scale: 1.45, color: 0xffffff, ms: 220 },
        impact: { kind: 'frost', color: 0xffffff, size: 1.3 },
        lights: { intensity: 1.3 },
      },
      a5: {
        muzzle: { sprite: 'fx:burst', scale: 1.6, color: GOLD, ms: 240 },
        impact: { kind: 'frost', color: 0xffffff, size: 1.6 },
        lights: { intensity: 1.6 },
      },
      b2: { impact: { kind: 'shatter', color: 0xbff8ff, size: 0.9 } },
      b3: {
        projectile: { trail: { kind: 'ribbon', color: 0x9ef0ff, length: 46, width: 6 } },
        impact: { kind: 'shatter', color: 0xbff8ff, size: 1.1 },
      },
      b4: {
        muzzle: { scale: 1.4, color: 0xd6fbff },
        projectile: {
          scale: 1.15,
          trail: { kind: 'ribbon', color: 0xd6fbff, length: 58, width: 7 },
        },
        impact: { kind: 'shatter', color: 0xffffff, size: 1.25 },
        lights: { intensity: 1.2 },
      },
      b5: {
        muzzle: { sprite: 'fx:burst', scale: 1.5, color: 0xd6fbff, ms: 200 },
        projectile: {
          scale: 1.4,
          tint: 0xe8ffff,
          trail: { kind: 'ribbon', color: GOLD, length: 74, width: 9 },
        },
        impact: { kind: 'shatter', color: 0xffffff, size: 1.6 },
        lights: { intensity: 1.6 },
      },
      c2: { projectile: { scale: 1.1 } },
      c3: {
        projectile: {
          trail: { kind: 'particle', color: 0x9ef0ff, length: 11, width: 8, frame: 'crystal' },
        },
        impact: { kind: 'splash', color: 0x9ef0ff, size: 1 },
      },
      c4: {
        muzzle: { sprite: 'fx:fan', scale: 1.1, color: 0xd6fbff },
        projectile: {
          scale: 1.15,
          trail: { kind: 'particle', color: 0xffffff, length: 9, width: 9, frame: 'crystal' },
        },
        impact: { kind: 'splash', color: 0xd6fbff, size: 1.25 },
        lights: { intensity: 1.2 },
      },
      c5: {
        muzzle: { sprite: 'fx:burst', scale: 1.4, color: GOLD },
        projectile: {
          scale: 1.3,
          trail: { kind: 'particle', color: GOLD, length: 8, width: 11, frame: 'glow' },
        },
        impact: { kind: 'splash', color: 0xffffff, size: 1.6 },
        lights: { intensity: 1.5 },
      },
    },
  },
  // ── Rail Sniper (P7-60): lime hitscan chain. A = power (fat beam, big shatter/splash),
  //    B = tempo (thin fast tracers, ring then gold shock), C = ricochet (mint, jittery, rings) ──
  'rail-sniper': {
    base: {
      muzzle: { sprite: 'fx:fan', scale: 1.1, color: 0xf0ffc0, ms: 80 },
      projectile: { scale: 1, spin: 0, trail: null },
      impact: { kind: 'spark', color: 0xe6ffa0, size: 1 },
      beam: { core: 0xfff1c4, edge: 0xc8ff4f, width: 1, jitter: 0 },
      lights: { intensity: 1 },
    },
    tiers: {
      a1: { beam: { width: 1.1 } },
      a2: { beam: { width: 1.15 }, impact: { kind: 'spark', color: 0xffffff, size: 1 } },
      a3: {
        muzzle: { scale: 1.3 },
        beam: { width: 1.35, core: 0xffffff },
        impact: { kind: 'shatter', color: 0xe6ffa0, size: 1.2 },
      },
      a4: {
        muzzle: { sprite: 'fx:burst', scale: 1.3, color: 0xffffff },
        beam: { width: 1.1, core: 0xffffff, edge: 0xf0ff90 },
        impact: { kind: 'shatter', color: 0xffffff, size: 1.55 },
        lights: { intensity: 1.3 },
      },
      a5: {
        muzzle: { sprite: 'fx:burst', scale: 1.8, color: GOLD, ms: 120 },
        beam: { core: 0xffffff, edge: GOLD, width: 2 },
        impact: { kind: 'splash', color: GOLD, size: 1.7 },
        lights: { intensity: 1.7 },
      },
      b2: { muzzle: { scale: 0.9, ms: 60 }, beam: { width: 0.85 } },
      b3: {
        muzzle: { scale: 0.9, ms: 60, color: 0xffe9a0 },
        beam: { width: 0.8, edge: 0xffe04f },
        impact: { kind: 'spark', color: 0xffe04f, size: 1 },
      },
      b4: {
        muzzle: { scale: 1, ms: 60 },
        beam: { width: 0.85, core: 0xffffff, edge: 0x9fff6f },
        impact: { kind: 'ring', color: 0xc8ff4f, size: 1 },
        lights: { intensity: 1.2 },
      },
      b5: {
        muzzle: { sprite: 'fx:burst', scale: 1.5, color: GOLD, ms: 90 },
        beam: { core: 0xffffff, edge: GOLD, width: 1.05 },
        impact: { kind: 'shock', color: GOLD, size: 1.2 },
        lights: { intensity: 1.6 },
      },
      c2: { impact: { kind: 'ring', color: 0xc8ff4f, size: 0.9 } },
      c3: {
        beam: { width: 1, edge: 0x9fff8f, jitter: 4 },
        impact: { kind: 'ring', color: 0xc8ff4f, size: 1.1 },
      },
      c4: {
        beam: { width: 1.05, edge: 0x5effc2, jitter: 8 },
        impact: { kind: 'shock', color: 0x5effc2, size: 1 },
        lights: { intensity: 1.2 },
      },
      c5: {
        muzzle: { sprite: 'fx:burst', scale: 1.5, color: GOLD },
        beam: { core: 0xffffff, edge: 0x5effc2, width: 1.25, jitter: 13 },
        impact: { kind: 'shock', color: GOLD, size: 1.35 },
        lights: { intensity: 1.6 },
      },
    },
  },
  // ── Scatter Node: yellow shard spray. A = nova rings, B = blades, C = frag ──
  'scatter-node': {
    base: {
      muzzle: { sprite: 'fx:fan', scale: 0.8, color: 0xffe9a0, ms: 70 },
      projectile: { scale: 1, spin: 0, trail: null },
      impact: { kind: 'spark', color: 0xffd54a, size: 0.8 },
      beam: { core: 0xfff4c0, edge: 0xffd54a, width: 1, jitter: 6 },
      lights: { intensity: 0.8 },
    },
    tiers: {
      a3: { impact: { kind: 'ring', color: 0xffe07a } },
      a4: {
        projectile: { spin: 6, trail: { kind: 'ribbon', color: 0xffd54a, length: 26, width: 6 } },
        impact: { kind: 'ring', color: 0xffe07a, size: 1.2 },
      },
      a5: {
        muzzle: { sprite: 'fx:burst', scale: 1.3, color: GOLD },
        impact: { kind: 'splash', color: GOLD, size: 1.2 },
        lights: { intensity: 1.3 },
      },
      b3: { projectile: { spin: 18 }, impact: { kind: 'shatter', color: 0xfff4c0 } },
      b5: {
        projectile: { spin: 24, trail: { kind: 'ribbon', color: 0xffb02e, length: 24, width: 5 } },
        impact: { kind: 'burn', color: 0xffb02e, size: 1 },
      },
      c3: { impact: { kind: 'shatter', color: 0xffd54a, size: 1 } },
      c5: { impact: { kind: 'splash', color: 0xffd54a, size: 1.3 }, lights: { intensity: 1.2 } },
    },
  },
  // ── Drone Bay: blue darts from the drones ──
  'drone-bay': {
    base: {
      muzzle: { sprite: 'fx:flash', scale: 0.6, color: 0xa8d0ff, ms: 60 },
      projectile: {
        scale: 1,
        spin: 0,
        trail: { kind: 'ribbon', color: 0x5ea8ff, length: 22, width: 4 },
      },
      impact: { kind: 'spark', color: 0xa8d0ff, size: 0.8 },
      beam: { core: 0xe0eeff, edge: 0x5ea8ff, width: 1, jitter: 4 },
      lights: { intensity: 0.8 },
    },
    tiers: {
      a3: { projectile: { trail: { kind: 'ribbon', color: 0x5ea8ff, length: 32, width: 5 } } },
      a5: {
        projectile: { trail: { kind: 'ribbon', color: GOLD, length: 36, width: 6 } },
        impact: { kind: 'shock', color: GOLD, size: 1 },
        lights: { intensity: 1.2 },
      },
      b3: {
        projectile: { trail: { kind: 'particle', color: 0xc8c0b0, length: 10, width: 9 } },
        impact: { kind: 'splash', color: 0xff9a5c, size: 0.8 },
      },
      b5: { impact: { kind: 'splash', color: GOLD, size: 1.2 }, lights: { intensity: 1.3 } },
      c3: { impact: { kind: 'ring', color: 0x5effc2, size: 0.9 } },
    },
  },
  // ── Missile Battery: orange rockets with smoke. A = bigger, B = shockwave, C = napalm ──
  'missile-battery': {
    base: {
      muzzle: { sprite: 'fx:burst', scale: 1, color: 0xffb47a, ms: 90 },
      projectile: {
        scale: 1,
        spin: 0,
        trail: { kind: 'particle', color: 0xc9c2b8, length: 9, width: 11, frame: 'smoke' },
      },
      impact: { kind: 'splash', color: 0xff7a3d, size: 1 },
      beam: { core: 0xffe0c0, edge: 0xff7a3d, width: 1, jitter: 6 },
      lights: { intensity: 1.1 },
    },
    tiers: {
      a3: { impact: { size: 1.2 }, lights: { intensity: 1.3 } },
      a4: { muzzle: { scale: 1.3 }, impact: { size: 1.45 } },
      a5: {
        muzzle: { scale: 1.6, color: GOLD },
        projectile: { scale: 1.2 },
        impact: { kind: 'splash', color: GOLD, size: 1.9 },
        lights: { intensity: 1.8 },
      },
      b3: { impact: { kind: 'shock', color: 0xffd0a0, size: 1.1 } },
      b5: { impact: { kind: 'ring', color: 0xffffff, size: 2 }, lights: { intensity: 1.6 } },
      c3: {
        projectile: {
          trail: { kind: 'particle', color: 0xffb02e, length: 9, width: 10, frame: 'flame' },
        },
        impact: { kind: 'burn', color: 0xff7a3d, size: 1.2 },
      },
      c5: { impact: { kind: 'burn', color: GOLD, size: 1.7 }, lights: { intensity: 1.6 } },
    },
  },
  // ── Arc Coil: violet chain lightning ──
  'arc-coil': {
    base: {
      muzzle: { sprite: 'fx:flash', scale: 0.9, color: 0xe0d0ff, ms: 80 },
      projectile: { scale: 1, spin: 0, trail: null },
      impact: { kind: 'shock', color: 0xb98cff, size: 0.8 },
      beam: { core: 0xf0e8ff, edge: 0xb98cff, width: 1, jitter: 9 },
      lights: { intensity: 1 },
    },
    tiers: {
      a3: { beam: { width: 1.2, jitter: 12 }, impact: { size: 1 } },
      a4: { beam: { width: 1.35 }, lights: { intensity: 1.3 } },
      a5: {
        beam: { core: 0xffffff, edge: GOLD, width: 1.6, jitter: 14 },
        impact: { kind: 'shock', color: GOLD, size: 1.4 },
        lights: { intensity: 1.6 },
      },
      b3: { beam: { edge: 0x4fd8ff }, impact: { color: 0x4fd8ff } },
      b5: { beam: { core: 0xffffff, edge: 0x5effc2 }, impact: { kind: 'ring', color: 0x5effc2 } },
      c3: { beam: { jitter: 6 }, impact: { kind: 'ring', color: 0xb98cff } },
      c5: {
        beam: { edge: 0x7d5cff, width: 1.3 },
        impact: { size: 1.3 },
        lights: { intensity: 1.4 },
      },
    },
  },
  // ── Inferno: flame cones. A = white flame / furnace, B = lance, C = napalm ──
  inferno: {
    base: {
      muzzle: { sprite: 'fx:fan', scale: 1, color: 0xffd080, ms: 110 },
      projectile: {
        scale: 1,
        spin: 0,
        trail: { kind: 'particle', color: 0xffb02e, length: 8, width: 11, frame: 'flame' },
      },
      impact: { kind: 'burn', color: 0xffb02e, size: 0.8 },
      beam: { core: 0xfff0c0, edge: 0xffb02e, width: 1, jitter: 4 },
      lights: { intensity: 1 },
    },
    tiers: {
      a3: { muzzle: { color: 0xffffff }, impact: { color: 0xfff0c0, size: 1 } },
      a5: {
        muzzle: { sprite: 'fx:burst', scale: 1.5, color: GOLD },
        impact: { kind: 'burn', color: GOLD, size: 1.4 },
        lights: { intensity: 1.6 },
      },
      b3: { impact: { kind: 'splash', color: 0xff7a3d, size: 0.9 } },
      b5: { impact: { kind: 'splash', color: GOLD, size: 1.4 }, lights: { intensity: 1.5 } },
      c3: { impact: { kind: 'burn', color: 0xff7a3d, size: 1.1 } },
      c5: { impact: { kind: 'burn', color: 0xff4f2e, size: 1.5 }, lights: { intensity: 1.4 } },
    },
  },
  // ── Gravity Well: indigo pulls. No projectile; impacts on its pops ──
  'gravity-well': {
    base: {
      muzzle: { sprite: 'fx:ring', scale: 1.4, color: 0xa890ff, ms: 220 },
      projectile: { scale: 1, spin: 0, trail: null },
      impact: { kind: 'ring', color: 0x7d5cff, size: 0.8 },
      beam: { core: 0xe0d8ff, edge: 0x7d5cff, width: 1, jitter: 6 },
      lights: { intensity: 1 },
    },
    tiers: {
      a5: { impact: { kind: 'shock', color: GOLD, size: 1.3 }, lights: { intensity: 1.5 } },
      b3: { impact: { kind: 'shatter', color: 0xc8b8ff } },
      b5: { impact: { kind: 'splash', color: 0x7d5cff, size: 1.5 }, lights: { intensity: 1.5 } },
      c3: { impact: { kind: 'splash', color: 0x5ea8ff, size: 0.9 } },
      c5: { impact: { kind: 'splash', color: 0x9ef0ff, size: 1.3 } },
    },
  },
  // ── Radar Array: support; its strikes use the mint accent ──
  radar: {
    base: {
      muzzle: { sprite: 'fx:ring', scale: 1, color: 0x5effc2, ms: 200 },
      projectile: { scale: 1, spin: 0, trail: null },
      impact: { kind: 'ring', color: 0x5effc2, size: 0.8 },
      beam: { core: 0xe0fff4, edge: 0x5effc2, width: 1, jitter: 4 },
      lights: { intensity: 0.8 },
    },
    tiers: {
      c3: { impact: { kind: 'shock', color: 0x5effc2 } },
    },
  },
  // ── Ore Extractor: economy; Blasting path hits with gold rock ──
  'ore-extractor': {
    base: {
      muzzle: { sprite: 'fx:burst', scale: 0.9, color: 0xffcf6b, ms: 90 },
      projectile: {
        scale: 1,
        spin: 10,
        trail: { kind: 'particle', color: 0xb29a78, length: 12, width: 8 },
      },
      impact: { kind: 'shatter', color: 0xffcf6b, size: 1 },
      beam: { core: 0xfff0c8, edge: 0xffcf6b, width: 1, jitter: 4 },
      lights: { intensity: 0.9 },
    },
    tiers: {
      c3: { impact: { kind: 'splash', color: 0xffcf6b, size: 1.2 } },
      c5: { impact: { kind: 'splash', color: GOLD, size: 1.7 }, lights: { intensity: 1.5 } },
    },
  },
};

/** The validated table (zod at load: a bad row fails fast, in dev and in the unit test). */
export const TOWER_FX: Readonly<TowerFxTable> = Object.freeze(TowerFxTableSchema.parse(RAW));

/**
 * Impact look by damage type for towers and heroes WITHOUT a row (and the default of new rows):
 * kinetic sparks, blast explosions, cryo frost, energy shocks.
 */
export const DAMAGE_IMPACT: Readonly<Record<string, FxEntry['impact']['kind']>> = {
  kinetic: 'spark',
  blast: 'splash',
  cryo: 'frost',
  energy: 'shock',
};

/** Per-map ground colour for the placement dust ring (map id → 0xRRGGBB). */
export const MAP_DUST: Readonly<Record<string, number>> = {
  'verdant-hollow': 0x9fae6e,
  'cinder-rift': 0x8a6a5a,
  'crystal-caverns': 0x9a8ec4,
  'dustfall-mine': 0xd2b48c,
  'orbit-nine': 0xa8b4c8,
  'rimeholm-colony': 0xdfe9f2,
  'tidewater-docks': 0xb8b0a0,
};
export const DEFAULT_DUST = 0xc8b898;
