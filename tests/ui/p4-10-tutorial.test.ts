import { describe, expect, it } from 'vitest';
import { CREDITS, GAME_VERSION, TUTORIAL_STEPS, TUTORIAL_UI, creditsLines } from '@data/tutorial';
import {
  type FlowState,
  currentHint,
  initialFlow,
  isFinished,
  shouldRunTutorial,
  skipStep,
  stepFlow,
  type TutorialSnapshot,
} from '../../src/game/ui/tutorial/flow';
import { isTutorialDone, setTutorialDone } from '../../src/game/ui/tutorial/store';

const base: TutorialSnapshot = {
  phase: 'build',
  placing: null,
  towers: 0,
  speed: 1,
  selected: null,
};
const snap = (p: Partial<TutorialSnapshot>): TutorialSnapshot => ({ ...base, ...p });
const sel = (targeting = 'first', owned = 0, hasTargeting = true) => ({
  hasTargeting,
  targeting,
  owned,
});

describe('tutorial flow', () => {
  it('has five steps in the card order', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'place',
      'start',
      'upgrade',
      'target',
      'speed',
    ]);
  });

  it('every step has a touch and a mouse text for each variant', () => {
    for (const step of TUTORIAL_STEPS) {
      expect(Object.keys(step.texts).length).toBeGreaterThan(0);
      for (const t of Object.values(step.texts)) {
        expect(t.touch.length).toBeGreaterThan(5);
        expect(t.mouse.length).toBeGreaterThan(5);
        expect(t.touch).not.toBe(t.mouse);
      }
    }
  });

  it('place: card hint, then ghost hint, completes when a tower exists', () => {
    let s = initialFlow();
    expect(currentHint(s, base)).toMatchObject({ step: 'place', sub: 'card', n: 1 });
    expect(currentHint(s, snap({ placing: 'pulse-turret' }))).toMatchObject({ sub: 'ghost' });
    s = stepFlow(s, snap({ placing: 'pulse-turret' }));
    expect(s.index).toBe(0);
    s = stepFlow(s, snap({ towers: 1 }));
    expect(currentHint(s, snap({ towers: 1 }))).toMatchObject({ step: 'start' });
  });

  it('runs the whole flow from live snapshots', () => {
    let s = stepFlow(initialFlow(), snap({ towers: 1 }));
    s = stepFlow(s, snap({ towers: 1, phase: 'round' }));
    expect(currentHint(s, snap({ towers: 1, phase: 'round' }))).toMatchObject({
      step: 'upgrade',
      sub: 'select',
    });
    const picked = snap({ towers: 1, phase: 'round', selected: sel() });
    expect(currentHint(s, picked)).toMatchObject({ step: 'upgrade', sub: 'act' });
    s = stepFlow(s, snap({ towers: 1, phase: 'round', selected: sel('first', 1) }));
    // target step captures the base mode, then completes on a change
    const t1 = snap({ towers: 1, phase: 'round', selected: sel('first', 1) });
    s = stepFlow(s, t1);
    expect(s.baseTargeting).toBe('first');
    expect(currentHint(s, t1)).toMatchObject({ step: 'target', sub: 'act' });
    s = stepFlow(s, snap({ towers: 1, phase: 'round', selected: sel('last', 1) }));
    expect(currentHint(s, snap({ phase: 'round' }))).toMatchObject({ step: 'speed', sub: 'round' });
    expect(currentHint(s, snap({ phase: 'build' }))).toMatchObject({ sub: 'build' });
    s = stepFlow(s, snap({ towers: 1, phase: 'round', speed: 2 }));
    expect(isFinished(s)).toBe(true);
    expect(currentHint(s, base)).toBeNull();
  });

  it('target step is skipped for a tower without targeting', () => {
    let s: FlowState = { index: 3, baseTargeting: null };
    s = stepFlow(s, snap({ towers: 1, selected: sel('first', 0, false) }));
    expect(s.index).toBe(4);
  });

  it('Next skips a step; skipping past the end finishes', () => {
    let s = initialFlow();
    for (let i = 0; i < 5; i++) s = skipStep(s);
    expect(isFinished(s)).toBe(true);
    expect(skipStep(s).index).toBe(5);
  });
});

describe('tutorial eligibility', () => {
  const easy = {
    hasConfig: true,
    mapId: TUTORIAL_UI.mapId,
    difficultyId: TUTORIAL_UI.difficultyId,
    mode: 'standard',
    resume: false,
    done: false,
    forced: false,
  };
  it('runs on the first Easy Dustfall standard game', () => {
    expect(shouldRunTutorial(easy)).toBe(true);
  });
  it('not when done, resumed, another map/difficulty, sandbox or a direct start', () => {
    expect(shouldRunTutorial({ ...easy, done: true })).toBe(false);
    expect(shouldRunTutorial({ ...easy, resume: true })).toBe(false);
    expect(shouldRunTutorial({ ...easy, mapId: 'verdant-hollow' })).toBe(false);
    expect(shouldRunTutorial({ ...easy, difficultyId: 'medium' })).toBe(false);
    expect(shouldRunTutorial({ ...easy, mode: 'sandbox' })).toBe(false);
    expect(shouldRunTutorial({ ...easy, hasConfig: false })).toBe(false);
  });
  it('?tutorial=1 forces it, but never over a resumed match', () => {
    expect(shouldRunTutorial({ ...easy, done: true, forced: true, mapId: 'x' })).toBe(true);
    expect(shouldRunTutorial({ ...easy, forced: true, resume: true })).toBe(false);
  });
});

describe('tutorialDone flag', () => {
  const mem = (): {
    data: Map<string, string>;
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
  } => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
    };
  };
  it('defaults to false, persists and can be re-enabled', () => {
    const st = mem();
    expect(isTutorialDone(st)).toBe(false);
    setTutorialDone(true, st);
    expect(isTutorialDone(st)).toBe(true);
    setTutorialDone(false, st);
    expect(isTutorialDone(st)).toBe(false);
  });
  it('survives garbage and missing or throwing storage', () => {
    const st = mem();
    st.setItem(TUTORIAL_UI.storageKey, '{nope');
    expect(isTutorialDone(st)).toBe(false);
    expect(isTutorialDone(null)).toBe(false);
    expect(() => setTutorialDone(true, null)).not.toThrow();
    const bad = {
      getItem: (): string | null => {
        throw new Error('denied');
      },
      setItem: (): void => {
        throw new Error('full');
      },
    };
    expect(isTutorialDone(bad)).toBe(false);
    expect(() => setTutorialDone(true, bad)).not.toThrow();
  });
});

describe('credits', () => {
  it('lists title, Made with Claude, tech, generated note and version', () => {
    const text = creditsLines().join('\n');
    expect(CREDITS.title).toBe('CREDITS');
    expect(text).toContain('Made with Claude');
    for (const t of ['Phaser', 'Vite', 'TypeScript']) expect(text).toContain(t);
    expect(text).toContain('Original art, sound and music generated for this project');
    expect(text).toContain(GAME_VERSION);
  });
});
