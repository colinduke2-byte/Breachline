/** Shared headless harness for Phase 1 standard-content beatability tests (P1-08). */
import { loadContent } from '@data/validate';
import { pulseTurret, standardContent } from '@data/standard';
import type { Command } from '@sim/commands';
import { hashString } from '@sim/content';
import { createWorld, type World } from '@sim/world';

export const copyJson = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function standardWorld(seed = 2026): World {
  const c = loadContent(copyJson(standardContent), { partial: true });
  return createWorld({ content: c, mapId: 'dustfall-mine', difficultyId: 'medium' }, seed);
}

/** Valid Pulse Turret spots on Dustfall Mine, each between two serpentine rows near a bend. */
export const SPOTS = [
  { x: 1000, y: 265 },
  { x: 300, y: 495 },
  { x: 1000, y: 705 },
] as const;

export interface RoundRow {
  round: number;
  leaks: number;
  cash: number;
  lives: number;
}

export interface RunResult {
  rows: RoundRow[];
  cash: number;
  lives: number;
  pops: number;
  lost: boolean;
  hash: string;
}

/** Plays rounds 1..rounds; `before(w, round)` issues build-phase commands. Stops early on loss. */
export function playRounds(
  w: World,
  rounds: number,
  before: (w: World, round: number) => Command[],
): RunResult {
  let pops = 0;
  let leaks = 0;
  w.events.on('layerPopped', () => pops++);
  w.events.on('unitLeaked', (e) => (leaks += e.livesLost));
  const rows: RoundRow[] = [];
  let lost = false;
  for (let r = 1; r <= rounds; r++) {
    for (const cmd of before(w, r)) w.enqueue(cmd);
    w.enqueue({ type: 'startRound' });
    w.tick();
    leaks = 0;
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 180) w.tick();
    rows.push({ round: r, leaks, cash: w.state.cash, lives: w.state.lives });
    if (w.state.phase === 'lost') {
      lost = true;
      break;
    }
  }
  return {
    rows,
    cash: w.state.cash,
    lives: w.state.lives,
    pops,
    lost,
    hash: hashString(JSON.stringify(w.snapshot())),
  };
}

export function printTable(title: string, rows: RoundRow[]): void {
  const lines = rows.map(
    (r) =>
      `${String(r.round).padStart(5)} ${String(r.leaks).padStart(6)} ${String(r.cash).padStart(6)} ${String(r.lives).padStart(6)}`,
  );
  console.info(`${title}\nround  leaks   cash  lives\n${lines.join('\n')}`);
}

/** Deterministic candidate spots: the hand-picked ones first, then a grid scan (50 px step). */
export function candidateSpots(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [...SPOTS];
  for (let y = 60; y < 900; y += 50) for (let x = 60; x < 1240; x += 50) out.push({ x, y });
  return out;
}

/** Place as many Pulse Turrets as cash allows on valid, unused spots. */
export function spamPulse(w: World, used: Set<string>): Command[] {
  const cmds: Command[] = [];
  const cost = pulseTurret.cost;
  let cash = w.state.cash;
  for (const p of candidateSpots()) {
    if (cash < cost) break;
    const key = `${p.x},${p.y}`;
    if (used.has(key)) continue;
    const cmd: Command = { type: 'placeTower', towerType: 'pulse-turret', x: p.x, y: p.y };
    if (!w.check(cmd).ok) continue;
    used.add(key);
    cmds.push(cmd);
    cash -= cost;
    // Commands apply next tick; a later candidate overlapping this one is rejected by the sim,
    // which is fine (cash is only spent on success), but keep neighbours apart ourselves.
    for (const q of candidateSpots())
      if (Math.abs(q.x - p.x) < 40 && Math.abs(q.y - p.y) < 40) used.add(`${q.x},${q.y}`);
  }
  return cmds;
}
