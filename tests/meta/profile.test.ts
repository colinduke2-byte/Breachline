import { describe, expect, it } from 'vitest';
import {
  CODE_PREFIX,
  DEFAULT_SETTINGS,
  PROFILE_VERSION,
  ProfileSchema,
  crc32Hex,
  decodeProfile,
  defaultProfile,
  encodeProfile,
  importProfile,
  mergeProfiles,
  migrateProfile,
  type Profile,
  type ProfileMigration,
} from '@meta/index';
import * as LZns from 'lz-string';

const LZ = ((LZns as unknown as { default?: typeof LZns }).default ?? LZns) as typeof LZns;

const played = (): Profile => ({
  ...defaultProfile(1000),
  xp: 1300,
  level: 4,
  shards: 220,
  towerXp: { 'pulse-turret': 340, 'rail-sniper': 80 },
  unlocks: ['missile-battery', 'cryo-emitter', 'arc-coil'],
  research: ['k1'],
  medals: { 'dustfall-mine/easy/standard': { wins: 1, bestRound: 40 } },
  supportDrops: { 'spike-strip': 2 },
  settings: { ...DEFAULT_SETTINGS, sfxVolume: 0.3 },
  stats: { ...defaultProfile().stats, matches: 4, wins: 1, losses: 3, bestRound: 40 },
});

/** Build a code by hand (for payloads `encodeProfile` would never produce). */
const handCode = (obj: unknown): string => {
  const json = JSON.stringify(obj);
  return `${CODE_PREFIX}${crc32Hex(json)}:${LZ.compressToBase64(json)}`;
};

