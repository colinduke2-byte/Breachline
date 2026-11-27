import { describe, expect, it } from 'vitest';
import { PLACEMENT_TEXT, REJECT_TEXT, rejectText, resultText } from '@game/ui/rejectText';
import { OK, reject } from '@sim/commands';

describe('rejection → toast text', () => {
  it('has short, non-empty copy for every reason and issue', () => {
    for (const t of [...Object.values(REJECT_TEXT), ...Object.values(PLACEMENT_TEXT)]) {
      expect(t.length).toBeGreaterThan(0);
      expect(t.length).toBeLessThanOrEqual(32); // fits a toast on a phone
      expect(t).not.toMatch(/[A-Z][a-z]+[A-Z]/); // no camelCase ids leaking through
    }
  });
  it('uses the placement detail when present', () => {
    expect(rejectText('invalidPlacement', 'onPath')).toBe("Can't build on the path");
    expect(rejectText('invalidPlacement')).toBe("Can't build here");
    expect(rejectText('insufficientCash')).toBe('Not enough cash');
    expect(rejectText('pathCapped')).toBe('Path capped');
  });
  it('resultText is null on success', () => {
    expect(resultText(OK)).toBeNull();
    expect(resultText(reject('invalidPlacement', 'overlapsTower'))).toBe(
      'Too close to another tower',
    );
  });
});
