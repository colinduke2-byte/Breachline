/**
 * G6-fix-ui (G6 F1): the upgrade detail view model (upgradeDetail.ts) and the VM fields it
 * reads (`slot.current`, `next.gainsAbilities`) from SimUiPort and the mock port.
 */
import { describe, expect, it } from 'vitest';
import { exampleContentP6 } from '@data/examples';
import { loadContent } from '@data/validate';
import {
  DETAIL,
  cardTitle,
  crosspathText,
  detailPlacement,
  ellipsize,
  firstSentence,
  upgradeDetailModel,
} from '@game/ui/hud/upgradeDetail';
import { createMockUiPort } from '@game/ui/mockPort';
import type { UpgradeSlotVM } from '@game/ui/port';
import { SimUiPort } from '@game/ui/simPort';
import { GAME_HEIGHT, MIN_TOUCH_TARGET, SIDE_PANEL } from '@game/layout';
import { createWorld } from '@sim/world';

const content = loadContent(JSON.parse(JSON.stringify(exampleContentP6)), { partial: true });

function makePort(towerXp: number) {
  const port = new SimUiPort({
    createWorld: () =>
      createWorld(
        {
          content,
          mapId: 'example-outpost',
          difficultyId: 'medium',
          rules: { infiniteCash: true },
          unlocks: { unlockAll: false, playerLevel: 99, towerXp: { 'tri-path-example': towerXp } },
        },
        1,
      ),
    toastMs: 1000,
    softRefreshMs: 0,
    popsRefreshMs: 0,
  });
  const tick = (): void => {
    port.world.tick();
    port.afterTicks();
    port.update(16);
  };
  port.beginPlacement('tri-path-example');
  port.setGhost(560, 330);
  port.confirmPlacement();
  tick();
  const id = port.world.towerList().at(-1)!.state.id;
  port.selectTower(id);
  tick();
  const buy = (path: 0 | 1 | 2, n: number): void => {
    for (let i = 0; i < n; i++) {
      port.upgrade(id, path);
      tick();
    }
  };
  const sel = () => port.getViewModel().selected!;
  return { port, buy, sel };
}

/** A hand-built slot (the fields the detail reads). */
function slot(
  over: Partial<UpgradeSlotVM>,
  next: Partial<NonNullable<UpgradeSlotVM['next']>> | null,
): UpgradeSlotVM {
  return {
    path: 1,
    nextTier: 2,
    owned: 2,
    maxTier: 5,
    pathName: 'Reach',
    crosspath: null,
    current: { tier: 2, name: 'Spectral Sight', description: 'Sees camo. Longer range.' },
    ...over,
    next:
      next === null
        ? null
        : {
            name: 'Lance Rounds',
            description: 'Shots pierce three more units.',
            cost: 1200,
            affordable: true,
            lockReason: null,
            deltas: [{ label: 'Pierce', from: 2, to: 5, unit: '', higherIsBetter: true }],
            tier: 3,
            xpRequired: 0,
            ...next,
          },
  };
}

describe('upgradeDetailModel', () => {
  it('buyable tier: header, title, cost, description, deltas, owned tier', () => {
    const m = upgradeDetailModel({}, slot({}, {}));
    expect(m).toMatchObject({
      header: 'Path B · Reach',
      title: 'T3 Lance Rounds',
      status: 'buy',
      cost: 1200,
      affordable: true,
      description: 'Shots pierce three more units.',
      notes: [],
      owned: { title: 'Owned: T2 Spectral Sight' },
    });
    expect(m.deltas).toHaveLength(1);
  });

  it('closed and capped paths say why in full', () => {
    const closed = upgradeDetailModel(
      {},
      slot({ crosspath: 'closed', owned: 0, current: null }, { lockReason: 'pathCapped' }),
    );
    expect(closed.status).toBe('locked');
    expect(closed.notes[0]).toEqual({ text: crosspathText('closed'), tone: 'warn' });
    expect(closed.owned).toBeNull();
    const capped = upgradeDetailModel(
      {},
      slot({ crosspath: 'capped' }, { lockReason: 'pathCapped' }),
    );
    expect(capped.notes[0]!.text).toMatch(/^Capped at T2/);
  });

  it('shows any VM lock text verbatim (e.g. the one-T5-per-type rule) and XP progress', () => {
    const t5 = 'Only one Tier 5 Prism Spire allowed';
    const m = upgradeDetailModel(
      {
        xpBar: { xp: 2400, earned: 0, prevGate: 900, nextGate: null, progress: 1, nextUnlocks: [] },
      },
      slot({ owned: 4 }, { tier: 5, lockReason: 'locked', lockDetail: t5, xpRequired: 2000 }),
    );
    expect(m.notes).toEqual([
      { text: t5, tone: 'warn' },
      { text: 'Tower XP 2,400 / 2,000', tone: 'ok' },
    ]);
    // a lock kind the HUD has never heard of still shows its detail text
    const other = upgradeDetailModel(
      {},
      slot({}, { lockReason: 'somethingNew' as never, lockDetail: 'New rule' }),
    );
    expect(other.notes[0]!.text).toBe('New rule');
  });

  it('XP and cash locks', () => {
    const m = upgradeDetailModel(
      { xpBar: { xp: 300, earned: 0, prevGate: 300, nextGate: 900, progress: 0, nextUnlocks: [] } },
      slot(
        {},
        {
          lockReason: 'needsXp',
          lockDetail: 'Needs 600 more XP',
          xpRequired: 900,
          affordable: false,
        },
      ),
    );
    expect(m.notes.map((n) => n.text)).toEqual([
      'Needs 600 more XP',
      'Tower XP 300 / 900',
      'Not enough cash yet',
    ]);
    // no XP bar (Unlock all): no XP line
    expect(upgradeDetailModel({}, slot({}, { xpRequired: 900 })).notes).toEqual([]);
  });

  it('MAXED: the owned top tier and its description', () => {
    const m = upgradeDetailModel(
      {},
      slot(
        {
          owned: 5,
          nextTier: 5,
          current: { tier: 5, name: 'Event Horizon', description: 'Huge.' },
        },
        null,
      ),
    );
    expect(m).toMatchObject({ status: 'maxed', title: 'T5 Event Horizon', description: 'Huge.' });
    expect(m.cost).toBeNull();
  });
});

