/**
 * Meta layer (Phase 3, P3-01): saves (IndexedDB with fallbacks), versioned profile + migrations,
 * export codes, autosave/resume and progression. No Phaser, no DOM access outside guarded
 * storage globals. Start with `service.ts` (runtime) and `progression.ts` (math).
 */
export * from './dailyReward';
export * from './exportCode';
export * from './extras';
export * from './kv';
export * from './matchSave';
export * from './medals';
export * from './modeRecords';
export * from './profile';
export * from './progression';
export * from './schema';
export * from './service';
export * from './session';
export * from './settings';
export * from './worldInputs';
