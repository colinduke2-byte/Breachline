/**
 * G7 F1: Graphics Auto. Persisted verdict (device hint), build-phase measuring (feed is phase
 * agnostic), no re-raise in the match that dropped, and the steady-30-fps-cap probe.
 */
import { describe, expect, it } from 'vitest';
import { AUTO_GRAPHICS } from '@game/config';
import { AutoGraphics, type AutoGraphicsSession } from '@game/loop/autoGraphics';
import {
  AUTO_HINT,
  freshAutoSession,
  loadAutoSession,
  parseAutoHint,
  saveAutoSession,
  type HintStorage,
} from '@game/loop/autoGraphicsHint';

const OPTS = { ...AUTO_GRAPHICS };

function feed(a: AutoGraphics, frameMs: number, ms: number): string[] {
  const out: string[] = [];
  for (let t = 0; t < ms; t += frameMs) {
    const s = a.feed(frameMs);
    if (s) out.push(s);
  }
  return out;
}

/** Feeds a repeating pattern of frame intervals for `ms`. */
function feedPattern(a: AutoGraphics, pattern: readonly number[], ms: number): string[] {
  const out: string[] = [];
  let t = 0;
  let i = 0;
  while (t < ms) {
    const f = pattern[i++ % pattern.length]!;
    t += f;
    const s = a.feed(f);
    if (s) out.push(s);
  }
  return out;
}

