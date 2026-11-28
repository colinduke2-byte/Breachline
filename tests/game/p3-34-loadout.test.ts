import { describe, expect, it } from 'vitest';
import {
  matchConfigFromParams,
  matchConfigFromSave,
  startsDirectly,
  withLoadoutInputs,
  worldConfigFor,
  type MatchConfig,
} from '@game/matchContent';
import {
  challengeConfig,
  clampLoadout,
  defaultLoadout,
  dropOptions,
  heroOptions,
  loadoutContentOf,
  rulesFor,
  stepDrop,
  withLoadout,
} from '@game/ui/loadout/model';
import { checkMatchSave, restoreMatch, type MatchSave } from '@meta/matchSave';
import { worldInputsFor } from '@meta/worldInputs';
import { defaultProfile } from '@meta/profile';
import { createWorld } from '@sim/world';
import { exec } from '../sim/helpers';
import { DAMAGE, SUPPORT, p3Content } from '../sim/p3-02-helpers';

const content = p3Content();
const lc = loadoutContentOf(content);
const challenge = (id: string) => lc.challenges.find((c) => c.id === id)!;
const owned = Object.fromEntries(lc.supportDrops.map((d) => [d.id, 5]));
const rangeCfg: MatchConfig = { mapId: 'range', difficultyId: 'medium', mode: 'standard' };

describe('P3-34 loadout model', () => {
  it('heroes: locked ones show "Lvl N"; Unlock all opens them', () => {
    const low = heroOptions(lc.heroes, 1, false);
    expect(low).toHaveLength(lc.heroes.length);
    for (const o of low) {
      const def = lc.heroes.find((h) => h.id === o.id)!;
      expect(o.locked).toBe(def.unlockLevel > 1);
      expect(o.lockText).toBe(o.locked ? `Lvl ${def.unlockLevel}` : '');
    }
    expect(heroOptions(lc.heroes, 1, true).every((o) => !o.locked)).toBe(true);
    expect(heroOptions(lc.heroes, 99, false).every((o) => !o.locked)).toBe(true);
  });

  it('drops: only owned, capped at 3 / owned / maxPerMatch; Cash Crate hidden in Challenges', () => {
    const std = dropOptions(lc.supportDrops, owned, rulesFor(null));
    expect(std.map((d) => d.id)).toEqual(lc.supportDrops.map((d) => d.id));
    for (const d of std) {
      const def = lc.supportDrops.find((x) => x.id === d.id)!;
      expect(d.max).toBe(Math.min(5, def.maxPerMatch, 3));
    }
    expect(
      dropOptions(lc.supportDrops, { [lc.supportDrops[0]!.id]: 1 }, rulesFor(null)),
    ).toHaveLength(1);
    expect(dropOptions(lc.supportDrops, {}, rulesFor(null))).toEqual([]);
    const cash = lc.supportDrops.find((d) => !d.allowedInChallenges);
    if (cash) {
      const inCh = dropOptions(lc.supportDrops, owned, rulesFor(challenge('austerity')));
      expect(inCh.some((d) => d.id === cash.id)).toBe(false);
      expect(inCh.length).toBe(std.length - 1);
    }
  });

  it('a challenge can switch drops off entirely', () => {
    const noDrops = {
      ...challenge('austerity'),
      rules: { ...challenge('austerity').rules, supportDropsDisabled: true },
    };
    expect(dropOptions(lc.supportDrops, owned, rulesFor(noDrops))).toEqual([]);
  });

  it('default / clamp / step keep the pick legal', () => {
    const heroes = heroOptions(lc.heroes, 1, false);
    const drops = dropOptions(lc.supportDrops, owned, rulesFor(null));
    const d = defaultLoadout(heroes, drops);
    expect(d.hero).toBe(heroes.find((h) => !h.locked)?.id ?? null);
    for (const o of drops) expect(d.drops[o.id]).toBe(o.max);
    const locked = heroes.find((h) => h.locked);
    if (locked) expect(clampLoadout({ hero: locked.id, drops: {} }, heroes, drops).hero).toBeNull();
    expect(clampLoadout({ hero: 'gone', drops: { x: 9 } }, heroes, drops).hero).toBeNull();
    expect(clampLoadout(null, heroes, drops)).toEqual(d);
    const o = drops[0]!;
    expect(clampLoadout({ hero: null, drops: { [o.id]: 99 } }, heroes, drops).drops[o.id]).toBe(
      o.max,
    );
    expect(stepDrop({ hero: null, drops: { [o.id]: 0 } }, o, -1).drops[o.id]).toBe(0);
    expect(stepDrop({ hero: null, drops: { [o.id]: o.max } }, o, 1).drops[o.id]).toBe(o.max);
    expect(stepDrop({ hero: null, drops: {} }, o, 1).drops[o.id]).toBe(1);
  });

  it('handles empty content', () => {
    const e = loadoutContentOf({});
    expect(e).toEqual({ heroes: [], supportDrops: [], challenges: [] });
    const h = heroOptions(e.heroes, 1, false);
    const d = dropOptions(e.supportDrops, {}, rulesFor(null));
    expect(defaultLoadout(h, d)).toEqual({ hero: null, drops: {} });
  });

  it('withLoadout writes a JSON-safe hero and non-zero drops', () => {
    const cfg = withLoadout(rangeCfg, { hero: SUPPORT, drops: { a: 2, b: 0 } });
    expect(cfg).toEqual({ ...rangeCfg, heroId: SUPPORT, drops: { a: 2 } });
    expect(JSON.parse(JSON.stringify(cfg))).toEqual(cfg);
    expect(withLoadout(rangeCfg, { hero: null, drops: {} }).heroId).toBeNull();
  });
});