describe('card text helpers', () => {
  it('cardTitle: next tier, owned tier on capped and MAXED cards', () => {
    expect(cardTitle(slot({}, {}))).toBe('T3 Lance Rounds');
    expect(cardTitle(slot({ crosspath: 'capped' }, { lockReason: 'pathCapped' }))).toBe(
      'T2 Spectral Sight',
    );
    expect(cardTitle(slot({ crosspath: 'closed', owned: 0, current: null }, {}))).toBe(
      'T3 Lance Rounds',
    );
    expect(cardTitle(slot({}, null))).toBe('T2 Spectral Sight');
  });

  it('firstSentence and ellipsize', () => {
    expect(firstSentence('Sees camo. Longer range.')).toBe('Sees camo.');
    expect(firstSentence('No period here')).toBe('No period here');
    expect(firstSentence('Range 2.5x for all. Then more.')).toBe('Range 2.5x for all.');
    const fits = (n: number) => (s: string) => s.length <= n;
    expect(ellipsize('short', fits(10))).toBe('short');
    expect(ellipsize('one two three four', fits(10))).toBe('one two…');
    expect(ellipsize('one, two three', fits(6))).toBe('one…');
    expect(ellipsize('unbreakable', fits(3))).toBe('…');
  });

  it('popover stays on screen, left of the side panel; close button is a full touch target', () => {
    const p = detailPlacement(SIDE_PANEL.x, 800, 400, GAME_HEIGHT);
    expect(p.y + 400).toBeLessThanOrEqual(GAME_HEIGHT - DETAIL.margin);
    expect(p.x + DETAIL.w).toBeLessThan(SIDE_PANEL.x);
    expect(p.x).toBeGreaterThan(0);
    expect(detailPlacement(SIDE_PANEL.x, -50, 100, GAME_HEIGHT).y).toBe(DETAIL.margin);
    expect(detailPlacement(SIDE_PANEL.x, 420, 300, GAME_HEIGHT).y).toBe(420);
    expect(DETAIL.close).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
  });
});

describe('VM fields for the detail', () => {
  it('SimUiPort: current = owned top tier; gainsAbilities on the T5 that adds one', () => {
    const { buy, sel } = makePort(5000);
    expect(sel().paths[0]!.current ?? null).toBeNull();
    buy(0, 4);
    buy(1, 2);
    const a = sel().paths[0]!;
    expect(a.current).toMatchObject({ tier: 4, name: 'Prism Storm' });
    expect(a.next).toMatchObject({ tier: 5, name: 'Singularity Lens' });
    expect(a.next!.gainsAbilities).toEqual(['Overfocus']);
    expect(sel().paths[1]!.next!.gainsAbilities).toEqual([]);
    const m = upgradeDetailModel(sel(), a);
    expect(m.gains).toEqual(['Gains ability: Overfocus']);
    buy(0, 1);
    const maxed = sel().paths[0]!;
    expect(maxed.next).toBeNull();
    expect(maxed.current).toMatchObject({ tier: 5, name: 'Singularity Lens' });
    expect(cardTitle(maxed)).toBe('T5 Singularity Lens');
    // capped path B names its owned T2
    expect(cardTitle(sel().paths[1]!)).toBe(`T2 ${sel().paths[1]!.current!.name}`);
  });

  it('mock port sets current too', () => {
    const m = createMockUiPort();
    const id = m.debugPlace('pulse-turret', 500, 300);
    m.debugGrantCash(1e6);
    m.debugPaths(3);
    m.selectTower(id);
    m.debugBuy(id, 0);
    const s = m.getViewModel().selected!;
    expect(s.paths[0]!.current).toMatchObject({ tier: 1 });
    expect(s.paths[1]!.current ?? null).toBeNull();
  });
});