class MemStorage implements HintStorage {
  m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

const NOW = 1_800_000_000_000;

describe('G7 F1 Graphics Auto: shipped options', () => {
  it('drops at ~45 fps, raises at ~55 fps, has a cap band around 30 fps', () => {
    expect(AUTO_GRAPHICS.dropAboveMs).toBeLessThan(AUTO_GRAPHICS.capP50MinMs);
    expect(AUTO_GRAPHICS.capP50MinMs).toBeLessThanOrEqual(1000 / 30);
    expect(AUTO_GRAPHICS.capP50MaxMs).toBeGreaterThanOrEqual(1000 / 30);
    expect(AUTO_GRAPHICS.raiseBelowMs).toBeGreaterThan(1000 / 60);
  });

  it('a slow phone drops within warm-up + one window of the match start (no round needed)', () => {
    // the scene feeds every unpaused frame from create(): build phase included
    const a = new AutoGraphics(OPTS, freshAutoSession());
    let t = 0;
    let at = -1;
    const pattern = [17, 34, 17, 34, 50]; // a struggling 60 Hz device: irregular, p95 ~ 50 ms
    for (let i = 0; t < 20_000; i++) {
      const f = pattern[i % pattern.length]!;
      t += f;
      if (a.feed(f) === 'low') {
        at = t;
        break;
      }
    }
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(OPTS.warmupMs + OPTS.windowMs + 100);
  });
});

describe('G7 F1: no re-raise within the match that dropped', () => {
  it('stays Low for the rest of the match even when Low runs at 60 fps', () => {
    const s: AutoGraphicsSession = freshAutoSession();
    const a = new AutoGraphics(OPTS, s);
    expect(feedPattern(a, [17, 34, 50], 6000)).toEqual(['low']);
    expect(feed(a, 16.7, 120_000)).toEqual([]);
    expect(a.low).toBe(true);
  });

  it('the next match may raise once Low has headroom; maxDrops then sticks', () => {
    const s = freshAutoSession();
    feedPattern(new AutoGraphics(OPTS, s), [17, 34, 50], 6000);
    const next = new AutoGraphics(OPTS, s);
    expect(feed(next, 16.7, 30_000)).toEqual(['high']);
    expect(feedPattern(next, [17, 34, 50], 6000)).toEqual(['low']);
    expect(s.drops).toBe(OPTS.maxDrops);
    expect(feed(new AutoGraphics(OPTS, s), 16.7, 60_000)).toEqual([]);
  });
});

describe('G7 F1: steady 30 fps cap (iOS Low Power Mode) is not a struggle', () => {
  it('probes Low once; Low equally capped -> back to High and stays High', () => {
    const s = freshAutoSession();
    const a = new AutoGraphics(OPTS, s);
    // High at a steady 33.3 ms: probe (no toast)
    expect(feed(a, 33.4, OPTS.warmupMs + OPTS.windowMs + 200)).toEqual(['probe']);
    expect(a.low).toBe(true);
    expect(a.probing).toBe(true);
    // Low is capped the same way: back to High, no drop counted
    expect(feed(a, 33.4, OPTS.warmupMs + OPTS.windowMs + 200)).toEqual(['high']);
    expect(a.low).toBe(false);
    expect(s.drops).toBe(0);
    expect(s.capped).toBe(true);
    // ...and steady capped windows are ignored for the rest of the page load
    expect(feed(a, 33.4, 60_000)).toEqual([]);
    expect(feed(new AutoGraphics(OPTS, s), 33.4, 60_000)).toEqual([]);
    expect(s.low).toBe(false);
  });

  it('probe where Low is faster: it was a struggle, the probe becomes a real drop', () => {
    const s = freshAutoSession();
    const a = new AutoGraphics(OPTS, s);
    expect(feed(a, 33.4, OPTS.warmupMs + OPTS.windowMs + 200)).toEqual(['probe']);
    expect(feed(a, 16.7, OPTS.warmupMs + OPTS.windowMs + 200)).toEqual(['low']);
    expect(s.drops).toBe(1);
    expect(feed(a, 16.7, 60_000)).toEqual([]); // no raise in this match
  });

  it('a jittery 30 fps (a struggling 60 Hz device) drops straight away', () => {
    const a = new AutoGraphics(OPTS, freshAutoSession());
    expect(feedPattern(a, [17, 50, 17, 34, 50, 17], 6000)).toEqual(['low']);
  });

  it('a known cap does not hide a real struggle at a slower rate', () => {
    const s = { ...freshAutoSession(), capped: true };
    const a = new AutoGraphics(OPTS, s);
    expect(feed(a, 50, 6000)).toEqual(['low']); // steady 20 fps: outside the cap band
  });

  it('120 Hz and 60 Hz devices stay High', () => {
    expect(feed(new AutoGraphics(OPTS, freshAutoSession()), 8.3, 30_000)).toEqual([]);
    expect(feed(new AutoGraphics(OPTS, freshAutoSession()), 16.7, 30_000)).toEqual([]);
  });
});

describe('G7 F1: the verdict persists across launches', () => {
  it('a drop is saved and the next launch starts on Low', () => {
    const st = new MemStorage();
    const s = loadAutoSession(st, NOW);
    expect(s.low).toBe(false);
    const a = new AutoGraphics(OPTS, s);
    const sw = feedPattern(a, [17, 34, 50], 6000);
    expect(sw).toEqual(['low']);
    saveAutoSession(st, s, NOW);
    const next = loadAutoSession(st, NOW + 60_000);
    expect(next).toEqual({ low: true, drops: 1, capped: false });
    expect(new AutoGraphics(OPTS, next).low).toBe(true);
  });

  it('a stale, other-version or garbled hint re-probes from High', () => {
    const good = { v: AUTO_HINT.version, low: true, drops: 2, at: NOW };
    expect(parseAutoHint(JSON.stringify(good), NOW + 1000)).toEqual(good);
    expect(parseAutoHint(JSON.stringify(good), NOW + AUTO_HINT.reprobeAfterMs + 1)).toBeNull();
    expect(parseAutoHint(JSON.stringify({ ...good, v: AUTO_HINT.version + 1 }), NOW)).toBeNull();
    expect(parseAutoHint(JSON.stringify({ ...good, drops: -1 }), NOW)).toBeNull();
    expect(parseAutoHint(JSON.stringify({ ...good, at: NOW + 5000 }), NOW)).toBeNull(); // clock moved back
    expect(parseAutoHint('{nope', NOW)).toBeNull();
    expect(parseAutoHint('null', NOW)).toBeNull();
    expect(parseAutoHint(null, NOW)).toBeNull();
  });

  it('the capped flag is per page load and never stored', () => {
    const st = new MemStorage();
    saveAutoSession(st, { low: false, drops: 0, capped: true }, NOW);
    expect(JSON.parse(st.getItem(AUTO_HINT.key)!)).not.toHaveProperty('capped');
    expect(loadAutoSession(st, NOW).capped).toBe(false);
  });

  it('throwing or missing storage is harmless', () => {
    const bad: HintStorage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadAutoSession(bad, NOW)).toEqual(freshAutoSession());
    expect(() => saveAutoSession(bad, freshAutoSession(), NOW)).not.toThrow();
    expect(loadAutoSession(null, NOW)).toEqual(freshAutoSession());
  });
});
