/**
 * Save-code flow logic (P3-22), separate from the DOM so it is unit-tested:
 * copy (clipboard with a manual-copy fallback signal), import preview and apply.
 * The meta service owns the real work (`exportCode`, `previewImport`, `importCode`).
 */
import { DECODE_ERROR_TEXT, type DecodeResult, type ImportMode } from '@meta/exportCode';
import type { Profile } from '@meta/schema';
import { levelForXp } from '@meta/progression';

/** The slice of `MetaService` the save-code UI uses. */
export interface SaveCodeMeta {
  readonly profile: Readonly<Profile>;
  exportCode(): string;
  previewImport(code: string): DecodeResult;
  importCode(
    code: string,
    mode: ImportMode,
  ): { ok: true; profile: Profile } | { ok: false; error: string };
}

export interface ClipboardLike {
  writeText(text: string): Promise<void>;
}

/** Try the clipboard. False means "show the code in a textarea to copy by hand". */
export async function copyToClipboard(
  text: string,
  clipboard: ClipboardLike | undefined = (
    globalThis as { navigator?: { clipboard?: ClipboardLike } }
  ).navigator?.clipboard,
): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

const n = (v: number): string => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function describe(p: Pick<Profile, 'xp' | 'shards' | 'medals'>): string {
  const medals = Object.values(p.medals).filter((m) => m.wins > 0).length;
  return `Level ${levelForXp(p.xp)}, ${n(p.xp)} XP, ${n(p.shards)} Shards, ${medals} medal${medals === 1 ? '' : 's'}`;
}

export type ImportPreview = { ok: true; lines: string[] } | { ok: false; text: string };

/** Decode a pasted code and describe it next to this device's profile. Applies nothing. */
export function previewSaveCode(meta: SaveCodeMeta, code: string): ImportPreview {
  const d = meta.previewImport(code);
  if (!d.ok) return { ok: false, text: DECODE_ERROR_TEXT[d.error] };
  return {
    ok: true,
    lines: [
      `Save code: ${describe(d.profile)}`,
      `This device: ${describe(meta.profile)}`,
      'Merge keeps the best of both. Replace overwrites this device, settings included.',
    ],
  };
}

export type ImportOutcome = { ok: true; text: string } | { ok: false; text: string };

/** Apply a pasted code. Errors come back as the `DECODE_ERROR_TEXT` line. */
export function applySaveCode(meta: SaveCodeMeta, code: string, mode: ImportMode): ImportOutcome {
  const r = meta.importCode(code, mode);
  if (!r.ok) return { ok: false, text: r.error };
  return {
    ok: true,
    text: `${mode === 'merge' ? 'Merged' : 'Replaced'}. Now: ${describe(r.profile)}.`,
  };
}
