/**
 * P7-54: pure (Phaser-free) models of the round splash and the cash pop-ups, so tests can import
 * them without loading Phaser. `roundSplash.ts` / `cashPopups.ts` draw them.
 */
import { standardContent } from '@data/standard';
import { formatCash } from '../format';
import { FX_UI } from '../theme';

const S = FX_UI.splash;
const P = FX_UI.cash;

export interface SplashFrame {
  /** False once the splash is over. */
  active: boolean;
  alpha: number;
  /** Stamp scale (1 = settled). */
  scale: number;
}

/** Splash length in ms. */
export const splashDuration = (boss: boolean): number => (boss ? S.bossMs : S.ms);

/** State of a splash `age` ms after it started (pure; reduce = fade only, no slam). */
export function splashFrame(age: number, boss: boolean, reduce: boolean): SplashFrame {
  const total = splashDuration(boss);
  if (age < 0 || age >= total) return { active: false, alpha: 0, scale: 1 };
  const fin = Math.min(1, age / S.fadeInMs);
  const fout = Math.min(1, (total - age) / S.fadeOutMs);
  const alpha = Math.max(0, Math.min(fin, fout));
  if (reduce) return { active: true, alpha, scale: 1 };
  const k = Math.min(1, age / S.slamMs);
  const ease = 1 - (1 - k) * (1 - k); // ease-out
  return { active: true, alpha, scale: S.slamScale + (1 - S.slamScale) * ease };
}

let bossNames: Map<number, string> | null = null;

/**
 * Name of the boss unit of `round` in the STANDARD round set, or null (no boss that round).
 * @deprecated G7-D4: the HUD uses `UiViewModel.roundHasBoss` (the active round set, from the
 * port). Kept only for tests/ui/p7-54-ui.test.ts; see docs/requests.md to delete both.
 */
export function roundBossName(round: number): string | null {
  if (!bossNames) {
    bossNames = new Map();
    const units = new Map<string, { boss?: boolean; name: string }>();
    for (const u of (standardContent.units ?? []) as readonly {
      id: string;
      boss?: boolean;
      name: string;
    }[])
      units.set(u.id, u);
    const set = standardContent.roundSets?.[0];
    for (const r of set?.rounds ?? []) {
      for (const g of r.groups) {
        const u = units.get(g.unit);
        if (u?.boss) {
          bossNames.set(r.round, u.name);
          break;
        }
      }
    }
  }
  return bossNames.get(round) ?? null;
}

export interface PopupFrame {
  active: boolean;
  /** Offset up from the spawn point (px, positive = up). */
  rise: number;
  alpha: number;
  scale: number;
}

/** State of a pop-up `age` ms after it spawned (pure). */
export function popupFrame(age: number, reduce: boolean): PopupFrame {
  if (age < 0 || age >= P.ms) return { active: false, rise: 0, alpha: 0, scale: 1 };
  const k = age / P.ms;
  const alpha = k < 0.15 ? k / 0.15 : k > 0.6 ? Math.max(0, (1 - k) / 0.4) : 1;
  if (reduce) return { active: true, rise: 0, alpha: Math.min(alpha, 1 - k * 0.5), scale: 1 };
  const ease = 1 - (1 - k) * (1 - k);
  const pop = k < 0.12 ? 1 + (0.12 - k) * 3 : 1;
  return { active: true, rise: P.rise * ease, alpha, scale: pop };
}

/** The label of a pop-up. */
export const popupText = (amount: number): string => `+${formatCash(amount)}`;
