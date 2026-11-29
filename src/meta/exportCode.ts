/**
 * Save codes (PLAN §2.6): move a profile between devices as one pasteable string.
 *
 * Format v1: `BL1:` + 8 hex chars (CRC-32 of the JSON) + `:` + lz-string base64 of the JSON.
 *   BL1:1a2b3c4d:N4IgLg...
 * - The prefix carries the CODE format version (not the profile version, which is inside the
 *   JSON and migrated by `migrateProfile`). An unknown higher prefix (`BL2:`) is 'newerCode'.
 * - The checksum is over the decompressed JSON, so it also catches a payload that decompresses
 *   to the wrong text. Whitespace anywhere in the code is ignored (codes pasted from chat apps
 *   often gain line breaks).
 * Only the profile is exported, never an in-progress match.
 */
import * as LZns from 'lz-string';
import { mergeProfiles, migrateProfile } from './profile';
import { ensureProfileState } from './profileState'; // G5 F2
import type { Profile } from './schema';

export const CODE_VERSION = 1;
export const CODE_PREFIX = `BL${CODE_VERSION}:`;

/** lz-string is CommonJS: Node exposes it as `default`, bundlers as named exports. */
const LZString = ((LZns as unknown as { default?: typeof LZns }).default ?? LZns) as typeof LZns;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (IEEE) of a string's UTF-16 code units, as 8 lowercase hex chars. */
export function crc32Hex(s: string): string {
  let c = 0xffffffff;
  for (let i = 0; i < s.length; i++) {
    const u = s.charCodeAt(i);
    c = (CRC_TABLE[(c ^ (u & 0xff)) & 0xff] as number) ^ (c >>> 8);
    c = (CRC_TABLE[(c ^ (u >>> 8)) & 0xff] as number) ^ (c >>> 8);
  }
  return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

export function encodeProfile(profile: Profile): string {
  const json = JSON.stringify(profile);
  return `${CODE_PREFIX}${crc32Hex(json)}:${LZString.compressToBase64(json)}`;
}

export type DecodeError =
  /** Not a Breachline code at all. */
  | 'format'
  /** A code from a newer build (`BL2:` …). */
  | 'newerCode'
  /** Damaged: checksum mismatch or undecodable payload. */
  | 'corrupt'
  /** The profile inside is from a newer build. */
  | 'newerProfile'
  /** Decoded fine but isn't a valid profile. */
  | 'invalid';

export type DecodeResult =
  { ok: true; profile: Profile; fromVersion: number } | { ok: false; error: DecodeError };

/** Human text for each decode error (UI toasts). */
export const DECODE_ERROR_TEXT: Readonly<Record<DecodeError, string>> = {
  format: "That isn't a Breachline save code.",
  newerCode: 'That code is from a newer version of Breachline. Update the game first.',
  corrupt: 'That code is damaged. Copy it again, all of it.',
  newerProfile: 'That save is from a newer version of Breachline. Update the game first.',
  invalid: "That code doesn't contain a valid save.",
};

/** Decode, verify and migrate a code. Never throws. */
export function decodeProfile(code: string): DecodeResult {
  const s = code.replace(/\s+/g, '');
  const m = /^BL(\d+):([0-9a-f]{8}):(.+)$/i.exec(s);
  if (!m) return { ok: false, error: 'format' };
  const ver = Number(m[1]);
  if (ver > CODE_VERSION) return { ok: false, error: 'newerCode' };
  if (ver !== CODE_VERSION) return { ok: false, error: 'format' };
  let json: string | null;
  try {
    json = LZString.decompressFromBase64(m[3] as string);
  } catch {
    json = null;
  }
  if (!json || crc32Hex(json) !== (m[2] as string).toLowerCase())
    return { ok: false, error: 'corrupt' };
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'corrupt' };
  }
  const r = migrateProfile(raw);
  if (!r.ok) return { ok: false, error: r.error === 'newer' ? 'newerProfile' : 'invalid' };
  return { ok: true, profile: r.profile, fromVersion: r.from };
}

export type ImportMode = 'merge' | 'replace';

/**
 * The profile after importing `code` into `local`. `replace` takes the imported profile whole
 * (its settings, Labs, achievements and crate state included: G5 F2, consistent with its Shards;
 * a pre-G5 code has none, so they are empty, never this device's); `merge` is `mergeProfiles`
 * (best of both, local settings).
 */
export function importProfile(
  local: Profile,
  code: string,
  mode: ImportMode,
  now: number,
): { ok: true; profile: Profile } | { ok: false; error: DecodeError } {
  const d = decodeProfile(code);
  if (!d.ok) return d;
  return {
    ok: true,
    profile:
      mode === 'replace'
        ? ensureProfileState({ ...d.profile, updatedAt: now })
        : mergeProfiles(local, d.profile, now),
  };
}
