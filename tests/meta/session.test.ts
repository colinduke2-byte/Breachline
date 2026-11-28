import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';
import {
  MatchSession,
  defaultProfile,
  restoreMatch,
  worldInputsFor,
  type MatchSave,
  type MetaHost,
  type MetaWorldInputs,
  type Profile,
} from '@meta/index';

/** Standard content with every final round at 3 (a quick win). */
const content = buildMatchContent(standardContent, { finalRound: 3 });
const SPOTS = [
  { x: 1000, y: 265 },
  { x: 300, y: 495 },
  { x: 1000, y: 705 },
];

class FakeHost implements MetaHost {
  profile: Profile = defaultProfile();
  saves: MatchSave[] = [];
  cleared = 0;
  current: MatchSave | null = null;
  commit(p: Profile): void {
    this.profile = p;
  }
  saveMatch(s: MatchSave): void {
    this.saves.push(JSON.parse(JSON.stringify(s)) as MatchSave);
    this.current = s;
  }
  clearMatch(): void {
    this.cleared++;
    this.current = null;
  }
  now(): number {
    return 100;
  }
}

const cfg: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };

function setup(host: FakeHost, extra: Parameters<typeof worldConfigFor>[2] = {}, mode = cfg.mode) {
  const c = { ...cfg, mode };
  const inputs: MetaWorldInputs = worldInputsFor(host.profile, content, mode, { unlockAll: false });
  const make = (seed: number): World =>
    createWorld(worldConfigFor(content, c, { ...inputs, ...extra }), seed);
  const world = make(77);
  const session = new MatchSession(host, { config: c, inputs });
  session.attach(world);
  return { world, session, inputs, make };
}

