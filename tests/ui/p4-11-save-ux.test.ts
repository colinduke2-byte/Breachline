import { describe, expect, it } from 'vitest';
import {
  ALREADY_PAID_NOTICE,
  matchEndRows,
  REPLACE_CONFIRM,
  replaceConfirmText,
} from '../../src/game/ui/matchEnd/model';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { SAMPLE_SUMMARY_SANDBOX, SAMPLE_SUMMARY_WIN } from '../../src/meta/fixtures';

describe('P4-11 save UX', () => {
  it('already-paid summary shows "Rewards already received" and no reward rows', () => {
    const r = matchEndRows({ ...SAMPLE_SUMMARY_WIN, awarded: false, alreadyPaid: true });
    expect(r.awarded).toBe(false);
    expect(r.alreadyPaid).toBe(true);
    expect(r.notice).toBe('Rewards already received');
    expect(ALREADY_PAID_NOTICE).toBe('Rewards already received');
    expect(r.medal).toBeNull();
    expect(r.unlocks).toEqual([]);
    expect(r.tiers).toEqual([]);
  });

  it('a normal win and Sandbox are unchanged', () => {
    const win = matchEndRows(SAMPLE_SUMMARY_WIN);
    expect(win.awarded).toBe(true);
    expect(win.alreadyPaid).toBe(false);
    expect(win.notice).toBeNull();
    const sb = matchEndRows(SAMPLE_SUMMARY_SANDBOX);
    expect(sb.alreadyPaid).toBe(false);
    expect(sb.notice).toBe('Sandbox: no rewards');
  });

  it('replace-confirm text names the map and round; buttons are touch sized', () => {
    expect(REPLACE_CONFIRM.title).toBe('Replace your saved match?');
    expect(replaceConfirmText({ mapName: 'Dustfall Mine', round: 7 })).toBe(
      'Dustfall Mine, Round 7',
    );
    expect(REPLACE_CONFIRM.buttonH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(REPLACE_CONFIRM.buttonW).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});
