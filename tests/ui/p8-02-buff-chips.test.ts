import { describe, expect, it } from 'vitest';
import {
  BUFF_UI,
  CountdownTracker,
  buffedStatLines,
  chipKey,
  chipText,
  chipTooltip,
  packChips,
  type BuffChipLike,
  type BuffedStatsLike,
} from '../../src/game/ui/hud/buffChips';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { sectionSignatures } from '../../src/game/ui/hud/diff';
import { createMockUiPort } from '../../src/game/ui/mockPort';

const chip = (over: Partial<BuffChipLike> = {}): BuffChipLike => ({
  stat: 'range',
  label: '+40% range',
  sourceId: 7,
  sourceKind: 'tower',
  sourceName: 'Radar Array',
  color: 0x4fd6ff,
  ...over,
});

describe('chip text and tooltip', () => {
  it('shortens attack speed on the chip, not in the tooltip', () => {
    expect(chipText(chip({ label: '+15% attack speed' }))).toBe('+15% speed');
    expect(chipText(chip())).toBe('+40% range');
  });
  it('names the source and shows the countdown of timed buffs', () => {
    expect(chipTooltip(chip()).title).toBe('From Radar Array');
    expect(chipTooltip(chip()).lines).toEqual([]);
    expect(chipTooltip(chip({ sourceDetail: 'Signal Boost' })).title).toBe(
      'From Radar Array (Signal Boost)',
    );
    const t = chipTooltip(
      chip({ sourceKind: 'ability', sourceName: 'Overclock (ability)', remainingSec: 4.2 }),
    );
    expect(t.title).toBe('From Overclock (ability)');
    expect(t.lines).toEqual(['5s left']);
    expect(chipTooltip(chip({ remainingSec: 12.1 })).lines).toEqual(['13s left']);
  });
  it('keys one chip per source and stat', () => {
    expect(chipKey(chip())).not.toBe(chipKey(chip({ stat: 'rate' })));
    expect(chipKey(chip())).not.toBe(chipKey(chip({ sourceId: 8 })));
  });
});

describe('packChips', () => {
  it('shows every chip when 3 or fewer fit', () => {
    expect(packChips([90, 90, 90], 296, 40)).toEqual({ shown: 3, extra: 0 });
  });
  it('collapses past 3 chips into a +N chip', () => {
    expect(packChips([75, 75, 75, 75, 75], 296, 40)).toEqual({ shown: 3, extra: 2 });
  });
  it('drops chips until the +N chip fits too', () => {
    // 3 x 90 + 2 gaps = 282; +N (40) does not fit beside it, so two chips remain
    const p = packChips([90, 90, 90, 90], 296, 40);
    expect(p.shown).toBe(2);
    expect(p.extra).toBe(2);
  });
  it('never shows a chip wider than the row', () => {
    expect(packChips([400, 90], 296, 40).shown).toBe(0);
    expect(BUFF_UI.maxChips).toBe(3);
  });
});

describe('buffedStatLines', () => {
  const stats: BuffedStatsLike = { range: [180, 252], rateMul: 1.25, camo: true };
  it('lists base → effective in order', () => {
    const lines = buffedStatLines(stats, [chip({ stat: 'camo', label: 'Camo detection' })]).map(
      (l) => l.text,
    );
    expect(lines).toEqual(['Range 180 → 252', 'Attack speed +25%', 'Camo detection (buff)']);
  });
  it('omits unchanged stats and camo the tower had anyway', () => {
    expect(buffedStatLines({ range: [180, 180], rateMul: 1, camo: true }, [])).toEqual([]);
    expect(buffedStatLines(undefined, [])).toEqual([]);
  });
  it('shows damage and pierce when buffed', () => {
    const lines = buffedStatLines(
      { range: [100, 100], rateMul: 1, damage: [3, 4], pierce: [2, 3.5], camo: false },
      [],
    ).map((l) => l.text);
    expect(lines).toEqual(['Damage 3 → 4', 'Pierce 2 → 3.5']);
  });
});

describe('G8 F2: touch sizes', () => {
  it('chip hit zones are at least 44 px and the text at least 20 px', () => {
    expect(BUFF_UI.hitH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(BUFF_UI.statsHitH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(BUFF_UI.fontSize).toBeGreaterThanOrEqual(20);
    expect(BUFF_UI.hitUp + BUFF_UI.hitH).toBeGreaterThanOrEqual(BUFF_UI.chipH);
  });
  it('packs two chips plus +N when three of the 20 px chips no longer fit', () => {
    expect(packChips([150, 150, 130], 296, 44)).toEqual({ shown: 1, extra: 2 });
    expect(packChips([120, 120, 120, 120], 296, 44)).toEqual({ shown: 2, extra: 2 });
  });
});

describe('CountdownTracker', () => {
  it('reports the fraction of the longest time seen', () => {
    const t = new CountdownTracker();
    expect(t.fraction(chip({ remainingSec: 8 }))).toBe(1);
    expect(t.fraction(chip({ remainingSec: 4 }))).toBe(0.5);
    expect(t.fraction(chip({ remainingSec: 0 }))).toBe(0);
    expect(t.fraction(chip())).toBe(1);
    t.reset();
    expect(t.fraction(chip({ remainingSec: 4 }))).toBe(1);
  });
  it('G8 F7: uses the real duration when the VM has it (mid-buff selection)', () => {
    const t = new CountdownTracker();
    expect(t.fraction(chip({ remainingSec: 2, durationSec: 10 }))).toBe(0.2);
    expect(t.fraction(chip({ remainingSec: 12, durationSec: 10 }))).toBe(1);
    expect(t.fraction(chip({ remainingSec: 0, durationSec: 10 }))).toBe(0);
  });
});

describe('tower section signature', () => {
  it('ignores a ticking countdown but sees a buff appear or expire', () => {
    const port = createMockUiPort();
    const vm = structuredClone(port.getViewModel()) as ReturnType<typeof port.getViewModel> & {
      selected: Record<string, unknown> | null;
    };
    port.beginPlacement(vm.shop.find((s) => s.affordable)?.defId ?? '');
    const base = port.getViewModel();
    port.setGhost(300, 300);
    port.confirmPlacement();
    const sel = port.getViewModel().selected as unknown as Record<string, unknown> | null;
    expect(base).toBeDefined();
    if (!sel) return;
    const at = (buffs: unknown): string =>
      sectionSignatures({ ...port.getViewModel(), selected: { ...sel, buffs } as never }).tower;
    const a = at([chip({ remainingSec: 9 })]);
    expect(at([chip({ remainingSec: 8.9 })])).toBe(a);
    expect(at([])).not.toBe(a);
    expect(at([chip()])).not.toBe(a);
  });
});
