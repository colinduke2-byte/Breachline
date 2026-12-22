/**
 * Motion helpers (P5-51): Reduce-motion preference, scene fade transitions, the button press
 * spring and count-up text. Pure math is exported for tests; the Phaser helpers only touch the
 * scene they are given.
 *
 * Reduce motion (P5-58): `Settings.reduceMotion` (null = follow the OS `prefers-reduced-motion`,
 * a boolean = the player's choice). `readReduceMotion` resolves it; it stays defensive about the
 * input because callers pass partial settings objects.
 */
import type Phaser from 'phaser';
import { SettingsStore } from '@meta/settings';
import { JUICE } from '../views/juiceConfig';

// ------------------------------------------------------------------ preferences

export interface MotionPrefs {
  /** Reduce motion: no slides, zooms, shakes, flashes or springs; count-ups snap. */
  reduce: boolean;
  /** Graphics: Low. */
  low: boolean;
}

let prefs: MotionPrefs = { reduce: false, low: false };

export function motionPrefs(): Readonly<MotionPrefs> {
  return prefs;
}

export function setMotionPrefs(next: Partial<MotionPrefs>): void {
  prefs = { ...prefs, ...next };
}

/** `Settings.reduceMotion` when it is a boolean (the player's choice), else the OS preference. */
export function readReduceMotion(settings: unknown, osPrefersReduced: boolean): boolean {
  if (typeof settings === 'object' && settings !== null) {
    const v = (settings as { reduceMotion?: unknown }).reduceMotion;
    if (typeof v === 'boolean') return v;
  }
  return osPrefersReduced;
}

