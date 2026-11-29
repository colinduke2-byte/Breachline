/**
 * The meta service: owns the profile and the match save in memory, persists them through a
 * `KvStore` (IndexedDB → localStorage → memory) and gives the scenes a SYNC API.
 *
 *   const meta = await sharedMeta();        // once at boot (Menu / Game await it)
 *   meta.profile                            // current profile (read-only)
 *   meta.commit(next)                       // replace + persist (queued, coalesced)
 *   meta.matchSave / saveMatch / clearMatch // the resume slot; hasSavedMatch()
 *   meta.exportCode() / importCode(code, 'merge' | 'replace')
 *   meta.takeNotices()                      // one-shot toasts (e.g. "saved match discarded")
 *   meta.storageWarning                     // persistent "progress isn't being saved" line, or null
 *
 * Writes are serialized on one promise chain and coalesced (only the latest profile / match
 * value is written), so a burst of commits costs one write. Nothing here throws.
 *
 * Storage safety (G3 F1):
 * - A key whose READ failed is never written until a later read succeeds (retried before every
 *   write). A failed profile read never becomes a first run: the session runs on a placeholder
 *   (or the mirror copy), says so, and once the stored profile can be read the session's gains
 *   (XP, shards, tower XP... earned or spent since boot) are ADDED to it (`addSessionGains`,
 *   G3-delta N2), so nothing of either side is lost and nothing spent is refunded.
 * - The profile is mirrored to localStorage (`openMirrorStore`) on every write. On load the valid
 *   copy with the newer `updatedAt` wins, which also reconciles a boot that ran on the
 *   localStorage fallback. A match saved on that fallback is moved to the primary store.
 * - A failed write keeps the value dirty (retried on the next write) and raises a notice; the
 *   IndexedDB store itself reopens its connection and retries once (kv.ts).
 * - The memory-only fallback is announced ("Progress can't be saved in this browser mode").
 *
 * Reward atomicity (G3 F4): a profile commit and a match save/clear made in the same synchronous
 * call (`MatchSession.award`) go out in ONE `setMany` (one IndexedDB transaction).
 *
 * Settings stay owned by `SettingsStore` (localStorage); the profile keeps a mirror of them that
 * is refreshed on every write and travels in export codes.
 */
import type { WorldSnapshot } from '@sim/world';
import {
  openKvStore,
  openMirrorStore,
  type KvEntry,
  type KvKind,
  type KvRead,
  type KvStore,
} from './kv';
import {
  DECODE_ERROR_TEXT,
  decodeProfile,
  encodeProfile,
  importProfile,
  type DecodeResult,
  type ImportMode,
} from './exportCode';
import { MATCH_DISCARD_TEXT, checkMatchSave, type MatchSave } from './matchSave';
import { addSessionGains, defaultProfile, migrateProfile } from './profile';
import { mergeLabLevels, sanitizeLabLevels, type LabLevels } from './labs'; // P5-63
import { loadDeviceExtras, type ExtrasStorage } from './extras'; // G5 F2
import {
  bindProfileStateSource,
  foldDeviceState,
  profileLabs,
  withLabs,
  type DeviceState,
} from './profileState'; // G5 F2
import { applyTowerXpOnly, consumeSupportDrops } from './progression';
import type { Profile } from './schema';
import { PAID_AWARDS_KEPT, quitToken, quitTowerXpFromSave, type MetaHost } from './session';
import { SettingsStore, sanitizeSettings, type Settings } from './settings';

export const PROFILE_KEY = 'profile';
export const MATCH_KEY = 'match';
/**
 * P5-63: the OLD home of the Tower Lab levels (`LabLevels` JSON). G5 F2: read once, folded into
 * `Profile.labs`, then deleted in the same transaction as the profile write that holds them.
 */
export const LABS_KEY = 'labs';
/** Prefix of backup copies of an unreadable / newer-version profile (never overwritten). */
export const PROFILE_BACKUP_PREFIX = 'profile.backup.';

export const PROFILE_NOTICE = {
  invalid:
    'Your profile could not be read, so a new one was started. The old data was kept as a backup.',
  newer:
    'Your profile is from a newer version of Breachline, so a new one was started. Update the game to get it back.',
} as const;

/** G3 F1: storage health texts (`takeNotices` once, `storageWarning` while it lasts). */
export const STORAGE_NOTICE = {
  memory: "Progress can't be saved in this browser mode.",
  readFailed:
    "Your saved progress couldn't be loaded right now. It won't be overwritten; the game keeps trying.",
  writeFailed: "Progress couldn't be saved. The game keeps trying.",
} as const;

