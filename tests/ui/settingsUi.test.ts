import { describe, expect, it } from 'vitest';
import {
  formatVolume,
  sliderValueFromX,
  sliderXFromValue,
} from '../../src/game/ui/settings/sliderMath';
import {
  SETTINGS_UI,
  rectCentre,
  settingsButtonRects,
} from '../../src/game/ui/settings/settingsConfig';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { damageTypeLabel, spreadBadgeGap } from '../../src/game/ui/hud/format';

describe('slider math', () => {
  it('maps x to a value, clamped and snapped', () => {
    expect(sliderValueFromX(100, 100, 200, 0)).toBe(0);
    expect(sliderValueFromX(300, 100, 200, 0)).toBe(1);
    expect(sliderValueFromX(-50, 100, 200, 0)).toBe(0);
    expect(sliderValueFromX(900, 100, 200, 0)).toBe(1);
    expect(sliderValueFromX(200, 100, 200, 0.05)).toBeCloseTo(0.5, 10);
    expect(sliderValueFromX(213, 100, 200, 0.05)).toBeCloseTo(0.55, 10);
  });
  it('round-trips value -> x -> value', () => {
    for (const v of [0, 0.25, 0.5, 0.8, 1]) {
      expect(sliderValueFromX(sliderXFromValue(v, 40, 250), 40, 250, 0)).toBeCloseTo(v, 10);
    }
  });
  it('formats percentages', () => {
    expect(formatVolume(0.8)).toBe('80%');
    expect(formatVolume(2)).toBe('100%');
  });
});

describe('settings panel sizing', () => {
  it('every control is at least 44 px', () => {
    expect(SETTINGS_UI.minTouch).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(SETTINGS_UI.buttonH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
  it('the rows and buttons fit inside the panel', () => {
    const { panel, firstRowY, rowH, buttonH, minTouch } = SETTINGS_UI;
    const buttonsBottom = firstRowY + 5 * rowH + 14 + buttonH + 12 + minTouch;
    expect(buttonsBottom).toBeLessThan(panel.h);
    expect(panel.h).toBeLessThanOrEqual(900);
  });
});

describe('HUD tower view helpers', () => {
  it('spreads badges evenly across the row', () => {
    expect(spreadBadgeGap([80, 60, 100], 296)).toBe(28);
    expect(spreadBadgeGap([200, 100, 100], 296)).toBe(0); // never negative
    expect(spreadBadgeGap([50], 296)).toBe(0);
  });
  it('labels every damage type', () => {
    expect(damageTypeLabel('kinetic')).toBe('Kinetic');
    expect(damageTypeLabel('cryo')).toBe('Cryo');
    expect(damageTypeLabel('none')).toBe('Support');
  });
});

describe('P4-30 settings button rects', () => {
  it('pause Quit sits in the Restart row, above Quit without saving, inside the panel', () => {
    const r = settingsButtonRects('pause');
    expect(r.quit.y).toBe(r.restart.y);
    expect(r.quitNoSave.y).toBeGreaterThan(r.quit.y + r.quit.h);
    expect(rectCentre(r.quit)).toEqual({ x: 783, y: 644 });
    expect(r.quitNoSave.y + r.quitNoSave.h).toBeLessThan(450 + 400);
  });
});
