import type { Page } from '@playwright/test';

/**
 * G6-E1: profile seeding and boot diagnostics for e2e specs.
 *
 * `seedProfileBeforeBoot` is the race-free way to start a spec with a given profile: an init script
 * writes it to the localStorage mirror (`breachline.kv.profile`) before any app code runs, dated
 * 2100 so the meta service prefers it over whatever IndexedDB holds (src/meta/service.ts: "the
 * valid copy with the newer updatedAt wins"). The same key is also the localStorage BACKEND's key,
 * so the seed is found even when IndexedDB fails to open within its timeout and the app falls back
 * to localStorage (src/meta/kv.ts `openKvStore`).
 *
 * Do NOT seed by writing IndexedDB from `page.evaluate` after the app has booted: the app's own
 * first-boot write of the default profile can land after the seed and replace it (WebKit's
 * IndexedDB is slow enough for that), and an IndexedDB-only seed is invisible to a boot that fell
 * back to localStorage. Both made p3-34's challenge test fail on WebKit / iPhone (G6-E1).
 *
 * Call it before the first `page.goto`. It applies to every later navigation of the page.
 */
export async function seedProfileBeforeBoot(
  page: Page,
  patch: Record<string, unknown> = {},
): Promise<void> {
  await page.addInitScript((p) => {
    const profile = {
      version: 1,
      updatedAt: 4_102_444_800_000, // 2100: newer than anything a boot writes
      xp: 0,
      level: 1,
      shards: 0,
      towerXp: {},
      unlocks: [],
      research: [],
      medals: {},
      supportDrops: {},
      settings: {},
      stats: {},
      ...p,
    };
    localStorage.setItem('breachline.kv.profile', JSON.stringify(profile));
  }, patch);
}

/** The real browser engine (`chromium` / `firefox` / `webkit`); device projects don't say. */
export function browserEngine(page: Page): string {
  return page.context().browser()?.browserType().name() ?? 'unknown';
}

/** A short summary of a stored profile JSON string (or why there is none). */
export interface StoredProfileSummary {
  state: 'found' | 'missing' | 'unparsable' | 'error' | 'no-store';
  level?: number;
  updatedAt?: number;
  medals?: string[];
  unlocks?: number;
  error?: string;
}

/** What the page shows and stores when a profile-dependent step fails. */
export interface ProfileDiagnostics {
  engine: string;
  scenes: string;
  mapSelect: {
    mapId: string | null;
    challengesOpen: boolean | null;
    challengeNote: string | null;
    /** The Challenges button label ("Challenges" / "Challenges  (locked)"). */
    buttonLabel: string | null;
  } | null;
  localStorageMirror: StoredProfileSummary;
  localStorageKeys: string[];
  indexedDb: StoredProfileSummary;
}

/**
 * Collects the active scenes, MapSelect's Challenges button label and note, and the profile copies
 * in localStorage and IndexedDB. The button label is how the LOADED profile shows: "(locked)"
 * means the app has a profile without the unlock; the note "Loading your profile..." means the
 * meta service has not finished loading. Never throws.
 */
export async function profileDiagnostics(page: Page): Promise<ProfileDiagnostics> {
  const engine = browserEngine(page);
  try {
    const d = await page.evaluate(async () => {
      const summarize = (raw: string | null | undefined): StoredProfileSummary => {
        if (raw === null || raw === undefined) return { state: 'missing' };
        try {
          const p = JSON.parse(raw) as {
            level?: number;
            updatedAt?: number;
            medals?: Record<string, unknown>;
            unlocks?: unknown[];
          };
          return {
            state: 'found',
            level: p.level,
            updatedAt: p.updatedAt,
            medals: Object.keys(p.medals ?? {}),
            unlocks: p.unlocks?.length ?? 0,
          };
        } catch {
          return { state: 'unparsable' };
        }
      };
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const g = (window as any).__breachline;
      const scenes =
        g?.scene
          .getScenes(true)
          .map((s: { scene: { key: string } }) => s.scene.key)
          .join(',') ?? '';
      const ms = g?.scene.getScene('MapSelect');
      let mapSelect: ProfileDiagnostics['mapSelect'] = null;
      if (ms && ms.sys.isActive()) {
        const labels: string[] = [];
        const walk = (o: { type?: string; text?: string; list?: unknown[] }): void => {
          if (o.type === 'Text' && typeof o.text === 'string' && o.text.startsWith('Challenges'))
            labels.push(o.text);
          for (const c of o.list ?? []) walk(c as typeof o);
        };
        if (ms.ui) walk(ms.ui);
        const buttonLabel = labels[0] ?? null;
        mapSelect = {
          mapId: ms.cfg?.mapId ?? null,
          challengesOpen: ms.challengesOpen ?? null,
          challengeNote: ms.challengeNote ?? null,
          buttonLabel,
        };
      }
      const lsKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('breachline')) lsKeys.push(k);
      }
      const idb = await new Promise<StoredProfileSummary>((resolve) => {
        const timer = setTimeout(() => resolve({ state: 'error', error: 'open timeout' }), 3000);
        const done = (v: StoredProfileSummary) => (clearTimeout(timer), resolve(v));
        try {
          const open = indexedDB.open('breachline');
          open.onerror = () => done({ state: 'error', error: String(open.error) });
          open.onsuccess = () => {
            const db = open.result;
            if (!db.objectStoreNames.contains('kv')) {
              db.close();
              return done({ state: 'no-store' });
            }
            const r = db.transaction('kv', 'readonly').objectStore('kv').get('profile');
            r.onsuccess = () => {
              db.close();
              done(summarize(r.result as string | undefined));
            };
            r.onerror = () => (db.close(), done({ state: 'error', error: String(r.error) }));
          };
        } catch (e) {
          done({ state: 'error', error: String(e) });
        }
      });
      return {
        scenes,
        mapSelect,
        localStorageMirror: summarize(localStorage.getItem('breachline.kv.profile')),
        localStorageKeys: lsKeys,
        indexedDb: idb,
      };
    });
    const out: ProfileDiagnostics = { engine, ...d };
    return out;
  } catch (e) {
    return {
      engine,
      scenes: `evaluate failed: ${String(e)}`,
      mapSelect: null,
      localStorageMirror: { state: 'error' },
      localStorageKeys: [],
      indexedDb: { state: 'error' },
    };
  }
}