describe('P3-34 world wiring', () => {
  const profile = { ...defaultProfile(0), level: 10, supportDrops: owned };
  const inputsFor = (cfg: MatchConfig) =>
    withLoadoutInputs(worldInputsFor(profile, content, cfg.mode, { unlockAll: false }), cfg);

  it('the hero pick reaches the world (only that hero; null = none)', () => {
    const pick = withLoadout(rangeCfg, { hero: DAMAGE, drops: {} });
    const w = createWorld(worldConfigFor(content, pick, inputsFor(pick)), 1);
    expect(w.heroChoices).toEqual([DAMAGE]);
    expect(exec(w, { type: 'placeHero', heroType: SUPPORT, x: 400, y: 350 }).ok).toBe(false);
    const none = withLoadout(rangeCfg, { hero: null, drops: {} });
    const w2 = createWorld(worldConfigFor(content, none, inputsFor(none)), 1);
    expect(w2.heroChoices).toEqual([]);
  });

  it('the drops brought are the inventory (never above owned)', () => {
    const id = lc.supportDrops[0]!.id;
    const pick = withLoadout(rangeCfg, { hero: null, drops: { [id]: 2, ghost: 3 } });
    const inv = inputsFor(pick).supportDropInventory;
    expect(inv).toEqual({ [id]: 2 });
    const over = { ...rangeCfg, drops: { [id]: 99 } };
    expect(inputsFor(over).supportDropInventory?.[id]).toBe(5);
    expect(inputsFor({ ...rangeCfg }).supportDropInventory).toEqual(owned); // no loadout: all owned
  });

  it('no pick (direct start / old save) means no hero, never "any hero"', () => {
    expect(inputsFor(rangeCfg).hero).toBeNull();
    const w = createWorld(worldConfigFor(content, rangeCfg, inputsFor(rangeCfg)), 1);
    expect(w.heroChoices).toEqual([]);
    const p = matchConfigFromParams(new URLSearchParams(`hero=${DAMAGE}`), content);
    expect(p.heroId).toBe(DAMAGE);
    expect(matchConfigFromParams(new URLSearchParams('hero=nope'), content).heroId).toBeUndefined();
  });

  it('sandbox ignores the loadout', () => {
    const cfg: MatchConfig = { ...rangeCfg, mode: 'sandbox', heroId: DAMAGE, drops: { a: 1 } };
    expect(inputsFor(cfg)).toEqual({});
  });

  it('a challenge config starts a challenge world on its difficulty', () => {
    const ch = challenge('zero-tolerance');
    const cfg = withLoadout(challengeConfig('range', ch), { hero: null, drops: {} });
    expect(cfg).toMatchObject({
      mode: 'challenge',
      challengeId: ch.id,
      difficultyId: ch.difficulty,
    });
    const w = createWorld(worldConfigFor(content, cfg, inputsFor(cfg)), 3);
    expect(w.mode).toBe('challenge');
    expect(w.challenge?.id).toBe(ch.id);
  });

  it('resume keeps the hero and the challenge from the saved config and inputs', () => {
    const ch = challenge('austerity');
    const cfg = withLoadout(challengeConfig('range', ch), { hero: DAMAGE, drops: {} });
    const inputs = inputsFor(cfg);
    const w = createWorld(worldConfigFor(content, cfg, inputs), 7);
    const save: MatchSave = {
      version: 1,
      savedAt: 0,
      config: {
        mapId: cfg.mapId,
        difficultyId: cfg.difficultyId,
        mode: cfg.mode,
        challengeId: ch.id,
      },
      label: { mapName: 'Range', round: 0 },
      inputs: JSON.parse(JSON.stringify(inputs)),
      progress: { awarded: false, pops: {}, cash: {}, dropsConsumed: {} },
      snapshot: w.snapshot(),
    };
    const checked = checkMatchSave(JSON.parse(JSON.stringify(save)));
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const sv = checked.save;
    const r = restoreMatch(sv, (s) =>
      createWorld(worldConfigFor(content, matchConfigFromSave(sv.config), sv.inputs), s),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.world.challenge?.id).toBe(ch.id);
    expect(r.world.heroChoices).toEqual([DAMAGE]);
  });
});

describe('P3-34 params', () => {
  it('?challenge= picks the challenge, its difficulty and mode; unknown ids are ignored', () => {
    const ch = challenge('zero-tolerance');
    const c = matchConfigFromParams(new URLSearchParams(`challenge=${ch.id}&map=range`), content);
    expect(c).toEqual({
      mapId: 'range',
      difficultyId: ch.difficulty,
      mode: 'challenge',
      challengeId: ch.id,
    });
    expect(matchConfigFromParams(new URLSearchParams('challenge=nope'), content).mode).toBe(
      'standard',
    );
    expect(startsDirectly(new URLSearchParams(`challenge=${ch.id}`))).toBe(true);
  });
});