export interface MetaServiceOptions {
  /** Default: `openKvStore()` (browser globals). */
  kv?: KvStore;
  /**
   * G3 F1: the profile's second copy. Default: `openMirrorStore(kv)` when `kv` is not injected,
   * none when it is (tests pass one explicitly). null = no mirror.
   */
  mirror?: KvStore | null;
  /** Default: `Date.now`. Meta-only; the sim never sees it. */
  now?: () => number;
  /** Default: a fresh `SettingsStore().get()` (other scenes own their own stores). */
  readSettings?: () => Readonly<Settings>;
  /**
   * G5 F2: where the old per-device extras record (achievements, daily crate) is read for the
   * one-time fold. Default: localStorage when `kv` is not injected, none when it is.
   */
  extrasStorage?: ExtrasStorage | null;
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

function parse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null; // present but unreadable
  }
}

type Slot = 'primary' | 'mirror';
type Key = typeof PROFILE_KEY | typeof MATCH_KEY | typeof LABS_KEY;
const slotKey = (slot: Slot, key: Key): string => `${slot}:${key}`;

/** A profile read from one store: valid, or present-but-unusable (backed up), or nothing. */
type ProfileRead =
  | { kind: 'valid'; profile: Profile; migrated: boolean }
  | { kind: 'invalid'; error: keyof typeof PROFILE_NOTICE }
  | { kind: 'missing' }
  | { kind: 'error' };

export class MetaService implements MetaHost {
  private p!: Profile;
  /** 'placeholder' = a default built because nothing could be read (never written over a store
   *  whose read failed, and never mirrored while the primary is unread). */
  private profileBase: 'stored' | 'placeholder' = 'stored';
  /**
   * N2: while the primary profile is unread, the profile this session started from (placeholder
   * or mirror copy); the session's gains are measured against it on recovery. null = the
   * session runs on the primary's own data.
   */
  private sessionBase: Profile | null = null;
  private match: MatchSave | null = null;
  private notices: string[] = [];
  private chain: Promise<unknown> = Promise.resolve();
  private profileDirty = false;
  private matchDirty = false;
  /** G5 F2: this device's pre-G5 state, read at load (folded into profiles that lack it). */
  private device: DeviceState = { labs: null, extras: null };
  /** G5 F2: the old `labs` key still exists (deleted with the next profile write). */
  private labsKeyPending = false;
  private readonly extrasStorage: ExtrasStorage | null | undefined;
  private persistAsked = false;
  private writeFailing = false;
  /** A match moved from the localStorage fallback: delete its copy once the primary has it. */
  private mirrorMatchStale = false;
  /** `slot:key` whose last read failed: not written until a read succeeds. */
  private readonly unread = new Set<string>();
  readonly now: () => number;
  private readonly readSettings: () => Readonly<Settings>;
  private readonly writeSettings: (s: Settings) => void;
  private readonly persistFn: () => Promise<boolean>;

  private constructor(
    private readonly kv: KvStore,
    private readonly mirror: KvStore | null,
    opts: MetaServiceOptions,
  ) {
    this.now = opts.now ?? (() => Date.now());
    this.readSettings = opts.readSettings ?? (() => new SettingsStore().get());
    this.writeSettings = opts.writeSettings ?? ((s) => new SettingsStore().set(s));
    this.persistFn = opts.persist ?? defaultPersist;
    this.extrasStorage = opts.extrasStorage !== undefined ? opts.extrasStorage : opts.kv ? null : undefined;
  }

  /** Load the profile and the match save. Never rejects. */
  static async open(opts: MetaServiceOptions = {}): Promise<MetaService> {
    const kv = opts.kv ?? (await openKvStore());
    const mirror = opts.mirror !== undefined ? opts.mirror : opts.kv ? null : openMirrorStore(kv);
    const svc = new MetaService(kv, mirror === kv ? null : mirror, opts);
    await svc.load();
    return svc;
  }

  private store(slot: Slot): KvStore | null {
    return slot === 'primary' ? this.kv : this.mirror;
  }

  private async readSafe(store: KvStore, key: string): Promise<KvRead> {
    try {
      return await store.read(key);
    } catch {
      return { status: 'error' };
    }
  }

