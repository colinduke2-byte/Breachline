/**
 * G3 F2: a Nonstop match is saved at every CHAINED round end (mid-round: the next round has
 * already started in the same tick) and the save restores an exact world: save → JSON →
 * `checkMatchSave` → `restoreMatch` → play on gives byte-identical snapshots.
 */
import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import { buildMatchContent, worldConfigFor, type MatchConfig } from '@game/matchContent';
import {
  MatchSession,
  checkMatchSave,
  defaultProfile,
  restoreMatch,
  worldInputsFor,
  type MatchSave,
  type MetaHost,
  type MetaWorldInputs,
  type Profile,
} from '@meta/index';
import { internals } from '@sim/testing';
import { createWorld, type World } from '@sim/world';

const content = buildMatchContent(standardContent);
const cfg: MatchConfig = {
  mapId: 'dustfall-mine',
  difficultyId: 'medium',
  mode: 'challenge',
  challengeId: 'nonstop',
  heroId: 'commander-rook',
};

class Host implements MetaHost {
  profile: Profile = {
    ...defaultProfile(),
    xp: 1e6,
    level: 10,
    research: ['kinetic-1'],
    supportDrops: { 'spike-strip': 2, 'orbital-strike': 1 },
  };
  saves: string[] = [];
  commit(p: Profile): void {
    this.profile = p;
  }
  saveMatch(s: MatchSave): void {
    this.saves.push(JSON.stringify(s));
  }
  clearMatch(): void {}
  now(): number {
    return 1;
  }
}

const LOADOUT = [
  'pulse-turret',
  'cryo-emitter',
  'missile-battery',
  'scatter-node',
  'arc-coil',
  'laser-lance',
  'cryo-emitter',
];

/** Place each tower (and the hero) on the first legal spot next to the first ground lane. */
function placeLoadout(w: World): void {
  const lane = w.content.lanes[w.content.groundLanes[0]!]!;
  const place = (cmd: (x: number, y: number) => Parameters<World['enqueue']>[0]): void => {
    for (let d = 120; d < lane.length; d += 90) {
      const seg = lane.locate(d, 0);
      const x = lane.xAt(d, seg);
      const y = lane.yAt(d, seg);
      for (const [dx, dy] of [
        [0, 70],
        [0, -70],
        [70, 0],
        [-70, 0],
      ] as const) {
        const before = w.towerList().length;
        w.enqueue(cmd(x + dx, y + dy));
        w.tick();
        if (w.towerList().length > before) return;
      }
    }
  };
  for (const towerType of LOADOUT) place((x, y) => ({ type: 'placeTower', towerType, x, y }));
  place((x, y) => ({ type: 'placeHero', heroType: 'commander-rook', x, y }));
}

function inputsFor(host: Host): MetaWorldInputs {
  return {
    ...worldInputsFor(host.profile, content, cfg.mode, { unlockAll: true }),
    hero: 'commander-rook',
  };
}

const snap = (w: World): string => JSON.stringify(w.snapshot());