describe('profile defaults and migrations', () => {
  it('the default profile is valid', () => {
    expect(ProfileSchema.safeParse(defaultProfile()).success).toBe(true);
    expect(defaultProfile().version).toBe(PROFILE_VERSION);
  });

  it('v0 (no version, partial fields) migrates to v1 with defaults filled', () => {
    const r = migrateProfile({
      xp: 800,
      shards: 12,
      settings: { musicVolume: 0.1 },
      stats: { wins: 2 },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.from).toBe(0);
    expect(r.profile).toMatchObject({ version: 1, xp: 800, level: 3, shards: 12, research: [] });
    expect(r.profile.settings.musicVolume).toBe(0.1);
    expect(r.profile.settings.sfxVolume).toBe(DEFAULT_SETTINGS.sfxVolume);
    expect(r.profile.stats.wins).toBe(2);
    expect(r.profile.stats.matches).toBe(0);
  });

  it('level is re-derived from xp (a tampered level cannot stick)', () => {
    const r = migrateProfile({ ...played(), level: 10 });
    expect(r.ok && r.profile.level).toBe(4);
  });

  it('chains injected migrations in order (v1 → v2 → v3), then validates', () => {
    const migs: Record<number, ProfileMigration> = {
      1: (o) => ({ ...o, version: 2, gems: o.shards }),
      2: (o) => ({ ...o, version: 3, gems: (o.gems as number) * 2 }),
    };
    let seen: unknown = null;
    const r = migrateProfile({ ...played(), version: 1 }, migs, 3, (o) => {
      seen = o;
      return { ...played() };
    });
    expect(r).toMatchObject({ ok: true, from: 1 });
    expect(seen).toMatchObject({ version: 3, gems: 440 });
    expect(migrateProfile({ version: 1 }, {}, 2)).toMatchObject({
      ok: false,
      detail: 'no migration from v1',
    });
    const boom = {
      0: () => {
        throw new Error('x');
      },
    };
    expect(migrateProfile({}, boom, 1)).toMatchObject({ ok: false, error: 'invalid' });
  });

  it('newer versions and garbage are rejected, never thrown', () => {
    expect(migrateProfile({ ...played(), version: PROFILE_VERSION + 1 })).toMatchObject({
      ok: false,
      error: 'newer',
    });
    expect(migrateProfile(null)).toMatchObject({ ok: false, error: 'invalid' });
    expect(migrateProfile([1, 2])).toMatchObject({ ok: false, error: 'invalid' });
    expect(migrateProfile({ version: 'x' })).toMatchObject({ ok: false, error: 'invalid' });
    expect(migrateProfile({ ...played(), shards: -5 })).toMatchObject({
      ok: false,
      error: 'invalid',
    });
  });
});

describe('mergeProfiles', () => {
  it('takes the best of both and is idempotent', () => {
    const local: Profile = {
      ...defaultProfile(),
      xp: 2000,
      shards: 10,
      towerXp: { 'pulse-turret': 900 },
      research: ['a'],
    };
    const inc = played();
    const m = mergeProfiles(local, inc, 5);
    expect(m.xp).toBe(2000);
    expect(m.level).toBe(5);
    expect(m.shards).toBe(220);
    expect(m.towerXp).toEqual({ 'pulse-turret': 900, 'rail-sniper': 80 });
    expect(m.research).toEqual(['a']); // the profile with more XP
    expect(m.settings).toEqual(local.settings);
    expect(m.medals['dustfall-mine/easy/standard']).toEqual({ wins: 1, bestRound: 40 });
    expect(mergeProfiles(m, inc, 5)).toEqual(m);
  });
});

describe('export codes (BL1)', () => {
  it('round-trips a profile exactly', () => {
    const p = played();
    const code = encodeProfile(p);
    expect(code.startsWith('BL1:')).toBe(true);
    expect(decodeProfile(code)).toEqual({ ok: true, profile: p, fromVersion: PROFILE_VERSION });
  });

  it('ignores whitespace and line breaks from copy/paste', () => {
    const code = encodeProfile(played());
    const broken = ` ${code.slice(0, 20)}\n${code.slice(20, 40)}  \r\n${code.slice(40)} `;
    expect(decodeProfile(broken).ok).toBe(true);
  });

  it('detects corruption: any changed payload character or checksum', () => {
    const code = encodeProfile(played());
    const head = code.indexOf(':', 4) + 1;
    let detected = 0;
    let tries = 0;
    // The last characters carry lz-string padding bits: changing one can decode to the very same
    // data (no corruption), so they are not sampled (P5-30: the default settings moved them).
    for (let i = head; i < code.length - 2; i += 7) {
      const c = code[i]!;
      const swapped = code.slice(0, i) + (c === 'A' ? 'B' : 'A') + code.slice(i + 1);
      tries++;
      if (!decodeProfile(swapped).ok) detected++;
    }
    expect(detected).toBe(tries);
    const badSum = code.slice(0, 4) + (code[4] === '0' ? '1' : '0') + code.slice(5);
    expect(decodeProfile(badSum)).toEqual({ ok: false, error: 'corrupt' });
    expect(decodeProfile(code.slice(0, code.length - 10))).toMatchObject({ ok: false });
  });

  it('format and version errors', () => {
    expect(decodeProfile('')).toEqual({ ok: false, error: 'format' });
    expect(decodeProfile('hello world')).toEqual({ ok: false, error: 'format' });
    expect(decodeProfile('BL2:00000000:abc')).toEqual({ ok: false, error: 'newerCode' });
    expect(decodeProfile(handCode({ ...played(), version: 99 }))).toEqual({
      ok: false,
      error: 'newerProfile',
    });
    expect(decodeProfile(handCode({ version: 1, xp: 'lots' }))).toEqual({
      ok: false,
      error: 'invalid',
    });
    expect(decodeProfile(handCode('just a string'))).toEqual({ ok: false, error: 'invalid' });
  });

  it('an old-version (v0) profile inside a code is migrated', () => {
    const r = decodeProfile(handCode({ xp: 300, shards: 9 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.fromVersion).toBe(0);
    expect(r.profile).toMatchObject({ version: 1, level: 2, shards: 9 });
  });

  it('import: replace takes the code (with settings), merge keeps local settings', () => {
    const local: Profile = { ...defaultProfile(), shards: 500 };
    const code = encodeProfile(played());
    const rep = importProfile(local, code, 'replace', 9);
    expect(rep.ok && rep.profile.shards).toBe(220);
    expect(rep.ok && rep.profile.settings.sfxVolume).toBe(0.3);
    expect(rep.ok && rep.profile.updatedAt).toBe(9);
    const mer = importProfile(local, code, 'merge', 9);
    expect(mer.ok && mer.profile.shards).toBe(500);
    expect(mer.ok && mer.profile.settings).toEqual(local.settings);
    expect(importProfile(local, 'junk', 'merge', 9)).toEqual({ ok: false, error: 'format' });
  });
});