  /** Read + migrate one store's profile; an unusable one is backed up in that store. */
  private async readProfile(slot: Slot): Promise<ProfileRead> {
    const store = this.store(slot);
    if (!store) return { kind: 'missing' };
    const r = await this.readSafe(store, PROFILE_KEY);
    if (r.status === 'error') return { kind: 'error' };
    if (r.status === 'missing') return { kind: 'missing' };
    const m = migrateProfile(parse(r.value));
    if (m.ok) return { kind: 'valid', profile: m.profile, migrated: m.from !== m.profile.version };
    await store.set(`${PROFILE_BACKUP_PREFIX}${this.now()}`, r.value);
    return { kind: 'invalid', error: m.error };
  }

  /** Read one store's match save (undefined = none / unreadable / discarded). */
  private async readMatch(slot: Slot): Promise<MatchSave | null | 'error'> {
    const store = this.store(slot);
    if (!store) return null;
    const r = await this.readSafe(store, MATCH_KEY);
    if (r.status === 'error') return 'error';
    if (r.status === 'missing') return null;
    const c = checkMatchSave(parse(r.value));
    if (c.ok) return c.save;
    this.notices.push(MATCH_DISCARD_TEXT[c.reason]);
    await store.delete(MATCH_KEY);
    return null;
  }

  private async load(): Promise<void> {
    const now = this.now();
    let settings: Readonly<Settings>;
    try {
      settings = this.readSettings();
    } catch {
      settings = sanitizeSettings({});
    }

    // ── profile: the valid copy with the newer updatedAt ──
    const prim = await this.readProfile('primary');
    const mirr = await this.readProfile('mirror');
    if (prim.kind === 'error') this.unread.add(slotKey('primary', PROFILE_KEY));
    if (mirr.kind === 'error') this.unread.add(slotKey('mirror', PROFILE_KEY));
    const pv = prim.kind === 'valid' ? prim : null;
    const mv = mirr.kind === 'valid' ? mirr : null;
    let write = false;
    if (pv && (!mv || pv.profile.updatedAt >= mv.profile.updatedAt)) {
      this.p = pv.profile;
      write = pv.migrated || !mv || mv.profile.updatedAt !== pv.profile.updatedAt;
    } else if (mv) {
      this.p = mv.profile;
      write = true; // the primary is behind (or unreadable: then it is held back, see unread)
    } else {
      this.p = defaultProfile(now, settings);
      if (prim.kind === 'error') this.profileBase = 'placeholder';
      else {
        write = true; // a real first run (or the stored one was backed up)
        const bad = prim.kind === 'invalid' ? prim : mirr.kind === 'invalid' ? mirr : null;
        if (bad) this.notices.push(PROFILE_NOTICE[bad.error]);
      }
    }
    // ── G5 F2: fold this device's old Labs key and extras (achievements, crate) in, once ──
    const lr = await this.readSafe(this.kv, LABS_KEY);
    if (lr.status === 'error') this.unread.add(slotKey('primary', LABS_KEY));
    else if (lr.status === 'found') {
      this.device.labs = parse(lr.value);
      this.labsKeyPending = true;
    }
    if (this.extrasStorage !== null) {
      try {
        const ex = loadDeviceExtras(this.extrasStorage);
        this.device.extras = { achievements: ex.achievements, daily: ex.daily };
      } catch {
        /* unreadable: nothing to fold */
      }
    }
    const folded = foldDeviceState(this.p, this.device);
    if (folded !== this.p) {
      this.p = folded;
      if (this.profileBase === 'stored') write = true;
    }

    if (prim.kind === 'error') {
      this.notices.push(STORAGE_NOTICE.readFailed);
      this.sessionBase = this.p;
    }

    // ── match: the primary's, or a newer one left on the localStorage fallback ──
    const pm = await this.readMatch('primary');
    const mm = this.mirror ? await this.readMatch('mirror') : null;
    if (pm === 'error') this.unread.add(slotKey('primary', MATCH_KEY));
    const pms = pm === 'error' ? null : pm;
    const mms = mm === 'error' ? null : mm;
    if (mms && (!pms || mms.savedAt > pms.savedAt) && pm !== 'error') {
      this.match = mms;
      this.matchDirty = true; // move it to the primary store...
      this.mirrorMatchStale = true; // ...then drop the fallback's copy (after that write lands)
    } else this.match = pms;
    if (mms && this.mirror && !this.mirrorMatchStale && pm !== 'error') {
      await this.mirror.delete(MATCH_KEY); // older than the primary's: drop it
    }

    if (this.kv.kind === 'memory' && !this.mirror) this.notices.push(STORAGE_NOTICE.memory);
    if (write) this.profileDirty = true;
    if (this.profileDirty || this.matchDirty) this.schedule();
  }

  get backend(): KvKind {
    return this.kv.kind;
  }

