/**
 * Buy policy engine shared by every bot (P4-01). A bot is DATA (a `BotDef`: build order + repeat
 * block, see types.ts); this file turns it into commands.
 *
 * Build phase (`BotRunner.build`):
 *   1. collect every economy tower (pickups / vault)
 *   2. pick the next unmet goal: unmet `due` goals whose deadline is within DUE_LEAD rounds go
 *      first, then `goals` in order, then the `repeat` block scaled by k = 1, 2, 3, ...
 *   3. take ONE action for it (buy a copy via the planner, or the next upgrade of the first copy
 *      that is short), apply it immediately with one build-phase tick (build ticks advance no match
 *      timer, so this is free), and go back to 2
 *   4. stop when the next action is unaffordable: the bot saves up for it (strict build order)
 * A goal the sim rejects for a structural reason (path rule, max tier, locked) is dropped and
 * noted, so a bad bot definition never deadlocks a run.
 *
 * Round phase (`BotRunner.abilities`, every ABILITY_EVERY ticks): use every ready ability while
 * units are on the map; point abilities aim at the boss with the most HP, else the unit furthest
 * along its lane.
 *
 * Every bot plays with everything unlocked (no tower-XP gating); the report says so.
 */
import type { HeroDef, TowerDef } from '@data/schemas';
import type { Command } from '@sim/commands';
import { isLegalTiers, pathShape } from '@data/patch';
import { priceOf } from '@sim/economy';
import type { World } from '@sim/world';
import { placementOpts, type Planner } from './planner';
import type { BotDef, Goal } from './types';

/** A due goal jumps the queue this many rounds before its deadline. */
export const DUE_LEAD = 5;
/** Round-phase ability check interval, ticks. */
export const ABILITY_EVERY = 30;
/**
 * P6-60: share of each build phase's income a bot banks while its next goal is a T5 ultimate
 * (a `minRound` goal) it cannot afford yet; the rest keeps buying the goals and repeat block
 * after it. Nothing is banked after a round that leaked (the whole purse defends).
 */
export const ULTIMATE_SAVE_SHARE = 0.5;
/** Safety cap on actions per build phase. */
const MAX_ACTIONS = 200;
/** Safety cap on the repeat multiplier. */
const MAX_REPEAT = 40;

type Action =
  | { kind: 'buy'; tower: string }
  | { kind: 'upgrade'; towerId: number; path: 0 | 1 | 2 } // P6-00: path C
  | { kind: 'hero' }
  | { kind: 'illegal' } // P6-60: the target itself breaks the crosspath rule (e.g. 3/3)
  | { kind: 'none' };

export class BotRunner {
  readonly milestones: Record<string, number> = {};
  readonly notes: string[] = [];
  private readonly dropped = new Set<Goal>();
  private readonly towerDefs: ReadonlyMap<string, TowerDef>;
  private readonly heroDef: HeroDef | null;
  private repeatK = 1;
  /** P6-60: a unit leaked since the last build phase (set by the `unitLeaked` listener). */
  private leakedSinceBuild = false;
  /** P6-60: the last round leaked: nothing is banked for an ultimate this build phase. */
  private leaking = false;
  /** P6-60: cash set aside for the pending ultimate (see ULTIMATE_SAVE_SHARE). */
  private bank = 0;
  /** P6-60: cash at the end of the last build phase (-1 before the first), for income. */
  private cashAfterBuild = -1;
  /** Towers the match lets the bot place (challenge rules), null = no restriction. */
  private readonly usable: ReadonlySet<string> | null;
  /** Repeat block actually used: the bot's own, or a generic one over the usable towers. */
  private readonly repeatBlock: Goal[];