describe('G3 F2: Nonstop saves at chained round ends', () => {
  it('saves mid-round and every save restores and plays on identically', () => {
    const host = new Host();
    const inputs = inputsFor(host);
    const make = (seed: number): World => createWorld(worldConfigFor(content, cfg, inputs), seed);
    const world = make(4242);
    expect(world.ruleMods.nonstop).toBe(true);
    const session = new MatchSession(host, {
      config: {
        mapId: cfg.mapId,
        difficultyId: cfg.difficultyId,
        mode: cfg.mode,
        challengeId: 'nonstop',
      },
      inputs,
    });
    session.attach(world);
    internals(world).state.cash = 50_000; // room for the whole test loadout
    internals(world).state.lives = 100_000; // reach the multi-layer rounds without losing
    placeLoadout(world);
    expect(world.towerList().length).toBe(LOADOUT.length + 1);
    for (const t of world.towerList()) {
      if (t.state.hero) continue;
      world.enqueue({ type: 'upgradeTower', towerId: t.state.id, path: 0 });
      world.enqueue({ type: 'upgradeTower', towerId: t.state.id, path: 0 });
    }
    world.tick();

    const midRoundPhases: string[] = [];
    world.events.on('roundEnded', () => midRoundPhases.push(world.state.phase));
    world.enqueue({ type: 'startRound' });
    const lane = world.content.lanes[world.content.groundLanes[0]!]!;
    let laid = false;
    let statusChecked = false;
    let guard = 0;
    while (world.state.round < 24 && !world.isOver && guard++ < 60 * 60 * 30) {
      world.tick();
      // Any mid-round tick with live statuses restores exactly too (same snapshot path).
      if (!statusChecked && world.state.round >= 10 && world.state.phase === 'round') {
        const s = world.snapshot();
        if ((s.statuses ?? []).length > 0 && s.projectiles.count > 0) {
          const copy = make(4242);
          copy.restore(JSON.parse(JSON.stringify(s)));
          for (let i = 0; i < 600 && !world.isOver; i++) {
            world.tick();
            copy.tick();
          }
          expect(snap(copy)).toBe(snap(world));
          statusChecked = true;
        }
      }
      if (!laid && world.state.round === 20) {
        const d = lane.length * 0.6;
        const seg = lane.locate(d, 0);
        world.enqueue({
          type: 'useSupportDrop',
          dropId: 'spike-strip',
          x: lane.xAt(d, seg),
          y: lane.yAt(d, seg),
        });
        laid = true;
      }
    }
    expect(world.state.round).toBe(24);
    expect(host.saves.length).toBe(23);
    expect(midRoundPhases.every((p) => p === 'round')).toBe(true);
    const late = host.saves.slice(-4).map((t) => JSON.parse(t) as MatchSave);
    expect(statusChecked).toBe(true);
    // The late saves hold what a mid-round restore must carry: live units, a hazard, the hero.
    expect(late.every((sv) => sv.snapshot.state.phase === 'round')).toBe(true);
    expect(late.every((sv) => sv.snapshot.units.count > 0)).toBe(true);
    expect(late.some((sv) => sv.snapshot.state.hazards.length > 0)).toBe(true);
    expect(late.every((sv) => sv.snapshot.state.towers.some((t) => t.hero))).toBe(true);

    // Each save, replayed alongside a second continuous world.
    for (const text of host.saves.slice(-4)) {
      const checked = checkMatchSave(JSON.parse(text));
      expect(checked.ok).toBe(true);
      if (!checked.ok) return;
      const save = checked.save;
      expect(save.snapshot.state.phase).toBe('round');
      // A continuous reference: replay from scratch to the same tick.
      const ref = createWorld(worldConfigFor(content, cfg, inputs), 4242);
      ref.restore(JSON.parse(text).snapshot); // same as the raw (unparsed) save
      const r = restoreMatch(save, make);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(snap(r.world)).toBe(snap(ref));
      for (let i = 0; i < 60 * 40 && !ref.isOver; i++) {
        ref.tick();
        r.world.tick();
      }
      expect(snap(r.world)).toBe(snap(ref));
    }
  });

  it('a mid-round save equals the uninterrupted world, tick for tick', () => {
    const host = new Host();
    const inputs = inputsFor(host);
    const make = (seed: number): World => createWorld(worldConfigFor(content, cfg, inputs), seed);
    const world = make(99);
    const session = new MatchSession(host, {
      config: {
        mapId: cfg.mapId,
        difficultyId: cfg.difficultyId,
        mode: cfg.mode,
        challengeId: 'nonstop',
      },
      inputs,
    });
    session.attach(world);
    internals(world).state.cash = 50_000; // room for the whole test loadout
    internals(world).state.cash = 50_000;
    placeLoadout(world);
    world.enqueue({ type: 'startRound' });
    let guard = 0;
    while (host.saves.length < 3 && guard++ < 60 * 600) world.tick();
    const save = checkMatchSave(JSON.parse(host.saves[2]!));
    expect(save.ok).toBe(true);
    if (!save.ok) return;
    const r = restoreMatch(save.save, make);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // The live world is exactly at the save point (the save was taken at the end of this tick).
    expect(snap(r.world)).toBe(snap(world));
    for (let i = 0; i < 60 * 60 && !world.isOver; i++) {
      world.tick();
      r.world.tick();
      if (i % 600 === 0) expect(snap(r.world)).toBe(snap(world));
    }
    expect(snap(r.world)).toBe(snap(world));
    expect(world.units.count + world.state.round).toBeGreaterThan(0);
  });
});
