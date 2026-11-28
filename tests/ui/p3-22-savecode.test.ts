import { describe, expect, it, vi } from 'vitest';
import {
  DECODE_ERROR_TEXT,
  DEFAULT_SETTINGS,
  MetaService,
  createMemoryStore,
  defaultProfile,
  encodeProfile,
  type Settings,
} from '../../src/meta';
import { SETTINGS_UI } from '../../src/game/ui/settings/settingsConfig';
import { MIN_TOUCH_TARGET } from '../../src/game/layout';
import {
  applySaveCode,
  copyToClipboard,
  previewSaveCode,
} from '../../src/game/ui/settings/saveCodeFlow';

async function open(over: Partial<ReturnType<typeof defaultProfile>> = {}) {
  let s: Settings = { ...DEFAULT_SETTINGS };
  const meta = await MetaService.open({
    kv: createMemoryStore(),
    now: () => 1000,
    readSettings: () => s,
    writeSettings: (n) => void (s = n),
  });
  meta.commit({ ...meta.profile, ...over });
  return { meta, settings: () => s };
}

describe('Copy Save Code', () => {
  it('uses the clipboard when it works', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    expect(await copyToClipboard('BL1:abc', { writeText })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('BL1:abc');
  });
  it('reports failure so the UI shows the fallback textarea', async () => {
    expect(
      await copyToClipboard('x', { writeText: () => Promise.reject(new Error('denied')) }),
    ).toBe(false);
    expect(await copyToClipboard('x', undefined)).toBe(false);
  });
  it('the code is the meta service export', async () => {
    const { meta } = await open({ xp: 400, shards: 12 });
    const prev = previewSaveCode(meta, meta.exportCode());
    expect(prev.ok).toBe(true);
  });
});

describe('Import Save Code', () => {
  const remote = { ...defaultProfile(0), xp: 5000, shards: 321 };
  const code = encodeProfile(remote);

  it('preview summarises both profiles and applies nothing', async () => {
    const { meta } = await open({ xp: 100, shards: 5 });
    const p = previewSaveCode(meta, code);
    expect(p.ok).toBe(true);
    if (p.ok) {
      expect(p.lines[0]).toContain('321 Shards');
      expect(p.lines[0]).toContain('Level 8');
      expect(p.lines[1]).toContain('5 Shards');
    }
    expect(meta.profile.shards).toBe(5);
  });
  it('merge keeps the best of both', async () => {
    const { meta } = await open({ xp: 100, shards: 900 });
    const r = applySaveCode(meta, code, 'merge');
    expect(r.ok).toBe(true);
    expect(meta.profile.xp).toBe(5000);
  });
  it('replace takes the imported profile and its settings', async () => {
    const withSettings = { ...remote, settings: { ...DEFAULT_SETTINGS, musicVolume: 0.1 } };
    const { meta, settings } = await open({ xp: 9000, shards: 900 });
    const r = applySaveCode(meta, encodeProfile(withSettings), 'replace');
    expect(r.ok).toBe(true);
    expect(meta.profile.xp).toBe(5000);
    expect(meta.profile.shards).toBe(321);
    expect(settings().musicVolume).toBeCloseTo(0.1, 5);
  });
  it('errors use DECODE_ERROR_TEXT', async () => {
    const { meta } = await open();
    const bad = previewSaveCode(meta, 'hello');
    expect(bad).toEqual({ ok: false, text: DECODE_ERROR_TEXT.format });
    const damaged = code.slice(0, -6);
    const dmg = previewSaveCode(meta, damaged);
    expect(dmg.ok).toBe(false);
    const applied = applySaveCode(meta, 'BL9:00000000:zz', 'merge');
    expect(applied).toEqual({ ok: false, text: DECODE_ERROR_TEXT.newerCode });
  });
});

describe('pause panel layout with Quit without saving', () => {
  it('the extra rows fit inside the panel and are touch sized', () => {
    const { panel, firstRowY, rowH, buttonH, minTouch, extraRows } = SETTINGS_UI;
    expect(minTouch).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    const bottom = firstRowY + 5 * rowH + 14 + buttonH + 12 + extraRows * (minTouch + 12) - 12;
    expect(bottom).toBeLessThan(panel.h);
  });
});