  constructor(
    private readonly world: World,
    readonly bot: BotDef,
    readonly hero: string | null,
    readonly planner: Planner,
  ) {
    const m = new Map<string, TowerDef>();
    for (const [id, t] of world.content.towers) m.set(id, t.def);
    this.towerDefs = m;
    this.heroDef = hero ? (world.content.heroes.get(hero) ?? null) : null;
    for (const g of [...bot.goals, ...bot.repeat]) if (g.tag) this.milestones[g.tag] = 0;
    world.events.on('unitLeaked', () => (this.leakedSinceBuild = true)); // P6-60
    // P4-24: challenge rules (Restricted Arsenal allow-list, Austerity banned categories)
    const allowed = world.state.allowedTowers;
    const banned = world.ruleMods.bannedCategories;
    if (!allowed && banned.length === 0) {
      this.usable = null;
      this.repeatBlock = bot.repeat;
    } else {
      const ok = new Set<string>();
      for (const [id, d] of m)
        if ((!allowed || allowed.includes(id)) && !banned.includes(d.category)) ok.add(id);
      this.usable = ok;
      const allKept = bot.repeat.every((g) => this.available(g));
      this.repeatBlock = allKept ? bot.repeat : this.fallbackRepeat(ok, m);
    }
  }

  /** P6-60: a `minRound` goal (a T5 ultimate). */
  private ultimate(g: Goal): boolean {
    return g.kind === 'have' && g.minRound !== undefined;
  }

  /** P6-60: an ultimate is skipped, not dropped, before its `minRound`. */
  private waiting(g: Goal, round: number): boolean {
    return g.kind === 'have' && g.minRound !== undefined && round < g.minRound;
  }

  /** False when a challenge rule makes the goal's tower unplaceable. */
  private available(g: Goal): boolean {
    return g.kind !== 'have' || !this.usable || this.usable.has(g.tower);
  }

  /** Generic repeat block for a restricted tower set: every non-economy tower, rate path then both. */
  private fallbackRepeat(ok: ReadonlySet<string>, defs: ReadonlyMap<string, TowerDef>): Goal[] {
    const out: Goal[] = [];
    for (const id of ok) {
      if (defs.get(id)?.category === 'economy') continue;
      out.push({ kind: 'have', tower: id, count: 1, tiers: [2, 0] });
    }
    for (const id of ok) {
      if (defs.get(id)?.category === 'economy') continue;
      out.push({ kind: 'have', tower: id, count: 1, tiers: [3, 2] });
    }
    return out;
  }

  private price(cost: number): number {
    const c = this.world.content;
    return priceOf(cost, c.difficulty.priceMultiplier, c.rules);
  }

  /** Own towers of a type, purchase order (ascending id). Heroes excluded. */
  private copies(type: string): { id: number; tiers: readonly number[] }[] {
    const out: { id: number; tiers: readonly number[] }[] = []; // P6-00: 2 or 3 paths
    for (const t of this.world.towerList())
      if (!t.state.hero && t.state.type === type) out.push({ id: t.state.id, tiers: t.tiers });
    return out;
  }

  private scaled(g: Goal, k: number): Goal {
    return g.kind === 'have' ? { ...g, count: g.count * k } : g;
  }

  /**
   * P6-60: the copies a `have` goal is about. Walk the copies in purchase order from index `from`
   * and take the first `count` that can still legally reach the target (max of their tiers and the
   * target obeys the crosspath rule). A copy built on another path (a 0-2-3 Napalm Missile among
   * 2-2-0 Missiles) is skipped, not upgraded into a rejection, so the goal buys a fresh copy
   * instead. For builds where every copy is compatible (all 2×4 bots before P6-60) this is the old
   * "copies from .. from + count - 1".
   */
  private window(g: Goal & { kind: 'have' }): {
    picked: { id: number; tiers: readonly number[] }[];
    want: readonly number[];
    legal: boolean;
  } {
    const own = this.copies(g.tower);
    const def = this.towerDefs.get(g.tower);
    const shape = def ? pathShape(def) : [4, 4];
    const want: number[] = shape.map((_, p) => g.tiers?.[p] ?? 0);
    const picked: { id: number; tiers: readonly number[] }[] = [];
    for (let i = g.from ?? 0; i < own.length && picked.length < g.count; i++) {
      const t = own[i]!.tiers;
      const top = want.map((w, p) => Math.max(w, t[p] ?? 0));
      if (isLegalTiers(top, shape)) picked.push(own[i]!);
    }
    return { picked, want, legal: isLegalTiers(want, shape) };
  }

