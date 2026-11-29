/**
 * Bot registry (P4-01). Order = report column order. `generalist.ts` is the reference bot to copy.
 */
import type { BotDef } from '../types';
import { arcCryo } from './arc-cryo';
import { bulwark } from './bulwark';
import { droneAir } from './drone-air';
import { ecoRush } from './eco-rush';
import { furnace } from './furnace';
import { generalist } from './generalist';
import { laserBoss } from './laser-boss';
import { missileSniper } from './missile-sniper';
import { napalm } from './napalm';
import { naive } from './naive';
import { pulseSpam } from './pulse-spam';
import { scatter } from './scatter';
import { spotter } from './spotter';
import { uplink } from './uplink';

export const BOTS: readonly BotDef[] = [
  generalist,
  pulseSpam,
  missileSniper,
  ecoRush,
  arcCryo,
  laserBoss,
  droneAir,
  naive,
  scatter,
  bulwark,
  // P5-60: Wave 5 towers
  furnace,
  spotter,
  // P6-60: path C builds
  uplink,
  napalm,
];

export function botById(id: string): BotDef {
  const b = BOTS.find((x) => x.id === id);
  if (!b) throw new Error(`unknown bot "${id}" (known: ${BOTS.map((x) => x.id).join(', ')})`);
  return b;
}
