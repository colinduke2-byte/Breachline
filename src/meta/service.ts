/**
 * The meta service: owns the profile and the match save in memory, persists them through a
 * `KvStore` (IndexedDB → localStorage → memory) and gives the scenes a SYNC API.
 *
 *   const meta = await sharedMeta();        // once at boot (Menu / Game await it)
 *   meta.profile                            // current profile (read-only)
 *   meta.commit(next)                       // replace + persist (queued, coalesced)
 *   meta.matchSave / saveMatch / clearMatch // the resume slot
 *   meta.exportCode() / importCode(code, 'merge' | 'replace')
 *   meta.takeNotices()                      // one-shot toasts (e.g. "saved match discarded")
 *
 * Writes are serialized on one promise chain and coalesced (only the latest profile / match
 * value is written), so a burst of commits costs one write. Nothing here throws: storage
 * failures degrade to "not persisted". Settings stay owned by `SettingsStore` (localStorage);
 * the profile keeps a mirror that is refreshed on every write and travels in export codes.
 */
import type { WorldSnapshot } from '@sim/world';
import { openKvStore, type KvKind, type KvStore } from './kv';
import {
  DECODE_ERROR_TEXT,
  decodeProfile,
  encodeProfile,
  importProfile,
  type DecodeResult,
  type ImportMode,
} from './exportCode';
import { MATCH_DISCARD_TEXT, checkMatchSave, type MatchSave } from './matchSave';
import { defaultProfile, migrateProfile } from './profile';
import { consumeSupportDrops } from './progression';
import type { Profile } from './schema';
import type { MetaHost } from './session';
import { SettingsStore, sanitizeSettings, type Settings } from './settings';

export const PROFILE_KEY = 'profile';
export const MATCH_KEY = 'match';
/** Prefix of backup copies of an unreadable / newer-version profile (never overwritten). */
export const PROFILE_BACKUP_PREFIX = 'profile.backup.';

export const PROFILE_NOTICE = {
  invalid:
    'Your profile could not be read, so a new one was started. The old data was kept as a backup.',
  newer:
    'Your profile is from a newer version of Breachline, so a new one was started. Update the game to get it back.',
} as const;

export interface MetaServiceOptions {
  /** Default: `openKvStore()` (browser globals). */
  kv?: KvStore;
  /** Default: `Date.now`. Meta-only; the sim never sees it. */
  now?: () => number;
  /** Default: a fresh `SettingsStore().get()` (other scenes own their own stores). */
  readSettings?: () => Readonly<Settings>;
  /** Applies imported settings on a 'replace' import. Default: `new SettingsStore().set(s)`. */
  writeSettings?: (s: Settings) => void;
  /** `navigator.storage.persist()` (PLAN §2.5). Called once, on the first match save. */
  persist?: () => Promise<boolean>;
}

export type ImportResult = { ok: true; profile: Profile } | { ok: false; error: string };

function defaultPersist(): Promise<boolean> {
  try {
    const s = (globalThis as { navigator?: { storage?: { persist?: () => Promise<boolean> } } })
      .navigator?.storage;
    return s?.persist ? s.persist().catch(() => false) : Promise.resolve(false);
  } catch {
    return Promise.resolve(false);
  }
}

function parse(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null; // present but unreadable
  }
}

export class MetaService implements MetaHost {
  private p: Profile;
  private match: MatchSave | null;
  private notices: string[];
  private chain: Promise<unknown> = Promise.resolve();
  private profileDirty = false;
  private matchDirty = false;
  private persistAsked = false;
  readonly now: () => number;
  private readonly readSettings: () => Readonly<Settings>;
  private readonly writeSettings: (s: Settings) => void;
  private readonly persistFn: () => Promise<boolean>;

  private constructor(
    private readonly kv: KvStore,
    opts: MetaServiceOptions,
    loaded: { profile: Profile; match: MatchSave | null; notices: string[] },
  ) {
    this.now = opts.now ?? (() => Date.now());
    this.readSettings = opts.readSettings ?? (() => new SettingsStore().get());
    this.writeSettings = opts.writeSettings ?? ((s) => new SettingsStore().set(s));
    this.persistFn = opts.persist ?? defaultPersist;
    this.p = loaded.profile;
    this.match = loaded.match;
    this.notices = loaded.notices;
  }

