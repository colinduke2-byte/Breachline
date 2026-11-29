/** P5-67: medal board view, mode medals on challenge rows, medal art, map music. */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MEDAL_ART_FALLBACK, MODE_MEDALS } from '../../src/data/difficulties';
import { standardContent } from '../../src/data/standard';
import { MapDefSchema } from '../../src/data/schemas';
import { manifest } from '../../src/game/assets/entries';
import { MEDAL_BOARD_UI } from '../../src/game/ui/profile/config';
import { challengeModeMedal, medalBoardView } from '../../src/game/ui/profile/medalBoardView';
import { musicModeForMap, renderTrack, STEPS_PER_BAR, trackSeconds } from '../../src/audio/music';
import { MAP_MUSIC, MUSIC_MODES, MUSIC_TRACKS } from '../../src/audio/musicTracks';
import { emptyModeRecords } from '../../src/meta/modeRecords';
import { defaultProfile } from '../../src/meta/profile';
import { medalKey } from '../../src/meta/progression';

const maps = (standardContent.maps ?? []).map((m) => {
  const d = MapDefSchema.parse(m);
  return { id: d.id, name: d.name };
});
const win = (mapId: string, difficultyId: string) => ({
  [medalKey({ mapId, difficultyId, mode: 'standard' })]: { wins: 1, bestRound: 40 },
});
const withMedals = (medals: Record<string, { wins: number; bestRound: number }>) => ({
  ...defaultProfile(0),
  medals,
});

describe('P5-67 medal board', () => {
  it('has a row per map and Easy / Medium / Hard / Breach columns', () => {
    const v = medalBoardView(defaultProfile(0), emptyModeRecords(), maps);
    expect(v.rows.map((r) => r.mapId)).toEqual(maps.map((m) => m.id));
    expect(v.headers).toEqual(['Easy', 'Medium', 'Hard', 'Breach']);
    expect(v.total).toBe(maps.length * 4);
    expect(v.earned).toBe(0);
    expect(v.rows[0]!.slots.every((s) => s.dim && s.textureKey === 'medal-empty')).toBe(true);
  });

  it('shows earned tiers with their art, and Breach locked until a Hard win', () => {
    const id = maps[0]!.id;
    const fresh = medalBoardView(defaultProfile(0), emptyModeRecords(), maps);
    expect(fresh.rows[0]!.slots[3]!.locked).toBe(true);
    const p = withMedals({ ...win(id, 'easy'), ...win(id, 'hard'), ...win(id, 'breach') });
    const v = medalBoardView(p, emptyModeRecords(), maps);
    const s = v.rows[0]!.slots;
    expect(s.map((x) => x.textureKey)).toEqual([
      'medal-bronze',
      'medal-empty',
      'medal-gold',
      'medal-black',
    ]);
    expect(s[3]).toMatchObject({ locked: false, dim: false, caption: 'Won' });
    expect(v.rows[0]!.highest).toBe('black');
    expect(v.earned).toBe(3);
  });

  it('lists a medal per mode with its own art and progress', () => {
    const rec = {
      ...emptyModeRecords(),
      bossRush: { score: 1, rounds: 40, seconds: 900, won: true, plays: 1 },
    };
    const v = medalBoardView(defaultProfile(0), rec, maps);
    expect(v.modes.map((m) => m.modeId).sort()).toEqual(Object.keys(MODE_MEDALS).sort());
    const br = v.modes.find((m) => m.modeId === 'boss-rush')!;
    expect(br.textureKey).toBe('medal-boss-rush');
    expect(br.style).not.toBeNull();
    expect(br.progress).toContain('Best: round 40');
    const df = v.modes.find((m) => m.modeId === 'deflation')!;
    expect(df).toMatchObject({ style: null, label: 'No medal yet', progress: 'Not played' });
  });

  it('challenge rows get a mode medal only for Boss Rush and Deflation', () => {
    const rec = emptyModeRecords();
    expect(challengeModeMedal('boss-rush', rec)?.textureKey).toBe('medal-boss-rush');
    expect(challengeModeMedal('deflation', rec)?.textureKey).toBe('medal-deflation');
    expect(challengeModeMedal('half-cash', rec)).toBeNull();
  });

  it('every tier has a ring colour', () => {
    expect(Object.keys(MEDAL_BOARD_UI.tierColor).sort()).toEqual([
      'black',
      'bronze',
      'gold',
      'silver',
    ]);
  });
});

describe('P5-67 medal art', () => {
  it('medal-black, boss-rush and deflation are registered and exist on disk', () => {
    for (const key of ['medal-black', 'medal-boss-rush', 'medal-deflation']) {
      const m = manifest.find((e) => e.key === key);
      expect(m, key).toBeDefined();
      expect(existsSync(resolve(__dirname, '../..', m!.path))).toBe(true);
    }
  });
  it('no style falls back to other art any more, and each mode kind has art', () => {
    expect(MEDAL_ART_FALLBACK).toEqual({});
    for (const t of Object.values(MODE_MEDALS))
      expect(manifest.some((e) => e.key === `medal-${t.kind}`)).toBe(true);
  });
});

describe('P5-67 map music', () => {
  it('maps Crystal Caverns and Tidewater Docks to their own loops', () => {
    expect(MAP_MUSIC['crystal-caverns']).toBe('crystal');
    expect(MAP_MUSIC['tidewater-docks']).toBe('tidewater');
    expect(musicModeForMap('crystal-caverns', false)).toBe('crystal');
    expect(musicModeForMap('tidewater-docks', false)).toBe('tidewater');
    expect(musicModeForMap('tidewater-docks', true)).toBe('boss');
  });
  it('the new tracks are listed, well-formed and render finite, distinct loops', () => {
    for (const id of ['crystal', 'tidewater'] as const) {
      expect(MUSIC_MODES).toContain(id);
      const t = MUSIC_TRACKS[id];
      for (const pat of [t.bass, t.arp, t.drums, ...t.lead])
        expect(pat.trim().split(/\s+/)).toHaveLength(STEPS_PER_BAR);
      const sr = 8000;
      const buf = renderTrack(id, sr);
      expect(buf.length).toBe(Math.round(trackSeconds(t) * sr));
      expect(buf.every(Number.isFinite)).toBe(true);
      expect(buf.some((v) => Math.abs(v) > 0.01)).toBe(true);
      expect(buf).toEqual(renderTrack(id, sr));
    }
    expect(renderTrack('crystal', 8000)).not.toEqual(renderTrack('tidewater', 8000));
    expect(renderTrack('tidewater', 8000)).not.toEqual(renderTrack('game', 8000));
  });
});
