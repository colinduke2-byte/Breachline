import { describe, expect, it } from 'vitest';
import { standardContent } from '../../src/data/standard';
import { units } from '../../src/data/units';
import { challenges } from '../../src/data/challenges';
import { DAMAGE_TYPES } from '../../src/data/schemas';
import type { TowerDefInput } from '../../src/data/schemas';
import { buildHelpPages, defaultHelpInput } from '../../src/game/ui/help/helpPages';
import { buildThreatGuide, sourceLabel } from '../../src/game/ui/help/threatGuide';
import { HELP_UI } from '../../src/game/ui/help/helpConfig';
import { SETTINGS_UI } from '../../src/game/ui/settings/settingsConfig';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import { TUTORIAL_UI } from '../../src/data/tutorial';
import { isTutorialDone, setTutorialDone } from '../../src/game/ui/tutorial/store';

const content = {
  towers: standardContent.towers ?? [],
  heroes: standardContent.heroes ?? [],
  units: standardContent.units ?? [],
};
const guide = buildThreatGuide(content);

function flatText(pages = buildHelpPages()): string {
  const out: string[] = [];
  for (const p of pages) {
    out.push(p.title);
    for (const b of p.blocks) {
      if (b.kind === 'text' || b.kind === 'heading') out.push(b.text);
      else if (b.kind === 'list') out.push(...b.items);
      else if (b.kind === 'columns') for (const c of b.cols) out.push(c.title, ...c.items);
      else out.push(...b.rows.map((r) => r.name));
    }
  }
  return out.join('\n');
}

describe('help pages', () => {
  it('has controls, damage, counters, camo, flying, regen/bosses and modes pages', () => {
    // P5-53: the optional 'mechanics' page appears once the Wave 5 content exists.
    expect(
      buildHelpPages()
        .map((p) => p.id)
        .filter((id) => !id.startsWith('mechanics') && !id.startsWith('challenges')),
    ).toEqual(['controls', 'damage', 'counters', 'camo', 'flying', 'threats', 'modes']);
    // P5-58: the challenge list has its own page(s) after Modes
    expect(buildHelpPages().map((p) => p.id)).toContain('challenges');
  });

  it('controls cover PC and phone', () => {
    const controls = buildHelpPages()[0]!;
    const cols = controls.blocks.find((b) => b.kind === 'columns');
    expect(cols && cols.kind === 'columns' && cols.cols.map((c) => c.title)).toEqual([
      'PC',
      'Phone',
    ]);
  });

  it('the damage table lists the four types and every immune unit from the roster', () => {
    const table = buildHelpPages()[1]!.blocks.find((b) => b.kind === 'damageTable');
    if (!table || table.kind !== 'damageTable') throw new Error('no table');
    expect(table.types).toEqual([...DAMAGE_TYPES]);
    const expected = units.filter((u) => (u.immunities ?? []).length > 0).map((u) => u.name);
    expect(table.rows.map((r) => r.name)).toEqual(expected);
    const plated = table.rows.find((r) => r.name === 'Plated');
    expect(plated?.immune).toEqual(['kinetic']);
  });

  it('modes page names every challenge from the data and the other modes', () => {
    const text = flatText();
    for (const c of challenges) expect(text).toContain(c.name);
    for (const m of ['Standard', 'Freeplay', 'Sandbox', 'Challenges']) expect(text).toContain(m);
  });
});