  /** Load the profile and the match save. Never rejects. */
  static async open(opts: MetaServiceOptions = {}): Promise<MetaService> {
    const kv = opts.kv ?? (await openKvStore());
    const now = opts.now ?? (() => Date.now());
    const settings = (opts.readSettings ?? (() => new SettingsStore().get()))();
    const notices: string[] = [];
    let writeProfile: boolean;

    let profile: Profile;
    const rawText = await kv.get(PROFILE_KEY);
    const raw = parse(rawText);
    if (raw === undefined) {
      profile = defaultProfile(now(), settings); // first run (v0: settings only)
      writeProfile = true;
    } else {
      const r = migrateProfile(raw);
      if (r.ok) {
        profile = r.profile;
        writeProfile = r.from !== profile.version;
      } else {
        await kv.set(`${PROFILE_BACKUP_PREFIX}${now()}`, rawText ?? '');
        notices.push(PROFILE_NOTICE[r.error]);
        profile = defaultProfile(now(), settings);
        writeProfile = true;
      }
    }

    let match: MatchSave | null = null;
    const rawMatch = parse(await kv.get(MATCH_KEY));
    if (rawMatch !== undefined) {
      const c = checkMatchSave(rawMatch);
      if (c.ok) match = c.save;
      else {
        notices.push(MATCH_DISCARD_TEXT[c.reason]);
        await kv.delete(MATCH_KEY);
      }
    }

    const svc = new MetaService(kv, opts, { profile, match, notices });
    if (writeProfile) svc.commit(profile);
    return svc;
  }

  get backend(): KvKind {
    return this.kv.kind;
  }

  get profile(): Readonly<Profile> {
    return this.p;
  }

  /** Replace the profile and persist it (the settings mirror is refreshed on write). */
  commit(next: Profile): void {
    this.p = next;
    this.profileDirty = true;
    this.schedule();
  }

  /** The resume slot (validated at load), or null. */
  get matchSave(): Readonly<MatchSave> | null {
    return this.match;
  }

  saveMatch(save: MatchSave): void {
    this.match = save;
    this.matchDirty = true;
    this.schedule();
    if (!this.persistAsked) {
      this.persistAsked = true;
      void this.persistFn().catch(() => false);
    }
  }

  clearMatch(): void {
    if (this.match === null && !this.matchDirty) return;
    this.match = null;
    this.matchDirty = true;
    this.schedule();
  }

  /**
   * A new match is starting: settle a stale save it replaces (remove the Support Drops that
   * match used, nothing is paid) and clear the slot.
   */
  beginNewMatch(): void {
    const old = this.match;
    if (!old) return;
    const used = (old.snapshot as WorldSnapshot).state?.supportDropsUsed ?? {};
    const delta: Record<string, number> = {};
    for (const [id, n] of Object.entries(used)) {
      const d = n - (old.progress.dropsConsumed[id] ?? 0);
      if (d > 0) delta[id] = d;
    }
    if (Object.keys(delta).length > 0) this.commit(consumeSupportDrops(this.p, delta, this.now()));
    this.clearMatch();
  }

  /** One-shot messages for the menu (each returned once). */
  takeNotices(): string[] {
    const n = this.notices;
    this.notices = [];
    return n;
  }

  /** Profile → save code (with the current settings). */
  exportCode(): string {
    return encodeProfile({ ...this.p, settings: sanitizeSettings(this.readSettings()) });
  }

  /** Decode without applying (the import UI shows level / shards before asking merge or replace). */
  previewImport(code: string): DecodeResult {
    return decodeProfile(code);
  }

  /** Apply a save code. `replace` also applies its settings on this device. */
  importCode(code: string, mode: ImportMode): ImportResult {
    const r = importProfile(this.p, code, mode, this.now());
    if (!r.ok) return { ok: false, error: DECODE_ERROR_TEXT[r.error] };
    this.commit(r.profile);
    if (mode === 'replace') {
      try {
        this.writeSettings(r.profile.settings);
      } catch {
        /* settings not applied */
      }
    }
    return r;
  }

  /** Resolves when every queued write has finished. */
  flush(): Promise<void> {
    return this.chain.then(() => undefined);
  }

  private schedule(): void {
    this.chain = this.chain.then(() => this.write()).catch(() => undefined);
  }

  private async write(): Promise<void> {
    if (this.profileDirty) {
      this.profileDirty = false;
      let settings: Settings;
      try {
        settings = sanitizeSettings(this.readSettings());
      } catch {
        settings = this.p.settings;
      }
      this.p = { ...this.p, settings };
      await this.kv.set(PROFILE_KEY, JSON.stringify(this.p));
    }
    if (this.matchDirty) {
      this.matchDirty = false;
      const m = this.match;
      if (m) await this.kv.set(MATCH_KEY, JSON.stringify(m));
      else await this.kv.delete(MATCH_KEY);
    }
  }
}

let shared: Promise<MetaService> | null = null;
let sharedSync: MetaService | null = null;

/** The app-wide service (opened on first call). */
export function sharedMeta(): Promise<MetaService> {
  shared ??= MetaService.open().then((m) => (sharedSync = m));
  return shared;
}

/** The app-wide service if it has finished loading, else null (scenes wait on `sharedMeta()`). */
export function sharedMetaIfReady(): MetaService | null {
  return sharedSync;
}