/** Browser `prefers-reduced-motion` (false outside a browser). */
export function osPrefersReducedMotion(): boolean {
  try {
    return (
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  } catch {
    return false;
  }
}

// G5 F7 begin: Auto's effective level. `Game.applyGraphics` pushes `graphicsLow()` here (see
// docs/requests.md), so Auto that dropped to Low also gets Low motion (no boss-death shake or
// debris); a later settings change keeps it until Auto is told otherwise.
let effectiveLow = false;

/** The effective graphics level (manual Low, or Auto having dropped): Low motion budgets. */
export function setEffectiveLow(low: boolean): void {
  effectiveLow = low;
  setMotionPrefs({ low });
}
// G5 F7 end

/** Derive and store the prefs from a settings object (`graphics`, optional `reduceMotion`). */
export function applySettingsToMotion(settings: { graphics?: string }): void {
  setMotionPrefs({
    reduce: readReduceMotion(settings, osPrefersReducedMotion()),
    low: settings.graphics === 'low' || effectiveLow, // G5 F7
  });
}

// ------------------------------------------------------------------ pure math

/** Transition length in ms: capped at `maxMs`, 0 under Reduce motion. */
export function transitionMs(kind: 'in' | 'out', reduce: boolean): number {
  if (reduce) return 0;
  const T = JUICE.transition;
  return Math.min(T.maxMs, kind === 'in' ? T.inMs : T.outMs);
}

/** Press spring scale at `ms` since release: starts at `down`, overshoots 1 once, settles. */
export function springScale(ms: number): number {
  const P = JUICE.press;
  if (ms >= P.upMs) return 1;
  const t = ms < 0 ? 0 : ms / P.upMs;
  // easeOutBack from `down` to 1
  const c1 = 1.9;
  const c3 = c1 + 1;
  const e = 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  return P.down + (1 - P.down) * e;
}

/**
 * Replaces the `nth` (default first) number in `template` (digits with optional thousands commas)
 * by `round(target * t)` (t in [0,1]) with the same formatting: "Pops 12,400" -> "Pops 6,200" at 0.5.
 */
export function countUpText(template: string, t: number, nth = 0): string {
  const all = [...template.matchAll(/\d[\d,]*/g)];
  const m = all[nth];
  if (!m) return template;
  const target = Number(m[0].replace(/,/g, ''));
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  const v = Math.round(target * c);
  const shown = m[0].includes(',') || target >= 1000 ? v.toLocaleString('en-US') : String(v);
  const at = m.index ?? 0;
  return template.slice(0, at) + shown + template.slice(at + m[0].length);
}

// ------------------------------------------------------------------ Phaser helpers

/** True when scene fades should run: motion allowed and not under browser automation. */
function transitionsOn(): boolean {
  if (prefs.reduce) return false;
  // e2e / screenshots run under webdriver: they get instant scene changes (like the low-tier toast)
  return !(typeof navigator !== 'undefined' && navigator.webdriver);
}

/**
 * Fades the scene in and makes its `scene.start()` calls fade out first (<= 250 ms, a tap or key
 * during the fade skips it). Call once at the top of a scene's `create()` (`// P5-51`). Undone on
 * the scene's shutdown. No-op under Reduce motion or automation.
 */
export function installSceneTransitions(scene: Phaser.Scene): void {
  applySettingsToMotion(new SettingsStore().get()); // pick up a Reduce-motion change made last scene
  if (!transitionsOn()) return;
  const cam = scene.cameras.main;
  const [r, g, b] = JUICE.transition.color;
  const inMs = transitionMs('in', false);
  if (inMs > 0) cam.fadeIn(inMs, r, g, b);

  const sp = scene.scene;
  const original = sp.start;
  let leaving = false;
  sp.start = ((key?: string, data?: object) => {
    const outMs = transitionMs('out', prefs.reduce);
    if (leaving) return sp;
    if (outMs <= 0 || !scene.sys.isActive()) return original.call(sp, key, data);
    leaving = true;
    let went = false;
    const go = (): void => {
      if (went) return;
      went = true;
      scene.input.off('pointerdown', go);
      scene.input.keyboard?.off('keydown', go);
      cam.off('camerafadeoutcomplete', go);
      original.call(sp, key, data);
    };
    cam.fadeOut(outMs, r, g, b);
    cam.once('camerafadeoutcomplete', go);
    scene.input.once('pointerdown', go); // skippable
    scene.input.keyboard?.once('keydown', go);
    return sp;
  }) as typeof sp.start;
  scene.events.once('shutdown', () => {
    sp.start = original;
  });
}

/**
 * Opt-in press feel for a container-based button (what `makeButton` returns): finds its
 * interactive child and scales the container about its CENTRE down on press, springing back with
 * a small overshoot on release. Replaces nothing: the widget's own handlers still run.
 * Only the match-end panel uses it today (docs/BACKLOG.md: give every button the same feel).
 */
export function addPressSpring(scene: Phaser.Scene, c: Phaser.GameObjects.Container): void {
  const hit = c.list.find((o) => o.input) as Phaser.GameObjects.Zone | undefined;
  if (!hit) return;
  const cx = hit.x;
  const cy = hit.y;
  const bx = c.x;
  const by = c.y;
  let tween: Phaser.Tweens.Tween | null = null;
  const apply = (s: number): void => {
    c.setScale(s);
    c.setPosition(bx + cx * (1 - s), by + cy * (1 - s));
  };
  const down = (): void => {
    if (prefs.reduce) return;
    tween?.stop();
    tween = scene.tweens.addCounter({
      from: 1,
      to: JUICE.press.down,
      duration: JUICE.press.downMs,
      onUpdate: (tw) => apply(tw.getValue() ?? 1),
    });
  };
  const up = (): void => {
    if (prefs.reduce) {
      apply(1);
      return;
    }
    tween?.stop();
    tween = scene.tweens.addCounter({
      from: 0,
      to: JUICE.press.upMs,
      duration: JUICE.press.upMs,
      onUpdate: (tw) => apply(springScale(tw.getValue() ?? 0)),
      onComplete: () => apply(1),
    });
  };
  hit.on('pointerdown', down);
  hit.on('pointerup', up);
  hit.on('pointerout', up);
}

/**
 * Counts the `nth` number in `template` up from 0 into `text` over `ms` (after `delayMs`).
 * Snaps straight to the final text under Reduce motion, `instant`, or a template without digits.
 * Returns the tween (to stop it) or null when it snapped.
 */
export function countUpInto(
  scene: Phaser.Scene,
  text: Phaser.GameObjects.Text,
  template: string,
  ms: number,
  delayMs: number,
  instant: boolean,
  nth = 0,
): Phaser.Tweens.Tween | null {
  if (instant || prefs.reduce || ![...template.matchAll(/\d[\d,]*/g)][nth]) {
    text.setText(template);
    return null;
  }
  text.setText(countUpText(template, 0, nth));
  return scene.tweens.addCounter({
    from: 0,
    to: 1,
    duration: ms,
    delay: delayMs,
    ease: 'Cubic.easeOut',
    onUpdate: (tw) => text.setText(countUpText(template, tw.getValue() ?? 1, nth)),
    onComplete: () => text.setText(template),
  });
}
