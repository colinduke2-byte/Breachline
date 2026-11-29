/**
 * G6-fix-t5 (G6 F3): headless harness for T5 SQUAD guardrails. A squad is a list of towers with
 * fixed builds, placed on the Dustfall Mine spots that see the most lane (each tower greedily
 * takes the best free spot for its own range, in list order), upgraded with infinite cash, then
 * played from a late Hard round with no further purchases. Every ready ability fires every 30
 * ticks (as the balance bots do); point abilities aim at the unit furthest along its lane.
 *
 * `squadCost` is the list price (Hard multiplier and rounding applied) of the whole squad, so a
 * test can pin "a realistic budget" next to the outcome.
 *
 * Used by tests/sim/g6-squad-t5.test.ts. Allocation is fine here (test code, not the sim).
 */
import { standardContent } from '@data/standard';
import { loadContent } from '@data/validate';
import type { Command } from '@sim/commands';
import { priceOf } from '@sim/economy';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';
import { placeAt } from './combat-helpers';
import { exec } from './helpers';
import { candidateSpots, copyJson } from './standard-harness';

export const SQUAD_MAP = 'dustfall-mine';

/** One squad member: tower id and its [A, B, C] target tiers. */
export interface Member {
  tower: string;
  tiers: readonly [number, number, number];
}

export interface SquadResult {
  /** Last round played. */
  last: number;
  lost: boolean;
  /** Lives at the end, and at the start of `from`. */
  lives: number;
  startLives: number;
  /** Lives lost over the rounds played. */
  leaked: number;
  /** List price of the squad on Hard (towers + upgrades). */
  cost: number;
  /** Upgrade commands the sim rejected (reason), e.g. a second T5 of one type. */
  rejected: string[];
}

/** Fire every ready ability; point abilities aim at the unit furthest along its lane. */
export function useAbilities(w: World): void {
  const u = w.units;
  if (u.count === 0) return;
  for (const t of w.towerList()) {
    const ab = t.loadout.abilities;
    for (let i = 0; i < ab.length; i++) {
      if ((t.state.abilityCooldowns[i] ?? 0) > 0) continue;
      let cmd: Command = { type: 'useAbility', towerId: t.state.id, abilityId: ab[i]!.id };
      let res = w.check(cmd);
      if (!res.ok && res.reason === 'targetRequired') {
        let far = -1;
        let at = -1;
        for (let k = 0; k < u.count; k++)
          if (u.alive[k] && u.distance[k]! > far) {
            far = u.distance[k]!;
            at = k;
          }
        if (at < 0) continue;
        cmd = { ...cmd, x: u.x[at]!, y: u.y[at]! };
        res = w.check(cmd);
        // a point-scope tower buff aims at another tower
        if (!res.ok && res.reason === 'targetRequired') {
          const other = w.towerList().find((o) => o.state.id !== t.state.id);
          if (!other) continue;
          cmd = { ...cmd, x: other.state.x, y: other.state.y };
          res = w.check(cmd);
        }
      }
      if (res.ok) w.enqueue(cmd);
    }
  }
}

/** Lane path samples 10 px apart (all lanes of the map). */
function laneSamples(w: World): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const lane of w.content.map.lanes)
    for (let i = 0; i + 1 < lane.points.length; i++) {
      const [ax, ay] = lane.points[i]!;
      const [bx, by] = lane.points[i + 1]!;
      const n = Math.max(1, Math.floor(Math.hypot(bx - ax, by - ay) / 10));
      for (let k = 0; k < n; k++)
        out.push({ x: ax + ((bx - ax) * k) / n, y: ay + ((by - ay) * k) / n });
    }
  return out;
}

/**
 * Plays `squad` on Hard from round `from` to `to` (inclusive) or until it loses. `sandbox` runs
 * the same match in sandbox mode (the one-T5-per-type rule does not apply there).
 */
export function playSquad(
  squad: readonly Member[],
  from: number,
  to: number,
  opts: { sandbox?: boolean; map?: string } = {},
): SquadResult {
  const content = loadContent(copyJson(standardContent), { partial: true });
  const mapId = opts.map ?? SQUAD_MAP;
  const w = createWorld(
    {
      content,
      mapId,
      difficultyId: 'hard',
      rules: { infiniteCash: true },
      ...(opts.sandbox ? { mode: 'sandbox' as const } : {}),
    },
    2026,
  );
  const samples = laneSamples(w);
  const spots = candidateSpots();
  const diff = w.content.difficulty;
  const price = (c: number): number => priceOf(c, diff.priceMultiplier, w.content.rules);
  let cost = 0;
  const rejected: string[] = [];
  for (const m of squad) {
    const def = content.towers.find((t) => t.id === m.tower)!;
    const reach = Math.min(def.base.range, 600);
    const best = spots
      .filter((p) => w.check({ type: 'placeTower', towerType: m.tower, x: p.x, y: p.y }).ok)
      .map((p) => ({
        ...p,
        c: samples.filter((s) => Math.hypot(s.x - p.x, s.y - p.y) <= reach).length,
      }))
      .sort((a, b) => b.c - a.c || a.y - b.y || a.x - b.x)[0];
    if (!best) throw new Error(`no spot for ${m.tower}`);
    const id = placeAt(w, m.tower, best.x, best.y);
    cost += price(def.cost);
    // largest path first, so the crosspath rule never blocks the build
    const order = ([0, 1, 2] as (0 | 1 | 2)[]).sort((a, b) => m.tiers[b]! - m.tiers[a]! || a - b);
    for (const path of order)
      for (let i = 0; i < m.tiers[path]!; i++) {
        const tier = def.paths[path]!.tiers[i]!;
        const r = exec(w, { type: 'upgradeTower', towerId: id, path });
        if (r.ok) cost += price(tier.cost);
        else rejected.push(`${m.tower} ${m.tiers.join('-')}: ${r.reason}`);
      }
  }
  internals(w).state.round = from - 1;
  const startLives = w.state.lives;
  let last = from - 1;
  for (let r = from; r <= to && w.state.phase !== 'lost'; r++) {
    w.enqueue({ type: 'startRound' });
    w.tick();
    let guard = 0;
    while (w.state.phase === 'round' && guard++ < 60 * 400) {
      if (guard % 30 === 0) useAbilities(w);
      w.tick();
    }
    last = r;
  }
  return {
    last,
    lost: w.state.phase === 'lost',
    lives: w.state.lives,
    startLives,
    leaked: startLives - w.state.lives,
    cost,
    rejected,
  };
}