function playRound(w: World): void {
  w.enqueue({ type: 'startRound' });
  w.tick();
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

function placePulses(w: World): void {
  for (const s of SPOTS) w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', ...s });
  w.tick();
}

describe('MatchSession', () => {
  it('autosaves at each build-phase round end; the save restores an identical world', () => {
    const host = new FakeHost();
    const { world, make } = setup(host);
    placePulses(world);
    playRound(world);
    expect(world.state.phase).toBe('build');
    expect(host.saves).toHaveLength(1);
    const save = host.saves[0]!;
    expect(save.label).toEqual({ mapName: world.content.map.name, round: 1 });
    expect(save.config).toEqual(cfg);
    expect(save.progress.pops['pulse-turret']).toBeGreaterThan(0);

    const r = restoreMatch(save, make);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(r.world.snapshot())).toBe(JSON.stringify(world.snapshot()));
    playRound(world);
    playRound(r.world);
    expect(JSON.stringify(r.world.snapshot())).toBe(JSON.stringify(world.snapshot()));
  });

  it('a save from other content or an unbuildable config is refused, not thrown', () => {
    const host = new FakeHost();
    const { world, make } = setup(host);
    playRound(world);
    const save = host.saves[0]!;
    const other = buildMatchContent(standardContent, { finalRound: 4 });
    const wrong = restoreMatch(save, (s) => createWorld(worldConfigFor(other, cfg, {}), s));
    expect(wrong).toEqual({ ok: false, reason: 'content' });
    const boom = restoreMatch(save, () => {
      throw new Error('unknown research node');
    });
    expect(boom).toEqual({ ok: false, reason: 'restoreFailed' });
    const bad = restoreMatch({ ...save, snapshot: { ...save.snapshot, mode: 'sandbox' } }, make);
    expect(bad).toEqual({ ok: false, reason: 'restoreFailed' });
  });

  it('a win pays XP, shards, medal and tower XP once, and clears the save', () => {
    const host = new FakeHost();
    const { world, session } = setup(host);
    placePulses(world);
    for (let r = 0; r < 3 && !world.isOver; r++) playRound(world);
    expect(world.state.phase).toBe('won');
    const sum = session.summary!;
    expect(sum).toMatchObject({ awarded: true, result: 'won', roundsSurvived: 3 });
    expect(sum.xp.gained).toBe(Math.round((3 * 10 + 200) * 1.25));
    expect(sum.medal).toEqual({
      kind: 'silver',
      key: 'dustfall-mine/medium/standard',
      isNew: true,
    });
    expect(sum.shards.firstWinBonus).toBe(60);
    const pops = world.towerList().reduce((n, t) => n + t.state.pops, 0);
    expect(sum.towers[0]).toMatchObject({ type: 'pulse-turret', gained: Math.floor(pops * 0.2) });
    expect(host.profile.towerXp['pulse-turret']).toBe(Math.floor(pops * 0.2));
    expect(host.profile.xp).toBe(sum.xp.gained);
    expect(host.current).toBeNull();
    expect(host.saves).toHaveLength(2); // rounds 1 and 2; round 3 ended in 'won'
    expect(session.isFinished).toBe(false); // Freeplay may continue
  });

  it('Freeplay after a win pays only the extra rounds when it ends', () => {
    const host = new FakeHost();
    const { world, session } = setup(host);
    placePulses(world);
    for (let r = 0; r < 3; r++) playRound(world);
    const afterWin = host.profile;
    world.enqueue({ type: 'continueFreeplay' });
    world.tick();
    playRound(world); // round 4 survived (an autosave with awarded = true)
    expect(host.current?.progress.awarded).toBe(true);
    for (const t of world.towerList()) world.enqueue({ type: 'sellTower', towerId: t.state.id });
    world.tick();
    internals(world).state.lives = 1;
    playRound(world);
    expect(world.state.phase).toBe('lost');
    const sum = session.summary!;
    expect(sum.result).toBe('freeplayEnd');
    expect(sum.roundsSurvived).toBe(1);
    expect(sum.medal).toBeNull();
    expect(host.profile.medals['dustfall-mine/medium/standard']!.wins).toBe(1);
    expect(host.profile.stats.matches).toBe(afterWin.stats.matches);
    expect(host.profile.xp - afterWin.xp).toBe(Math.round(5 * 1 * 1.25));
    expect(session.isFinished).toBe(true);
    expect(host.current).toBeNull();
  });

  it('a loss pays rounds survived and records bestRound without a medal', () => {
    const host = new FakeHost();
    const { world, session } = setup(host, { rules: { livesOverride: 1 } });
    playRound(world);
    expect(world.state.phase).toBe('lost');
    expect(session.summary).toMatchObject({ result: 'lost', roundsSurvived: 0, medal: null });
    expect(host.profile.medals['dustfall-mine/medium/standard']).toEqual({ wins: 0, bestRound: 1 });
    expect(host.profile.stats.losses).toBe(1);
    expect(host.saves).toHaveLength(0);
  });

  it('counts pops of towers that were sold, and resumes counting from saved progress', () => {
    const host = new FakeHost();
    const { world, session } = setup(host);
    placePulses(world);
    playRound(world);
    const before = session.progressSnapshot().pops['pulse-turret']!;
    expect(before).toBe(world.towerList().reduce((n, t) => n + t.state.pops, 0));
    for (const t of world.towerList()) world.enqueue({ type: 'sellTower', towerId: t.state.id });
    world.tick();
    expect(session.progressSnapshot().pops['pulse-turret']).toBe(before);

    const resumed = new MatchSession(host, {
      config: cfg,
      inputs: {},
      progress: { awarded: false, pops: { 'pulse-turret': 40 }, cash: {}, dropsConsumed: {} },
    });
    expect(resumed.progressSnapshot().pops).toEqual({ 'pulse-turret': 40 });
  });

  it('Sandbox: no autosave and nothing paid', () => {
    const host = new FakeHost();
    const { world, session } = setup(host, {}, 'sandbox');
    placePulses(world);
    playRound(world);
    expect(host.saves).toHaveLength(0);
    expect(session.saveNow()).toBe(false);
    expect(host.profile).toEqual(defaultProfile());
  });

  it('abandon clears the save, is idempotent, and stops saving', () => {
    const host = new FakeHost();
    const { world, session } = setup(host);
    playRound(world);
    expect(host.current).not.toBeNull();
    session.abandon();
    session.abandon();
    expect(host.current).toBeNull();
    expect(host.cleared).toBe(1);
    expect(session.saveNow()).toBe(false);
  });

  it('saveNow only saves in the build phase', () => {
    const host = new FakeHost();
    const { world, session } = setup(host);
    expect(session.saveNow()).toBe(true);
    world.enqueue({ type: 'startRound' });
    world.tick();
    expect(world.state.phase).toBe('round');
    expect(session.saveNow()).toBe(false);
  });
});
