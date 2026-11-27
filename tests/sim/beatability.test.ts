/** Headless beatability of Phase 1 content (P1-08): Dustfall Mine, Medium, Pulse Turret only. */
import { describe, expect, it } from 'vitest';
import type { Command } from '@sim/commands';
import type { World } from '@sim/world';
import { exec } from './helpers';
import { playRounds, printTable, spamPulse, SPOTS, standardWorld } from './standard-harness';

/** One tower, then greedily buy upgrades (A1, A2, B1, B2) with whatever cash is on hand. */
function singleTowerBot(): (w: World, round: number) => Command[] {
  const queue: { path: 0 | 1 }[] = [{ path: 0 }, { path: 0 }, { path: 1 }, { path: 1 }];
  return (w, round) => {
    if (round === 1)
      return [{ type: 'placeTower', towerType: 'pulse-turret', x: SPOTS[0].x, y: SPOTS[0].y }];
    const cmds: Command[] = [];
    // check() sees current state only, so buy at most what check accepts one per round-gap pass.
    while (queue.length > 0) {
      const next = queue[0]!;
      const cmd: Command = { type: 'upgradeTower', towerId: 1, path: next.path };
      if (!w.check(cmd).ok) break;
      cmds.push(cmd);
      queue.shift();
      break; // one upgrade per round keeps check() honest about remaining cash
    }
    return cmds;
  };
}

function spamBot(): (w: World, round: number) => Command[] {
  const used = new Set<string>();
  return (w) => spamPulse(w, used);
}

describe('beatability (Dustfall Mine, Medium)', () => {
  it('(a) one Pulse Turret plus upgrades survives rounds 1-5', () => {
    const w = standardWorld();
    const res = playRounds(w, 5, singleTowerBot());
    printTable('One Pulse Turret + greedy upgrades', res.rows);
    expect(res.lost).toBe(false);
    expect(res.rows).toHaveLength(5);
    expect(res.lives).toBeGreaterThan(0);
  });

  it('(b) spamming Pulse Turrets with all cash never loses rounds 1-10', () => {
    const w = standardWorld();
    const res = playRounds(w, 10, spamBot());
    printTable('Spam Pulse with all cash', res.rows);
    expect(res.lost).toBe(false);
    expect(res.rows).toHaveLength(10);
    expect(res.lives).toBeGreaterThan(0);
  });

  it('(c) the same script gives the same cash, lives and pops twice', () => {
    const run = () => {
      const w = standardWorld();
      const r = playRounds(w, 10, spamBot());
      return { cash: r.cash, lives: r.lives, pops: r.pops, hash: r.hash };
    };
    expect(run()).toEqual(run());
  });

  it('placement used by the bots is accepted by the sim (no silent rejections)', () => {
    const w = standardWorld();
    const rejected: string[] = [];
    w.events.on('commandResult', (e) => {
      if (!e.ok) rejected.push(String(e.reason));
    });
    for (const cmd of spamPulse(w, new Set())) exec(w, cmd);
    expect(rejected).toEqual([]);
  });
});
