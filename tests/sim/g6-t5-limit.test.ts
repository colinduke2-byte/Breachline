/**
 * G6-fix-t5 (Colin 2026-11-29): one Tier 5 per tower type. Buying a T5 on any path
 * is rejected as `tierLimit` while another tower of the same type owns a T5 (any path); selling
 * that tower frees the slot; other types are unaffected; sandbox ignores the rule; content
 * without `rules.maxT5PerType` has no limit. Also: the UI port's lock label and toast text, and
 * the snapshot round trip (the rule is derived from tower state, nothing new is saved).
 */
import { describe, expect, it } from 'vitest';
import { exampleContentP6 } from '@data/examples';
import { rules as standardRules } from '@data/rules';
import { GameRulesSchema } from '@data/schemas';
import { loadContent } from '@data/validate';
import { tierLimitText, TIER_LIMIT_LABEL, REJECT_TEXT } from '@game/ui/rejectText';
import { SimUiPort } from '@game/ui/simPort';
import { T5_TIER } from '@sim/upgrades';
import { createWorld, type World } from '@sim/world';
import { copy, exec } from './helpers';

const TRI = 'tri-path-example';

function triWorld(opts: { sandbox?: boolean; noRule?: boolean; cap?: number } = {}): World {
  const raw = copy(exampleContentP6);
  if (opts.noRule) delete raw.rules!.maxT5PerType;
  if (opts.cap !== undefined) raw.rules!.maxT5PerType = opts.cap;
  const content = loadContent(raw, { partial: true });
  return createWorld(
    {
      content,
      mapId: 'example-outpost',
      difficultyId: 'medium',
      rules: { infiniteCash: true },
      allowMissingBehaviors: true,
      ...(opts.sandbox ? { mode: 'sandbox' as const } : {}),
    },
    7,
  );
}

/** Places `type` on the first free valid grid spot; returns its id. */
function place(w: World, type: string): number {
  for (let y = 60; y < 900; y += 40)
    for (let x = 60; x < 1600; x += 40)
      if (w.check({ type: 'placeTower', towerType: type, x, y }).ok) {
        expect(exec(w, { type: 'placeTower', towerType: type, x, y }).ok).toBe(true);
        return w.towerList()[w.towerList().length - 1]!.state.id;
      }
  throw new Error(`no spot for ${type}`);
}

/** Buys `n` tiers on `path`, returns the last verdict ('ok' or the reject reason). */
function buy(w: World, id: number, path: 0 | 1 | 2, n: number): string {
  let last = 'ok';
  for (let i = 0; i < n; i++)
    last = exec(w, { type: 'upgradeTower', towerId: id, path }).reason ?? 'ok';
  return last;
}