  /**
   * G3 F1: a one-line warning while progress is NOT being saved (memory-only browser mode, a
   * profile that couldn't be read yet, failing writes), else null. The menu may show it.
   */
  get storageWarning(): string | null {
    if (this.kv.kind === 'memory' && !this.mirror) return STORAGE_NOTICE.memory;
    if (this.unread.has(slotKey('primary', PROFILE_KEY))) return STORAGE_NOTICE.readFailed;
    if (this.writeFailing) return STORAGE_NOTICE.writeFailed;
    return null;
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

  /** P5-63: Tower Lab levels (read-only). G5 F2: `Profile.labs`. */
  get labs(): LabLevels {
    return profileLabs(this.p);
  }

  /**
   * P5-63: replace the Lab levels and (a purchase) the profile together. G5 F2: one profile
   * commit (the levels are `Profile.labs`), so they can never be written apart from the Shards.
   */
  commitLabs(levels: LabLevels, profile?: Profile): void {
    this.commit(withLabs(profile ?? this.p, levels));
  }

  /** The resume slot (validated at load), or null. */
  get matchSave(): Readonly<MatchSave> | null {
    return this.match;
  }

  /**
   * G3 F6: a resumable match exists, so starting a new one (`beginNewMatch`) would replace it.
   * MapSelect / Loadout ask "Replace your saved match?" before starting when this is true.
   */
  hasSavedMatch(): boolean {
    return this.match !== null;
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
   * match used; P5-56: pay the tower XP it earned, like a quit) and clear the slot. The UI
   * confirms first (`hasSavedMatch`).
   */
  beginNewMatch(): void {
    this.discardMatch();
  }

  /**
   * Settle and clear the stored save without resuming it: pay its unpaid tower XP (P5-56, the
   * quit token stops a second payment), consume the Support Drops it used, clear the slot.
   * G5 F12: Game.ts calls this when `restoreMatch` rejects the save (a content change), so a
   * discarded match still pays its tower XP like a quit. No-op without a save.
   */
  discardMatch(): void {
    const old = this.match;
    if (!old) return;
    // P5-56: tower XP of the given-up match, once (token shared with MatchSession.abandon)
    const gains = quitTowerXpFromSave(old);
    if (Object.keys(gains).length > 0) {
      const token = old.matchId ? quitToken(old.matchId) : null;
      if (!token || !(this.p.paidAwards ?? []).includes(token)) {
        const next = applyTowerXpOnly(this.p, gains, null, this.now());
        const tokens = token ? [...(next.paidAwards ?? []), token].slice(-PAID_AWARDS_KEPT) : null;
        this.commit(tokens ? { ...next, paidAwards: tokens } : next);
      }
    }
    // end P5-56
    const used = (old.snapshot as Partial<WorldSnapshot> | null)?.state?.supportDropsUsed ?? {};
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

  /** Retry unread keys and pending writes now (also happens before every write). */
  retryStorage(): Promise<void> {
    this.schedule();
    return this.flush();
  }

  /** Resolves when every queued write has finished. */
  flush(): Promise<void> {
    return this.chain.then(() => undefined);
  }

  private schedule(): void {
    this.chain = this.chain.then(() => this.write()).catch(() => undefined);
  }

  private notice(text: string): void {
    if (!this.notices.includes(text)) this.notices.push(text);
  }

  /** Retry the reads that failed; reconcile what they return with the session's state. */
  private async retryUnread(): Promise<void> {
    for (const slot of ['primary', 'mirror'] as const) {
      if (!this.unread.has(slotKey(slot, PROFILE_KEY))) continue;
      const r = await this.readProfile(slot);
      if (r.kind === 'error') continue;
      this.unread.delete(slotKey(slot, PROFILE_KEY));
      const base = this.sessionBase;
      if (r.kind === 'valid' && base) {
        // G5 F2: fold the device state into the recovered copy too, like `base` got at load
        r.profile = foldDeviceState(r.profile, this.device);
        // N2: add what this session earned / spent since boot to the profile just read. A
        // placeholder base anchors on the read; a mirror base on whichever copy is newer.
        const anchor =
          this.profileBase === 'placeholder' || r.profile.updatedAt >= base.updatedAt
            ? r.profile
            : base;
        this.p = addSessionGains(anchor, base, this.p, this.now());
        this.sessionBase = anchor; // later gains (another slot recovering) count from here
        this.profileBase = 'stored';
      }
      // A recovered mirror is only a copy of a primary the session already read: kept as is.
      if (slot === 'primary') {
        this.profileBase = 'stored';
        this.sessionBase = null;
      }
      this.profileDirty = true;
    }
    if (this.unread.has(slotKey('primary', LABS_KEY))) {
      const lr = await this.readSafe(this.kv, LABS_KEY);
      if (lr.status !== 'error') {
        this.unread.delete(slotKey('primary', LABS_KEY));
        if (lr.status === 'found') {
          // G5 F2: the fold this key missed at load (per-Lab max: no purchase is lost)
          const old = sanitizeLabLevels(parse(lr.value));
          this.p = withLabs(this.p, mergeLabLevels(profileLabs(this.p), old));
          this.labsKeyPending = true;
          this.profileDirty = true;
        }
      }
    }
    if (this.unread.has(slotKey('primary', MATCH_KEY))) {
      const m = await this.readMatch('primary');
      if (m !== 'error') {
        this.unread.delete(slotKey('primary', MATCH_KEY));
        // A match started since then replaces it; otherwise it becomes resumable again.
        if (m && this.match === null && !this.matchDirty) this.match = m;
      }
    }
  }

  private canWrite(slot: Slot, key: Key): boolean {
    if (this.unread.has(slotKey(slot, key))) return false;
    // A placeholder must not get a newer updatedAt than the unread real profile anywhere.
    return !(
      key === PROFILE_KEY &&
      this.profileBase === 'placeholder' &&
      this.unread.has(slotKey('primary', PROFILE_KEY))
    );
  }

  private async write(): Promise<void> {
    if (this.unread.size > 0) await this.retryUnread();
    if (!this.profileDirty && !this.matchDirty) return;

    let profileJson: string | null = null;
    if (this.profileDirty) {
      let settings: Settings;
      try {
        settings = sanitizeSettings(this.readSettings());
      } catch {
        settings = this.p.settings;
      }
      this.p = { ...this.p, settings };
      profileJson = JSON.stringify(this.p);
    }
    // Profile first: on a non-transactional store a crash between the two keeps the reward and
    // the save (the award token then stops a second payment), never the reverse.
    const entries: KvEntry[] = [];
    const wroteProfile = profileJson !== null && this.canWrite('primary', PROFILE_KEY);
    if (wroteProfile) entries.push({ key: PROFILE_KEY, value: profileJson });
    const wroteMatch = this.matchDirty && this.canWrite('primary', MATCH_KEY);
    if (wroteMatch) {
      entries.push({ key: MATCH_KEY, value: this.match ? JSON.stringify(this.match) : null });
    }
    // G5 F2: the old Labs key goes in the same transaction as the profile that now holds them
    const dropLabsKey =
      wroteProfile && this.labsKeyPending && this.canWrite('primary', LABS_KEY);
    if (dropLabsKey) entries.push({ key: LABS_KEY, value: null });
    if (wroteProfile) this.profileDirty = false;
    if (wroteMatch) this.matchDirty = false;

    let ok = true;
    if (entries.length > 0) {
      try {
        ok = await this.kv.setMany(entries);
      } catch {
        ok = false;
      }
      if (!ok) {
        // Keep them dirty unless something newer was queued meanwhile (still dirty anyway).
        if (wroteProfile) this.profileDirty = true;
        if (wroteMatch) this.matchDirty = true;
      } else if (dropLabsKey) this.labsKeyPending = false;
    }
    if (profileJson !== null && this.mirror && this.canWrite('mirror', PROFILE_KEY)) {
      try {
        await this.mirror.set(PROFILE_KEY, profileJson);
      } catch {
        /* the mirror is a best-effort copy */
      }
    }
    if (ok && wroteMatch && this.mirrorMatchStale && this.mirror) {
      this.mirrorMatchStale = false;
      try {
        await this.mirror.delete(MATCH_KEY);
      } catch {
        /* removed next boot (older than the primary's) */
      }
    }
    if (!ok) {
      if (!this.writeFailing) this.notice(STORAGE_NOTICE.writeFailed);
      this.writeFailing = true;
    } else if (entries.length > 0) this.writeFailing = false;
  }
}

let shared: Promise<MetaService> | null = null;
let sharedSync: MetaService | null = null;

/** The app-wide service (opened on first call). */
export function sharedMeta(): Promise<MetaService> {
  shared ??= MetaService.open().then((m) => {
    sharedSync = m;
    bindProfileStateSource(() => m.profile); // G5 F2: `loadExtras()` overlays this profile
    return m;
  });
  return shared;
}

/** The app-wide service if it has finished loading, else null (scenes wait on `sharedMeta()`). */
export function sharedMetaIfReady(): MetaService | null {
  return sharedSync;
}
