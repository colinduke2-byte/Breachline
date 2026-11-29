import { describe, expect, it } from 'vitest';
import { standardContent } from '@data/standard';
import {
  DEFAULT_MATCH_CONFIG,
  buildMatchContent,
  matchConfigFromParams,
  startsDirectly,
  worldConfigFor,
} from '@game/matchContent';
import { SimUiPort } from '@game/ui/simPort';
import { createWorld, type World } from '@sim/world';

const q = (s: string): URLSearchParams => new URLSearchParams(s);

describe('P2-23 match config', () => {
  it('params pick map, difficulty and mode; unknown values fall back to the defaults', () => {
    expect(matchConfigFromParams(q(''), standardContent)).toEqual(DEFAULT_MATCH_CONFIG);
    expect(
      matchConfigFromParams(q('map=rimeholm-colony&difficulty=hard&mode=sandbox'), standardContent),
    ).toEqual({ mapId: 'rimeholm-colony', difficultyId: 'hard', mode: 'sandbox' });
    expect(
      matchConfigFromParams(q('map=nope&difficulty=nope&mode=challenge'), standardContent),
    ).toEqual(DEFAULT_MATCH_CONFIG);
  });

  it('dev flags skip the menu; a bare URL does not', () => {
    expect(startsDirectly(q(''))).toBe(false);
    expect(startsDirectly(q('scene=game'))).toBe(true);
    for (const f of ['seed=1', 'stress=300', 'debug=1', 'touch=0', 'map=x', 'mode=sandbox']) {
      expect(startsDirectly(q(f))).toBe(true);
    }
    expect(startsDirectly(q('scene=hud-preview'))).toBe(false);
  });

  it('default content keeps each difficulty final round (40/60/80), no authored cap', () => {
    const c = buildMatchContent(standardContent);
    // P5-41: the Boss Rush mode difficulty (25) follows the three Standard ones; P5-64 appends
    // more mode difficulties, so this pins the first four only.
    expect(c.difficulties.slice(0, 4).map((d) => d.finalRound)).toEqual([40, 60, 80, 25]);
  });

  it('every map x difficulty creates a world with the freeplay generator wired', () => {
    const content = buildMatchContent(standardContent);
    for (const m of content.maps) {
      for (const d of content.difficulties) {
        const w = createWorld(
          worldConfigFor(content, { mapId: m.id, difficultyId: d.id, mode: 'standard' }),
          1,
        );
        expect(w.mode).toBe('standard');
        expect(w.state.lives).toBe(d.lives);
        expect(w.state.cash).toBe(d.startCash);
        expect(w.content.difficulty.finalRound).toBe(d.finalRound);
      }
    }
  });

  it('the freeplay generator is wired and makes rounds past the authored set', () => {
    const content = buildMatchContent(standardContent);
    const authored = content.roundSets[0]!.rounds.length;
    const cfg = worldConfigFor(content, DEFAULT_MATCH_CONFIG);
    expect(cfg.rules).toBeUndefined();
    const r = cfg.roundGenerator!(authored + 1, content.rules, 1);
    expect(r.round).toBe(authored + 1);
    expect(r.groups.length).toBeGreaterThan(0);
  });

  it('sandbox: infinite cash and lives, rounds keep coming with no towers', () => {
    const content = buildMatchContent(standardContent);
    const w = createWorld(
      worldConfigFor(content, { mapId: 'dustfall-mine', difficultyId: 'easy', mode: 'sandbox' }),
      3,
    );
    const cash0 = w.state.cash;
    w.enqueue({ type: 'placeTower', towerType: 'pulse-turret', x: 300, y: 265 });
    w.tick();
    expect(w.towerList()).toHaveLength(1);
    expect(w.state.cash).toBe(cash0);
    const target = 8;
    let guard = 0;
    while (w.state.round < target && guard++ < 400_000) {
      if (w.state.phase === 'build') {
        w.enqueue({ type: 'startRound' });
        w.enqueue({ type: 'setSpeed', speed: 3 });
      }
      w.tick();
    }
    expect(w.state.round).toBeGreaterThanOrEqual(target);
    expect(w.state.phase).not.toBe('lost');
    expect(w.state.lives).toBe(w.content.difficulty.lives);
  });
});

describe('P2-23 win -> Continue (Freeplay)', () => {
  function wonPort(): { port: SimUiPort; world: () => World } {
    const content = buildMatchContent(standardContent, { finalRound: 2 });
    let seed = 5;
    const port = new SimUiPort({
      createWorld: () =>
        createWorld(
          worldConfigFor(content, {
            mapId: 'dustfall-mine',
            difficultyId: 'easy',
            mode: 'standard',
          }),
          seed++,
        ),
      toastMs: 1000,
      softRefreshMs: 100,
      popsRefreshMs: 100,
    });
    const w = port.world;
    let guard = 0;
    while (!w.isOver && guard++ < 200_000) {
      if (w.state.phase === 'build') w.enqueue({ type: 'startRound' });
      w.tick();
    }
    port.update(200);
    return { port, world: () => port.world };
  }

  it('a standard win offers Continue; the port action starts freeplay and clears the result', () => {
    const { port, world } = wonPort();
    const vm = port.getViewModel();
    expect(vm.phase).toBe('won');
    expect(vm.result?.won).toBe(true);
    expect(vm.result?.canContinueFreeplay).toBe(true);
    port.continueFreeplay();
    world().tick();
    port.update(200);
    expect(world().state.freeplay).toBe(true);
    expect(world().state.phase).toBe('build');
    expect(port.getViewModel().result).toBeNull();
    // the next round (past the final round) is generated and can start
    expect(world().check({ type: 'startRound' }).ok).toBe(true);
  });

  it('a loss never offers Continue; sandbox has no win to continue from', () => {
    const content = buildMatchContent(standardContent);
    const w = createWorld(
      worldConfigFor(content, { mapId: 'dustfall-mine', difficultyId: 'hard', mode: 'standard' }),
      2,
    );
    expect(w.check({ type: 'continueFreeplay' })).toEqual({
      ok: false,
      reason: 'freeplayUnavailable',
    });
  });

  it('sandbox skip-to-round works past the authored rounds (the generator is wired)', () => {
    const content = buildMatchContent(standardContent);
    const authored = content.roundSets[0]!.rounds.length;
    const w = createWorld(
      worldConfigFor(content, { mapId: 'dustfall-mine', difficultyId: 'hard', mode: 'sandbox' }),
      5,
    );
    const ok = (round: number) => {
      let res: { ok: boolean; reason: string | null } | undefined;
      const off = w.events.on('commandResult', (e) => (res = e));
      w.enqueue({ type: 'sandboxSkipToRound', round });
      w.tick();
      off();
      return res!;
    };
    for (const round of [authored + 1, 150])
      expect(ok(round)).toMatchObject({ ok: true, reason: null });
    w.enqueue({ type: 'startRound' });
    w.tick();
    expect(w.state.round).toBe(150);
    expect(w.state.phase).toBe('round');
  });
});
