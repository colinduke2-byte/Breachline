import { describe, expect, it } from 'vitest';
import {
  SectionTracker,
  diffSections,
  quantize,
  sectionSignatures,
} from '../../src/game/ui/hud/diff';
import { createMockUiPort } from '../../src/game/ui/mockPort';
import type { UiViewModel } from '../../src/game/ui/port';

function base(): UiViewModel {
  return createMockUiPort().getViewModel() as UiViewModel;
}

describe('quantize', () => {
  it('clamps and steps', () => {
    expect(quantize(-1, 32)).toBe(0);
    expect(quantize(0.5, 32)).toBe(16);
    expect(quantize(1, 32)).toBe(32);
    expect(quantize(7, 32)).toBe(32);
    expect(quantize(Number.NaN, 32)).toBe(0);
  });
});

describe('section diff', () => {
  it('first render marks everything', () => {
    const t = new SectionTracker();
    expect(t.update(base()).length).toBe(11);
  });

  it('skips when the version is unchanged', () => {
    const t = new SectionTracker();
    const vm = base();
    t.update(vm);
    expect(t.update({ ...vm, cash: 1 })).toEqual([]);
  });

  it('flags only the changed sections', () => {
    const vm = base();
    let now = 0;
    const t = new SectionTracker(() => (now += 1000)); // P5-30: past the top-bar throttle
    t.update(vm);
    expect(t.update({ ...vm, version: vm.version + 1, cash: vm.cash + 5 })).toEqual(['top']);
    expect(
      t.update({ ...vm, version: vm.version + 2, cash: vm.cash + 5, autoStart: true, speed: 2 }),
    ).toEqual(['bottom']);
  });

  it('ignores sub-step boss HP and ability readiness jitter', () => {
    const vm: UiViewModel = {
      ...base(),
      boss: { name: 'B', hp: 500, maxHp: 1000 },
      abilities: [
        {
          towerId: 1,
          abilityId: 'a',
          name: 'A',
          iconKey: 'k',
          readiness: 0.5,
          ready: false,
          needsPoint: false,
        },
      ],
    };
    const a = sectionSignatures(vm);
    const b = sectionSignatures({
      ...vm,
      boss: { name: 'B', hp: 505, maxHp: 1000 },
      abilities: [{ ...vm.abilities[0]!, readiness: 0.501 }],
    });
    expect(diffSections(a, b)).toEqual([]);
    const c = sectionSignatures({ ...vm, boss: { name: 'B', hp: 300, maxHp: 1000 } });
    expect(diffSections(a, c)).toEqual(['boss']);
  });
});
