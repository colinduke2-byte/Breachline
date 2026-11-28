/**
 * Pure tutorial step machine (P4-10). No Phaser: it maps a small game snapshot to the current
 * step and a variant (which text to show). Texts and step order come from `@data/tutorial`.
 */
import { TUTORIAL_STEPS, TUTORIAL_UI, type TutorialStepId } from '@data/tutorial';

export interface TutorialSnapshot {
  phase: 'build' | 'round' | 'won' | 'lost';
  placing: string | null;
  towers: number;
  speed: number;
  selected: null | { hasTargeting: boolean; targeting: string; owned: number };
}

export interface FlowState {
  /** Index into TUTORIAL_STEPS; `TUTORIAL_STEPS.length` means finished. */
  index: number;
  /** Targeting mode seen when the target step first had a selection. */
  baseTargeting: string | null;
}

export interface Hint {
  step: TutorialStepId;
  /** Key into the step's `texts`. */
  sub: string;
  /** 1-based position for the "n / total" label. */
  n: number;
}

export function initialFlow(): FlowState {
  return { index: 0, baseTargeting: null };
}

export function isFinished(s: FlowState): boolean {
  return s.index >= TUTORIAL_STEPS.length;
}

/** The player pressed Next: leave the current step. */
export function skipStep(s: FlowState): FlowState {
  return { index: Math.min(TUTORIAL_STEPS.length, s.index + 1), baseTargeting: null };
}

function stepDone(id: TutorialStepId, s: FlowState, snap: TutorialSnapshot): boolean {
  switch (id) {
    case 'place':
      return snap.towers >= 1;
    case 'start':
      return snap.phase === 'round';
    case 'upgrade':
      return snap.selected !== null && snap.selected.owned >= 1;
    case 'target':
      if (!snap.selected) return false;
      if (!snap.selected.hasTargeting) return true; // nothing to teach on this tower
      return s.baseTargeting !== null && snap.selected.targeting !== s.baseTargeting;
    case 'speed':
      return snap.speed > 1;
  }
}

/** Advance over every step the snapshot already completes (usually one at most). */
export function stepFlow(s: FlowState, snap: TutorialSnapshot): FlowState {
  let cur = s;
  for (let guard = 0; guard < TUTORIAL_STEPS.length; guard++) {
    const def = TUTORIAL_STEPS[cur.index];
    if (!def) break;
    if (def.id === 'target' && cur.baseTargeting === null && snap.selected?.hasTargeting) {
      cur = { ...cur, baseTargeting: snap.selected.targeting };
    }
    if (!stepDone(def.id, cur, snap)) break;
    cur = skipStep(cur);
  }
  return cur;
}

/** Which text to show now, or null when finished. */
export function currentHint(s: FlowState, snap: TutorialSnapshot): Hint | null {
  const def = TUTORIAL_STEPS[s.index];
  if (!def) return null;
  const n = s.index + 1;
  switch (def.id) {
    case 'place':
      return { step: def.id, sub: snap.placing !== null ? 'ghost' : 'card', n };
    case 'start':
      return { step: def.id, sub: 'go', n };
    case 'upgrade':
      return { step: def.id, sub: snap.selected ? 'act' : 'select', n };
    case 'target':
      return { step: def.id, sub: snap.selected ? 'act' : 'select', n };
    case 'speed':
      return { step: def.id, sub: snap.phase === 'build' ? 'build' : 'round', n };
  }
}

/** Number of steps (for the "n / total" label). */
export const STEP_COUNT = TUTORIAL_STEPS.length;

export interface EligibilityInput {
  hasConfig: boolean;
  mapId?: string;
  difficultyId?: string;
  mode?: string;
  resume: boolean;
  done: boolean;
  /** `?tutorial=1` (dev / e2e): run on any non-resumed match. */
  forced: boolean;
}

/** The tutorial runs on the first Easy Dustfall standard game (never on a resumed match). */
export function shouldRunTutorial(i: EligibilityInput): boolean {
  if (i.resume) return false;
  if (i.forced) return true;
  if (i.done || !i.hasConfig) return false;
  return (
    i.mode === 'standard' &&
    i.mapId === TUTORIAL_UI.mapId &&
    i.difficultyId === TUTORIAL_UI.difficultyId
  );
}