describe('threat guide is generated from the data', () => {
  it('lists every tower with camoDetection (base or via a tier) and no other', () => {
    const detectors = new Set(guide.camoDetectors.filter((s) => !s.hero).map((s) => s.tower));
    // P6-12: Cryo B5 Glacial Bastion and Drone C1 Recon Optics add camo sight
    expect([...detectors].sort()).toEqual([
      'Arc Coil',
      'Cryo Emitter',
      'Drone Bay',
      'Laser Lance',
      'Rail Sniper',
    ]);
    const labels = guide.camoDetectors.map(sourceLabel);
    expect(labels).toContain('Rail Sniper A2 Thermal Scope');
    expect(labels).toContain('Laser Lance B3 Thermal Optics');
    expect(labels).toContain('Commander Rook (hero)');
    expect(guide.camoAuras.map(sourceLabel)).toContain('Arc Coil B4 Command Relay');
  });

  it('splits attack towers into anti-air and ground-only by their targets', () => {
    expect(guide.groundOnly.slice(0, 3)).toEqual([
      'Scatter Node',
      'Missile Battery',
      'Cryo Emitter',
    ]);
    expect(guide.antiAir).toContain('Drone Bay');
    expect(guide.antiAir).not.toContain('Ore Extractor');
    expect(guide.groundOnly).not.toContain('Ore Extractor');
  });

  it('knows the immunity answers: kinetic needs blast/energy/cryo or a bypass', () => {
    const plated = guide.counters['plated']!;
    expect(plated.base.map((s) => s.tower)).toEqual(
      expect.arrayContaining(['Missile Battery', 'Arc Coil', 'Laser Lance', 'Cryo Emitter']),
    );
    expect(plated.base.map((s) => s.tower)).not.toContain('Rail Sniper');
    expect(plated.upgrades.map(sourceLabel)).toContain('Pulse Turret B2 AP Rounds');
    expect(plated.upgrades.map(sourceLabel)).toContain('Rail Sniper A1 Full Metal');
    const voidU = guide.counters['void']!;
    expect(voidU.base.map((s) => s.tower)).not.toContain('Missile Battery');
    expect(voidU.upgrades.map(sourceLabel)).toContain('Missile Battery B2 Fragmentation');
  });

  it('bosses come from the roster', () => {
    expect(guide.bosses.map((b) => b.name).slice(0, 3)).toEqual([
      'Carrier',
      'Dreadnought',
      'Titan',
    ]);
  });

  it('follows tuning: a new camo upgrade shows up with no help-code change', () => {
    const towers: TowerDefInput[] = structuredClone([...content.towers]) as TowerDefInput[];
    const pulse = towers.find((t) => t.id === 'pulse-turret')!;
    pulse.paths[0].tiers[0].patch = { set: { camoDetection: true } };
    const g = buildThreatGuide({ ...content, towers });
    expect(g.camoDetectors.map(sourceLabel)).toContain(
      `Pulse Turret A1 ${pulse.paths[0].tiers[0].name}`,
    );
    expect(flatText(buildHelpPages({ ...defaultHelpInput(), guide: g }))).toContain(
      'Pulse Turret A1',
    );
  });
});

describe('help panel sizing', () => {
  it('buttons and the settings action rows are at least 44 px', () => {
    expect(HELP_UI.buttonH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(HELP_UI.table.rowH).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(SETTINGS_UI.minTouch).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    expect(SETTINGS_UI.rowH).toBeGreaterThanOrEqual(SETTINGS_UI.minTouch);
  });
  it('text is never below the HUD minimum and the panel fits the screen', () => {
    expect(HELP_UI.fontSmall).toBeGreaterThanOrEqual(22);
    expect(HELP_UI.fontBody).toBeGreaterThanOrEqual(22);
    expect(HELP_UI.panel.y + HELP_UI.panel.h).toBeLessThanOrEqual(900);
    expect(HELP_UI.panel.x + HELP_UI.panel.w).toBeLessThanOrEqual(1600);
  });
  it('the settings rows (menu: 7) and buttons fit in the panel', () => {
    const { panel, firstRowY, rowH, buttonH, minTouch } = SETTINGS_UI;
    expect(firstRowY + 7 * rowH + 28 + buttonH + 12 + minTouch + 60).toBeLessThan(panel.h);
  });
});

describe('replay tutorial', () => {
  it('setTutorialDone(false) makes the tutorial show again', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    setTutorialDone(true, storage);
    expect(isTutorialDone(storage)).toBe(true);
    setTutorialDone(false, storage);
    expect(isTutorialDone(storage)).toBe(false);
    expect(mem.has(TUTORIAL_UI.storageKey)).toBe(true);
  });
});
