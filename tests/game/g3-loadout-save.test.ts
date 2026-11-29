/**
 * G3 F3: the Loadout (hero + drops brought) is part of the saved match config and of the typed
 * `inputs`, survives `checkMatchSave`'s PARSED output, and Restart after Continue keeps it.
 * G3 F6: `hasSavedMatch()`; the meta schemas now live in src/data/schemas.ts.
 */
import { describe, expect, it } from 'vitest';
import * as dataSchemas from '@data/schemas';
import {
  matchConfigFromSave,
  saveConfigOf,
  withLoadoutInputs,
  worldConfigFor,
  type MatchConfig,
} from '@game/matchContent';
import {
  DEFAULT_SETTINGS,
  MatchSession,
  MetaService,
  ProfileSchema,
  ProgressionSchema,
  checkMatchSave,
  createMemoryStore,
  defaultProfile,
  restoreMatch,
  sanitizeSettings,
  worldInputsFor,
  type MatchSave,
  type MetaHost,
  type Profile,
} from '@meta/index';
import { createWorld } from '@sim/world';
import { DAMAGE, p3Content } from '../sim/p3-02-helpers';

const content = p3Content();
const dropId = content.supportDrops[0]!.id;
const owned = Object.fromEntries(content.supportDrops.map((d) => [d.id, 5]));
const profile: Profile = { ...defaultProfile(), level: 10, xp: 1e6, supportDrops: owned };

class Host implements MetaHost {
  profile = profile;
  last: MatchSave | null = null;
  commit(p: Profile): void {
    this.profile = p;
  }
  saveMatch(s: MatchSave): void {
    this.last = JSON.parse(JSON.stringify(s)) as MatchSave;
  }
  clearMatch(): void {}
  now(): number {
    return 3;
  }
}

const pick: MatchConfig = {
  mapId: 'range',
  difficultyId: 'medium',
  mode: 'standard',
  heroId: DAMAGE,
  drops: { [dropId]: 2 },
};

function savedMatch(cfg: MatchConfig): MatchSave {
  const host = new Host();
  const inputs = withLoadoutInputs(
    worldInputsFor(host.profile, content, cfg.mode, { unlockAll: false }),
    cfg,
  );
  const world = createWorld(worldConfigFor(content, cfg, inputs), 11);
  const session = new MatchSession(host, { config: saveConfigOf(cfg), inputs });
  session.attach(world);
  expect(session.saveNow()).toBe(true);
  return host.last!;
}

describe('G3 F3: the Loadout rides in the saved match', () => {
  it('round-trips through the PARSED schema output (not the raw object)', () => {
    const raw = JSON.parse(JSON.stringify(savedMatch(pick))) as Record<string, unknown>;
    raw.junk = 'stripped by the schema';
    const c = checkMatchSave(raw);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    const sv = c.save;
    expect((sv as unknown as Record<string, unknown>).junk).toBeUndefined(); // parsed output
    expect(sv.config).toEqual({ ...saveConfigOf(pick) });
    expect(sv.inputs.hero).toBe(DAMAGE);
    expect(sv.inputs.supportDropInventory).toEqual({ [dropId]: 2 });
    expect(typeof sv.matchId).toBe('string');
    // The parsed snapshot still restores the identical world.
    const r = restoreMatch(sv, (s) =>
      createWorld(worldConfigFor(content, matchConfigFromSave(sv.config, sv.inputs), sv.inputs), s),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.world.heroChoices).toEqual([DAMAGE]);
    expect(JSON.parse(JSON.stringify(r.world.snapshot()))).toEqual(sv.snapshot);
  });

  it('Continue then Restart keeps the hero and the drops brought', () => {
    const c = checkMatchSave(JSON.parse(JSON.stringify(savedMatch(pick))));
    if (!c.ok) throw new Error('save');
    const cfg = matchConfigFromSave(c.save.config, c.save.inputs);
    expect(cfg).toMatchObject({ heroId: DAMAGE, drops: { [dropId]: 2 } });
    // Restart = fresh inputs from the (current) profile + the saved Loadout.
    const restart = withLoadoutInputs(
      worldInputsFor(profile, content, cfg.mode, { unlockAll: false }),
      cfg,
    );
    expect(restart.hero).toBe(DAMAGE);
    expect(restart.supportDropInventory).toEqual({ [dropId]: 2 });
    const w = createWorld(worldConfigFor(content, cfg, restart), 12);
    expect(w.heroChoices).toEqual([DAMAGE]);
  });

  it('No hero stays No hero; pre-G3 saves fall back to inputs.hero and the inventory', () => {
    const none = matchConfigFromSave({ ...saveConfigOf({ ...pick, heroId: null }) });
    expect(none.heroId).toBeNull();
    const old = matchConfigFromSave(
      { mapId: 'range', difficultyId: 'medium', mode: 'standard' },
      { hero: DAMAGE, supportDropInventory: { [dropId]: 1 } },
    );
    expect(old).toMatchObject({ heroId: DAMAGE, drops: { [dropId]: 1 } });
    const older = matchConfigFromSave({ mapId: 'range', difficultyId: 'medium', mode: 'standard' });
    expect(older.heroId).toBeNull();
    expect(older.drops).toBeUndefined();
    const sandbox = matchConfigFromSave(
      { mapId: 'range', difficultyId: 'medium', mode: 'sandbox' },
      { hero: DAMAGE },
    );
    expect(sandbox.heroId).toBeUndefined();
  });

  it('a damaged Loadout field invalidates the save instead of crashing later', () => {
    const raw = JSON.parse(JSON.stringify(savedMatch(pick))) as { config: { drops: unknown } };
    raw.config.drops = { [dropId]: -1 };
    expect(checkMatchSave(raw)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('G3 F6', () => {
  it('hasSavedMatch reflects the resume slot', async () => {
    const m = await MetaService.open({
      kv: createMemoryStore(),
      readSettings: () => DEFAULT_SETTINGS,
      persist: () => Promise.resolve(true),
    });
    expect(m.hasSavedMatch()).toBe(false);
    m.saveMatch(savedMatch(pick));
    expect(m.hasSavedMatch()).toBe(true);
    m.beginNewMatch();
    expect(m.hasSavedMatch()).toBe(false);
  });

  it('the meta schemas live in src/data/schemas.ts (re-exported from meta)', () => {
    expect(ProfileSchema).toBe(dataSchemas.ProfileSchema);
    expect(ProgressionSchema).toBe(dataSchemas.ProgressionSchema);
    expect(ProfileSchema.safeParse(defaultProfile()).success).toBe(true);
  });

  it('SettingsSchema keeps the old sanitizer behaviour', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings([1, 2])).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({
      musicVolume: 0.5,
      sfxVolume: 0.8,
      graphics: 'auto', // P5-30: Auto is the default
      autoStart: false,
      unlockAll: false,
      reduceMotion: null, // P5-58: null = follow the OS
      settingsVersion: 2, // G5 F8
    });
    expect(
      sanitizeSettings({
        musicVolume: 2,
        sfxVolume: -1,
        graphics: 'ultra',
        autoStart: 'yes',
        unlockAll: true,
        extra: 1,
      }),
    ).toEqual({
      musicVolume: 1,
      sfxVolume: 0,
      graphics: 'auto',
      autoStart: false,
      unlockAll: true,
      reduceMotion: null, // P5-58
      settingsVersion: 2, // G5 F8
    });
    expect(sanitizeSettings({ musicVolume: NaN, sfxVolume: Infinity, graphics: 'low' })).toEqual({
      ...DEFAULT_SETTINGS,
      graphics: 'low',
    });
  });
});
