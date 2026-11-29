/**
 * P5-56: the meta session pays the tower XP the sim earned live, exactly once per match, also on
 * the memory-only fallback store (storage throws in sandboxed frames) and across resumes.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import { createWorld, type World } from '@sim/world';
import { internals } from '@sim/testing';
import {
  MatchSession,
  MetaService,
  checkMatchSave,
  createMemoryStore,
  defaultProfile,
  restoreMatch,
  worldInputsFor,
  type MatchSave,
  type MetaHost,
  type Profile,
} from '@meta/index';

const content = buildMatchContent(standardContent, { finalRound: 3 });
const cfg: MatchConfig = { mapId: 'dustfall-mine', difficultyId: 'medium', mode: 'standard' };
const PULSE = 'pulse-turret';
const SPOTS = [
  { x: 1000, y: 265 },
  { x: 300, y: 495 },
  { x: 1000, y: 705 },
];

class FakeHost implements MetaHost {
  profile: Profile = defaultProfile();
  current: MatchSave | null = null;
  commits = 0;
  commit(p: Profile): void {
    this.profile = p;
    this.commits++;
  }
  saveMatch(s: MatchSave): void {
    this.current = JSON.parse(JSON.stringify(s)) as MatchSave;
  }
  clearMatch(): void {
    this.current = null;
  }
  now(): number {
    return 100;
  }
}

function playRound(w: World): void {
  w.enqueue({ type: 'startRound' });
  w.tick();
  let guard = 0;
  while (w.state.phase === 'round' && guard++ < 60 * 300) w.tick();
}

function start(host: MetaHost) {
  const inputs = worldInputsFor(host.profile, content, cfg.mode, { unlockAll: false });
  const make = (seed: number): World => createWorld(worldConfigFor(content, cfg, inputs), seed);
  const world = make(9);
  const session = new MatchSession(host, { config: cfg, inputs });
  session.attach(world);
  for (const s of SPOTS) world.enqueue({ type: 'placeTower', towerType: PULSE, ...s });
  world.tick();
  return { world, session, inputs, make };
}

describe('P5-56 MatchSession pays live tower XP once', () => {
  it('worldInputsFor feeds the rates; profile after a win = start + world.towerXpEarned', () => {
    const host = new FakeHost();
    host.profile = { ...host.profile, towerXp: { [PULSE]: 40 } };
    const { world, session, inputs } = start(host);
    expect(inputs.unlocks?.xpRates).toBeDefined();
    playRound(world);
    // the round-end autosave pays nothing: XP lives in the sim (and the save's snapshot)
    expect(host.profile.towerXp[PULSE]).toBe(40);
    expect(host.current?.snapshot.state.towerXpPops[PULSE]).toBeGreaterThan(0);
    expect(world.towerXp(PULSE)).toBe(40 + world.towerXpEarned(PULSE));
    playRound(world);
    playRound(world);
    expect(world.state.phase).toBe('won');
    const earned = world.towerXpEarned(PULSE);
    expect(earned).toBeGreaterThan(0);
    expect(host.profile.towerXp[PULSE]).toBe(40 + earned);
    expect(session.summary!.towers[0]).toMatchObject({ type: PULSE, gained: earned, before: 40 });
  });

  it('Freeplay: the win pays the XP so far, the Freeplay end pays only the rest', () => {
    const host = new FakeHost();
    const { world, session } = start(host);
    for (let r = 0; r < 3; r++) playRound(world);
    const atWin = world.towerXpEarned(PULSE);
    expect(host.profile.towerXp[PULSE]).toBe(atWin);
    world.enqueue({ type: 'continueFreeplay' });
    world.tick();
    playRound(world);
    expect(host.current?.progress.xpPaid).toEqual({ [PULSE]: atWin });
    internals(world).state.lives = 1;
    for (const t of world.towerList()) world.enqueue({ type: 'sellTower', towerId: t.state.id });
    world.tick();
    playRound(world);
    expect(world.state.phase).toBe('lost');
    expect(session.summary!.result).toBe('freeplayEnd');
    expect(host.profile.towerXp[PULSE]).toBe(world.towerXpEarned(PULSE));
  });

  it('a resumed save continues the same live XP and pays it once', () => {
    const host = new FakeHost();
    const { world, make } = start(host);
    playRound(world);
    const save = checkMatchSave(JSON.parse(JSON.stringify(host.current)));
    expect(save.ok).toBe(true);
    if (!save.ok) return;
    expect(save.save.inputs.unlocks?.xpRates).toBeDefined(); // the schema keeps the rates
    const r = restoreMatch(save.save, make);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.world.towerXp(PULSE)).toBe(world.towerXp(PULSE));
    const s2 = new MatchSession(host, {
      config: cfg,
      inputs: save.save.inputs,
      progress: save.save.progress,
      ...(save.save.matchId ? { matchId: save.save.matchId } : {}),
    });
    s2.attach(r.world);
    playRound(r.world);
    playRound(r.world);
    expect(r.world.state.phase).toBe('won');
    expect(host.profile.towerXp[PULSE]).toBe(r.world.towerXpEarned(PULSE));
  });

  it('a pre-P5-56 Freeplay save (no xpPaid) never pays the already-paid win again', () => {
    const host = new FakeHost();
    const { world, make, inputs } = start(host);
    for (let r = 0; r < 3; r++) playRound(world);
    world.enqueue({ type: 'continueFreeplay' });
    world.tick();
    playRound(world);
    const legacy = JSON.parse(JSON.stringify(host.current)) as MatchSave;
    delete legacy.progress.xpPaid;
    const paidAtWin = host.profile.towerXp[PULSE]!;
    const r = restoreMatch(legacy, make);
    if (!r.ok) throw new Error('restore failed');
    const s2 = new MatchSession(host, { config: cfg, inputs, progress: legacy.progress });
    s2.attach(r.world);
    const atResume = r.world.towerXpEarned(PULSE);
    internals(r.world).state.lives = 1;
    for (const t of r.world.towerList())
      r.world.enqueue({ type: 'sellTower', towerId: t.state.id });
    r.world.tick();
    playRound(r.world);
    expect(r.world.state.phase).toBe('lost');
    expect(host.profile.towerXp[PULSE]).toBe(paidAtWin + r.world.towerXpEarned(PULSE) - atResume);
  });

  it('memory-only storage (sandboxed iframe): XP still counts live and lands in the profile', async () => {
    const meta = await MetaService.open({
      kv: createMemoryStore(),
      mirror: null,
      readSettings: () => ({ ...defaultProfile().settings }),
      writeSettings: () => undefined,
      persist: () => Promise.resolve(false),
    });
    expect(meta.storageWarning).not.toBeNull();
    const { world } = start(meta);
    playRound(world);
    expect(world.towerXpEarned(PULSE)).toBeGreaterThan(0);
    playRound(world);
    playRound(world);
    expect(world.state.phase).toBe('won');
    expect(meta.profile.towerXp[PULSE]).toBe(world.towerXpEarned(PULSE));
  });

  // P5-56 Orchestrator decision: quitting pays the tower XP earned so far (like BTD5), once
  it('abandon (quit / Restart) pays tower XP only, exactly once', () => {
    const host = new FakeHost();
    host.profile = { ...host.profile, towerXp: { [PULSE]: 40 } };
    const { world, session } = start(host);
    playRound(world);
    const earned = world.towerXpEarned(PULSE);
    expect(earned).toBeGreaterThan(0);
    const xpBefore = host.profile.xp;
    const statsBefore = host.profile.stats;
    session.abandon();
    session.abandon();
    expect(host.profile.towerXp[PULSE]).toBe(40 + earned);
    expect(host.profile.xp).toBe(xpBefore);
    expect(host.profile.stats).toEqual(statsBefore);
    expect(host.profile.paidAwards).toContain(`${session.matchId}:quit`);
    expect(host.current).toBeNull();
  });

  it('abandon after a Freeplay win pays only the XP earned since the win', () => {
    const host = new FakeHost();
    const { world, session } = start(host);
    for (let r = 0; r < 3; r++) playRound(world);
    const atWin = world.towerXpEarned(PULSE);
    world.enqueue({ type: 'continueFreeplay' });
    world.tick();
    playRound(world);
    session.abandon();
    expect(host.profile.towerXp[PULSE]).toBe(world.towerXpEarned(PULSE));
    expect(world.towerXpEarned(PULSE)).toBeGreaterThanOrEqual(atWin);
  });

  it('Sandbox quits pay nothing', () => {
    const host = new FakeHost();
    const inputs = worldInputsFor(host.profile, content, 'sandbox', { unlockAll: false });
    const c = { ...cfg, mode: 'sandbox' as const };
    const world = createWorld(worldConfigFor(content, c, inputs), 3);
    const session = new MatchSession(host, { config: c, inputs });
    session.attach(world);
    world.enqueue({ type: 'placeTower', towerType: PULSE, ...SPOTS[0]! });
    world.tick();
    playRound(world);
    session.abandon();
    expect(host.profile.towerXp).toEqual({});
  });

  it('a stale save replaced by a new match pays its unpaid tower XP once (closed tab, then Play)', async () => {
    const meta = await MetaService.open({
      kv: createMemoryStore(),
      mirror: null,
      readSettings: () => ({ ...defaultProfile().settings }),
      writeSettings: () => undefined,
      persist: () => Promise.resolve(false),
    });
    const { world, session } = start(meta);
    playRound(world);
    const atSave = world.towerXpEarned(PULSE);
    expect(meta.matchSave).not.toBeNull();
    session.detach(); // the tab closes: no abandon, the round-end save stays
    meta.beginNewMatch();
    expect(meta.profile.towerXp[PULSE]).toBe(atSave);
    expect(meta.matchSave).toBeNull();
    meta.beginNewMatch();
    expect(meta.profile.towerXp[PULSE]).toBe(atSave);
  });

  it('G5 F12: a save discarded on a content change still pays its tower XP once', async () => {
    const meta = await MetaService.open({
      kv: createMemoryStore(),
      mirror: null,
      readSettings: () => ({ ...defaultProfile().settings }),
      writeSettings: () => undefined,
      persist: () => Promise.resolve(false),
    });
    const { world, session } = start(meta);
    playRound(world);
    const atSave = world.towerXpEarned(PULSE);
    expect(atSave).toBeGreaterThan(0);
    session.detach();
    meta.discardMatch(); // what Game.ts does when restoreMatch rejects the save
    expect(meta.profile.towerXp[PULSE]).toBe(atSave);
    expect(meta.matchSave).toBeNull();
    meta.beginNewMatch(); // the new match then starts: nothing left to pay
    meta.discardMatch();
    expect(meta.profile.towerXp[PULSE]).toBe(atSave);
  });
});