  /** True if the goal is satisfied right now. */
  met(g: Goal): boolean {
    if (g.kind === 'hero') return !this.heroDef || this.world.state.heroPlaced;
    const { picked, want } = this.window(g);
    if (picked.length < g.count) return false;
    for (const c of picked)
      for (let p = 0; p < want.length; p++) if ((c.tiers[p] ?? 0) < want[p]!) return false;
    return true;
  }

  /** The next action for an unmet goal. */
  private actionFor(g: Goal): Action {
    if (g.kind === 'hero') return { kind: 'hero' };
    const { picked, want, legal } = this.window(g);
    if (!legal) return { kind: 'illegal' };
    if (picked.length < g.count) return { kind: 'buy', tower: g.tower };
    // Larger target path first (ties: earlier path), so 4/2 and 5-2-0 builds never hit the
    // crosspath wall. P6-00: any path count (2×4 order is unchanged: [1, 0] iff B > A).
    const order = upgradeOrder(want);
    for (const c of picked)
      for (const p of order)
        if ((c.tiers[p] ?? 0) < want[p]!) return { kind: 'upgrade', towerId: c.id, path: p };
    return { kind: 'none' };
  }

  /** Next unmet goal for `round`, or null when everything (incl. MAX_REPEAT repeats) is done. */
  private nextGoal(round: number, skipUltimates = false): Goal | null {
    const live = (g: Goal): boolean =>
      !this.dropped.has(g) &&
      this.available(g) &&
      !this.waiting(g, round) &&
      !(skipUltimates && this.ultimate(g)) &&
      !this.met(g);
    for (const g of this.bot.goals)
      if (g.due !== undefined && round >= g.due - DUE_LEAD && live(g)) return g;
    for (const g of this.bot.goals) if (live(g)) return g;
    if (this.repeatBlock.length === 0) return null;
    while (this.repeatK <= MAX_REPEAT) {
      for (const base of this.repeatBlock) {
        if (this.dropped.has(base)) continue;
        const g = this.scaled(base, this.repeatK);
        if (!this.met(g)) return Object.assign(g, { base });
      }
      this.repeatK++;
    }
    return null;
  }

  private drop(g: Goal, why: string, round: number): void {
    const base = (g as Goal & { base?: Goal }).base ?? g;
    this.dropped.add(base);
    const label =
      g.kind === 'hero'
        ? 'hero'
        : `${g.tower} x${g.count}${g.from ? ` from #${g.from}` : ''} ${(g.tiers ?? [0, 0]).join('/')}`;
    this.notes.push(`r${round}: dropped goal ${label} (${why})`);
  }

  /** Apply one command now (one build-phase tick). Returns the sim's verdict. */
  private apply(cmd: Command): boolean {
    const res = this.world.check(cmd);
    if (!res.ok) return false;
    this.world.enqueue(cmd);
    this.world.tick();
    return true;
  }

  private recordMilestones(round: number): void {
    for (const g of [...this.bot.goals, ...this.bot.repeat])
      if (g.tag && this.milestones[g.tag] === 0 && this.met(g)) this.milestones[g.tag] = round;
  }

  /** One build phase before `round` starts. Mutates the world (applies commands + build ticks). */
  build(round: number): void {
    this.leaking = this.leakedSinceBuild;
    this.leakedSinceBuild = false;
    for (const t of this.world.towerList())
      if (!t.state.hero && this.towerDefs.get(t.state.type)?.category === 'economy')
        this.apply({ type: 'collectTower', towerId: t.state.id });

    // P6-60: bank part of the income while the next goal is an ultimate (see ULTIMATE_SAVE_SHARE)
    const cash0 = this.world.state.cash;
    const income = this.cashAfterBuild < 0 ? 0 : Math.max(0, cash0 - this.cashAfterBuild);
    const first = this.nextGoal(round);
    if (!first || !this.ultimate(first)) this.bank = 0;
    else if (!this.reachable(first, round, income))
      this.bank = 0; // G6: no saving in vain
    else if (!this.leaking) this.bank += income * ULTIMATE_SAVE_SHARE;
    this.bank = Math.min(this.bank, cash0);

    for (let n = 0; n < MAX_ACTIONS; n++) {
      const g = this.nextGoal(round);
      if (!g) break;
      const a = this.actionFor(g);
      const before = this.world.state.cash;
      if (this.act(g, a, round, 0)) {
        if (this.ultimate(g)) this.bank = Math.max(0, this.bank - (before - this.world.state.cash));
        continue;
      }
      if (!this.ultimate(g)) break;
      // The ultimate is unaffordable: spend what is above the bank on the queue after it.
      const reserve = this.leaking ? 0 : this.bank;
      for (; n < MAX_ACTIONS; n++) {
        const g2 = this.nextGoal(round, true);
        if (!g2 || !this.act(g2, this.actionFor(g2), round, reserve)) break;
      }
      break;
    }
    this.cashAfterBuild = this.world.state.cash;
    this.recordMilestones(round);
  }