describe('G6: one Tier 5 per tower type', () => {
  it('standard rules carry maxT5PerType = 1 and the schema accepts / rejects it', () => {
    expect(standardRules.maxT5PerType).toBe(1);
    expect(T5_TIER).toBe(5);
    expect(GameRulesSchema.safeParse({ ...standardRules, maxT5PerType: 0 }).success).toBe(false);
    const { maxT5PerType: _, ...without } = standardRules;
    expect(GameRulesSchema.safeParse(without).success).toBe(true);
  });

  it('a second T5 of the same type is rejected on every path; T4 is still fine', () => {
    const w = triWorld();
    const a = place(w, TRI);
    expect(buy(w, a, 0, 5)).toBe('ok'); // 5-0-0
    for (const path of [0, 1, 2] as const) {
      const b = place(w, TRI);
      expect(buy(w, b, path, 4)).toBe('ok'); // T4 is not limited
      expect(w.check({ type: 'upgradeTower', towerId: b, path })).toMatchObject({
        ok: false,
        reason: 'tierLimit',
      });
      expect(buy(w, b, path, 1)).toBe('tierLimit');
      expect(w.getTower(b)!.state.tiers[path]).toBe(4);
    }
  });

  it('selling the T5 tower frees the slot', () => {
    const w = triWorld();
    const a = place(w, TRI);
    const b = place(w, TRI);
    expect(buy(w, a, 2, 5)).toBe('ok');
    expect(buy(w, b, 1, 5)).toBe('tierLimit');
    expect(exec(w, { type: 'sellTower', towerId: a }).ok).toBe(true);
    expect(buy(w, b, 1, 1)).toBe('ok');
    expect(w.getTower(b)!.state.tiers).toEqual([0, 5, 0]);
  });

  it('other tower types are unaffected (a 2-path tower never has a T5)', () => {
    const w = triWorld();
    const a = place(w, TRI);
    expect(buy(w, a, 0, 5)).toBe('ok');
    const p = place(w, 'pulse-turret');
    expect(buy(w, p, 0, 4)).toBe('ok');
    expect(w.getTower(p)!.state.tiers).toEqual([4, 0]);
  });

  it('sandbox ignores the rule; content without the rule has no limit; cap 2 allows two', () => {
    for (const opts of [{ sandbox: true }, { noRule: true }]) {
      const w = triWorld(opts);
      const a = place(w, TRI);
      const b = place(w, TRI);
      expect(buy(w, a, 0, 5)).toBe('ok');
      expect(buy(w, b, 0, 5)).toBe('ok');
    }
    const w = triWorld({ cap: 2 });
    const ids = [place(w, TRI), place(w, TRI), place(w, TRI)];
    expect(buy(w, ids[0]!, 0, 5)).toBe('ok');
    expect(buy(w, ids[1]!, 1, 5)).toBe('ok');
    expect(buy(w, ids[2]!, 2, 5)).toBe('tierLimit');
  });

  it('two T5 commands queued in the same tick: only the first applies', () => {
    const w = triWorld();
    const a = place(w, TRI);
    const b = place(w, TRI);
    buy(w, a, 0, 4);
    buy(w, b, 0, 4);
    w.enqueue({ type: 'upgradeTower', towerId: a, path: 0 });
    w.enqueue({ type: 'upgradeTower', towerId: b, path: 0 });
    w.tick();
    expect(w.getTower(a)!.state.tiers[0]).toBe(5);
    expect(w.getTower(b)!.state.tiers[0]).toBe(4);
  });

  it('survives a snapshot round trip (derived from tower tiers)', () => {
    const w = triWorld();
    const a = place(w, TRI);
    const b = place(w, TRI);
    buy(w, a, 1, 5);
    buy(w, b, 1, 4);
    const w2 = triWorld();
    w2.restore(JSON.parse(JSON.stringify(w.snapshot())));
    expect(w2.check({ type: 'upgradeTower', towerId: b, path: 1 })).toMatchObject({
      ok: false,
      reason: 'tierLimit',
    });
  });

  it('UI copy: short card label and a toast that names the tower', () => {
    expect(REJECT_TEXT.tierLimit).toBe('Only one Tier 5 per tower type');
    expect(tierLimitText('Rail Sniper')).toBe('Only one Tier 5 Rail Sniper allowed');
    expect(TIER_LIMIT_LABEL.length).toBeLessThanOrEqual(20); // fits the 2-line lock label
  });

  it('UI port: the locked T5 card says why, and the tap toasts the full line', () => {
    const port = new SimUiPort({
      createWorld: () => triWorld(),
      toastMs: 1000,
      softRefreshMs: 0,
      popsRefreshMs: 0,
    });
    const tick = (): void => {
      port.world.tick();
      port.afterTicks();
      port.update(16);
    };
    const a = place(port.world, TRI);
    const b = place(port.world, TRI);
    buy(port.world, a, 0, 5);
    buy(port.world, b, 0, 4);
    port.selectTower(b);
    tick();
    const slot = port.getViewModel().selected!.paths[0]!;
    expect(slot.next).toMatchObject({
      tier: 5,
      lock: 'locked',
      lockReason: 'locked',
      lockDetail: TIER_LIMIT_LABEL,
    });
    port.upgrade(b, 0);
    tick();
    const name = port.world.content.towers.get(TRI)!.def.name;
    expect(port.getViewModel().toasts.map((t) => t.text)).toContain(tierLimitText(name));
  });
});
