import { describe, expect, it } from 'vitest';
import { EventQueue, type SimEvent } from '@sim/events';

describe('EventQueue', () => {
  it('queues until flush and dispatches in emission order', () => {
    const q = new EventQueue();
    const seen: SimEvent[] = [];
    q.onAny((e) => seen.push({ ...e }));
    const a = q.push('roundStarted');
    a.round = 1;
    const b = q.push('cashChanged');
    b.cash = 10;
    b.delta = 10;
    b.reason = 'pop';
    const c = q.push('roundStarted');
    c.round = 2;
    expect(seen).toHaveLength(0);
    q.flush();
    expect(seen.map((e) => e.type)).toEqual(['roundStarted', 'cashChanged', 'roundStarted']);
    expect(seen[2]).toMatchObject({ round: 2 });
    expect(q.pending).toBe(0);
  });

  it('reuses pooled payloads across flushes (no steady-state allocation)', () => {
    const q = new EventQueue();
    const first = q.push('roundEnded');
    q.flush();
    const second = q.push('roundEnded');
    expect(second).toBe(first);
  });

  it('typed listeners only receive their type; unsubscribe works', () => {
    const q = new EventQueue();
    const rounds: number[] = [];
    const off = q.on('roundStarted', (e) => rounds.push(e.round));
    q.push('gameWon').round = 9;
    q.push('roundStarted').round = 3;
    q.flush();
    off();
    q.push('roundStarted').round = 4;
    q.flush();
    expect(rounds).toEqual([3]);
  });

  it('forbids emitting during flush', () => {
    const q = new EventQueue();
    q.on('roundStarted', () => q.push('gameWon'));
    q.push('roundStarted');
    expect(() => q.flush()).toThrow(/during flush/);
    // queue is reset even after a throwing listener
    expect(q.pending).toBe(0);
  });
});