  // G6 begin
  /**
   * G6-fix-t5: can the bot still afford the ultimate `g` before the match's final round if it
   * keeps banking `ULTIMATE_SAVE_SHARE` of this round's income? A player does not save for an
   * ultimate they cannot reach; a bot that did ended Medium r60 holding $7-12k unspent.
   */
  private reachable(g: Goal, round: number, income: number): boolean {
    const left = this.world.content.difficulty.finalRound - round;
    if (left < 0) return true; // freeplay: no end to save against
    return this.bank + income * ULTIMATE_SAVE_SHARE * (left + 1) >= this.goalCost(g);
  }

  /** G6-fix-t5: cash still needed for a `have` goal (copies to buy + tiers to upgrade). */
  private goalCost(g: Goal): number {
    if (g.kind !== 'have') return 0;
    const def = this.towerDefs.get(g.tower);
    if (!def) return 0;
    const { picked, want } = this.window(g);
    let cost = 0;
    const tiersCost = (from: readonly number[]): number => {
      let c = 0;
      for (let p = 0; p < want.length; p++)
        for (let t = from[p] ?? 0; t < want[p]!; t++) c += this.price(def.paths[p]!.tiers[t]!.cost);
      return c;
    };
    for (const c of picked) cost += tiersCost(c.tiers);
    for (let i = picked.length; i < g.count; i++) cost += this.price(def.cost) + tiersCost([]);
    return cost;
  }
  // G6 end

  /** P6-60: the bot's price for an action (what the sim's affordability check uses). */
  private actionPrice(a: Action): number {
    switch (a.kind) {
      case 'none':
      case 'illegal':
        return 0;
      case 'hero':
        return this.heroDef ? this.price(this.heroDef.cost) : 0;
      case 'buy': {
        const def = this.towerDefs.get(a.tower);
        return def ? this.price(def.cost) : 0;
      }
      case 'upgrade': {
        const t = this.world.towerList().find((x) => x.state.id === a.towerId);
        const def = t ? this.towerDefs.get(t.state.type) : undefined;
        const tier = def?.paths[a.path]?.tiers[t!.tiers[a.path] ?? 0];
        return tier ? this.price(tier.cost) : 0;
      }
    }
  }

  /**
   * Returns true to keep going, false to stop (saving up). P6-60: `reserve` is cash the action
   * may not touch (the ultimate's bank).
   */
  private act(g: Goal, a: Action, round: number, reserve: number): boolean {
    if (reserve > 0 && this.world.state.cash - reserve < this.actionPrice(a)) return false;
    const cash = this.world.state.cash;
    switch (a.kind) {
      case 'none':
        return true;
      case 'illegal':
        this.drop(g, 'pathCapped', round);
        return true;
      case 'hero': {
        const h = this.heroDef!;
        if (cash < this.price(h.cost)) return false;
        const opts = placementOpts(h, false);
        const spot = this.planner.pick(h, opts, (x, y) => ({
          type: 'placeHero',
          heroType: h.id,
          x,
          y,
        }));
        if (!spot || !this.apply({ type: 'placeHero', heroType: h.id, x: spot.x, y: spot.y })) {
          this.drop(g, spot ? 'rejected' : 'no valid spot', round);
          return true;
        }
        this.planner.record(h, spot, opts);
        return true;
      }
      case 'buy': {
        const def = this.towerDefs.get(a.tower);
        if (!def) {
          this.drop(g, 'unknown tower', round);
          return true;
        }
        if (cash < this.price(def.cost)) return false;
        const opts = placementOpts(def, true);
        if (g.kind === 'have' && g.support) opts.support = true; // P6-60: aura builds
        const cmdFor = (x: number, y: number): Command => ({
          type: 'placeTower',
          towerType: def.id,
          x,
          y,
        });
        const spot = this.planner.pick(def, opts, cmdFor);
        if (!spot || !this.apply(cmdFor(spot.x, spot.y))) {
          this.drop(g, spot ? 'rejected' : 'no valid spot', round);
          return true;
        }
        this.planner.record(def, spot, opts);
        return true;
      }
      case 'upgrade': {
        const cmd: Command = { type: 'upgradeTower', towerId: a.towerId, path: a.path };
        const res = this.world.check(cmd);
        if (!res.ok) {
          if (res.reason === 'insufficientCash') return false;
          this.drop(g, res.reason, round);
          return true;
        }
        this.apply(cmd);
        return true;
      }
    }
  }

  /** Round phase: fire every ready ability (call every ABILITY_EVERY ticks). Returns uses. */
  abilities(onUse: (abilityId: string) => void): void {
    const u = this.world.units;
    if (u.count === 0) return;
    for (const t of this.world.towerList()) {
      const abil = t.loadout.abilities;
      for (let i = 0; i < abil.length; i++) {
        if ((t.state.abilityCooldowns[i] ?? 0) > 0) continue;
        const id = abil[i]!.id;
        let cmd: Command = { type: 'useAbility', towerId: t.state.id, abilityId: id };
        let res = this.world.check(cmd);
        if (!res.ok && res.reason === 'targetRequired') {
          const p = this.targetPoint();
          if (!p) continue;
          cmd = { ...cmd, x: p.x, y: p.y };
          res = this.world.check(cmd);
          // P5-58: a point-scope tower buff (Juno Overclock) aims at the costliest other tower
          if (!res.ok && res.reason === 'targetRequired') {
            const best = this.costliestTowerBut(t.state.id);
            if (!best) continue;
            cmd = { ...cmd, x: best.x, y: best.y };
            res = this.world.check(cmd);
          }
        }
        if (!res.ok) continue;
        this.world.enqueue(cmd);
        onUse(id);
      }
    }
  }

  /** P5-58: position of the tower (not `except`) with the most cash spent on it, or null. */
  private costliestTowerBut(except: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let spent = -1;
    for (const o of this.world.towerList()) {
      if (o.state.id === except || o.state.spent <= spent) continue;
      spent = o.state.spent;
      best = { x: o.state.x, y: o.state.y };
    }
    return best;
  }

  /** The boss with the most HP, else the unit furthest along its lane. */
  private targetPoint(): { x: number; y: number } | null {
    const u = this.world.units;
    const units = this.world.content.units;
    let best = -1;
    let bestBoss = -1;
    let bossHp = -1;
    let far = -1;
    for (let i = 0; i < u.count; i++) {
      if (!u.alive[i]) continue;
      if (units[u.type[i]!]!.def.boss && u.hp[i]! > bossHp) {
        bossHp = u.hp[i]!;
        bestBoss = i;
      }
      if (u.distance[i]! > far) {
        far = u.distance[i]!;
        best = i;
      }
    }
    const i = bestBoss >= 0 ? bestBoss : best;
    return i < 0 ? null : { x: u.x[i]!, y: u.y[i]! };
  }
}

// P6-00 begin
/**
 * Path buy order for a tier target: paths sorted by target tier, largest first, ties by path
 * index (stable). `[2, 4]` → [1, 0]; `[4, 2]` / `[2, 2]` → [0, 1]; `[0, 2, 5]` → [2, 1, 0].
 */
export function upgradeOrder(want: readonly number[]): (0 | 1 | 2)[] {
  const idx = want.map((_, i) => i as 0 | 1 | 2);
  return idx.sort((a, b) => (want[b] ?? 0) - (want[a] ?? 0) || a - b);
}
// P6-00 end
