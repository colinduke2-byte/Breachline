/**
 * G6-fix-ui (G6 F1): the upgrade DETAIL view of one path card. The compact 3-path cards only
 * have room for pips, a buy button and a name, so tapping (touch) or hovering (mouse) the card
 * BODY opens a popover beside the side panel with everything the card cannot hold: tier name,
 * full description, every stat delta, abilities gained, cost and every lock reason.
 *
 * Pure (no Phaser): `upgradeDetailModel` turns a slot VM into lines, `detailPlacement` places the
 * popover, `ellipsize` / `firstSentence` build the MAXED card's one-line summary. `Hud.ts`
 * (`renderUpgradeDetail`, fenced `// G6-fix-ui`) draws it. The buy button keeps its own gesture
 * (press = buy, hold = repeat), so the detail never competes with it.
 *
 * Lock reasons come from the VM as-is: any `next.lockDetail` text (XP, challenge rules, the
 * one-T5-per-type rule from g6/t5, ...) is shown verbatim, so new lock kinds need no HUD change.
 */
import type { SelectedTowerVM, StatDeltaVM, UpgradeSlotVM } from '../port';
import { pathLockText } from './upgradePanel3';

/** Path letters for the header ("Path A"). */
const LETTERS = ['A', 'B', 'C'] as const;

export type DetailLineTone = 'ok' | 'warn' | 'info';

export interface DetailLine {
  text: string;
  tone: DetailLineTone;
}

/** Everything the detail popover shows for one path, top to bottom. */
export interface UpgradeDetailModel {
  path: number;
  /** "Path A · Overcharge" (just "Path A" when the VM has no path name). */
  header: string;
  /** "T3 Hotter Mix" (the tier the card buys), or the owned top tier when maxed. */
  title: string;
  status: 'buy' | 'locked' | 'maxed';
  /** "$1,234" for a buyable or locked tier; null when maxed. */
  cost: number | null;
  affordable: boolean;
  description: string;
  deltas: StatDeltaVM[];
  /** "Gains ability: Overdrive" lines. */
  gains: string[];
  /** Lock reasons, XP progress and cash, in that order. */
  notes: DetailLine[];
  /** The owned top tier of this path when the card shows a different (next) tier. */
  owned: { title: string; description: string } | null;
}

/** Crosspath lock wording for the detail (the card's short label stays `pathLockText`). */
export function crosspathText(crosspath: UpgradeSlotVM['crosspath']): string | null {
  if (crosspath === 'closed') return 'Path closed: two other paths already have upgrades';
  if (crosspath === 'capped') return 'Capped at T2: another path is past T2';
  return null;
}

/** Builds the detail model of `slot` (a path of the selected tower `sel`). */
export function upgradeDetailModel(
  sel: Pick<SelectedTowerVM, 'xpBar'>,
  slot: UpgradeSlotVM,
): UpgradeDetailModel {
  const letter = LETTERS[slot.path] ?? String(slot.path + 1);
  const header = slot.pathName ? `Path ${letter} · ${slot.pathName}` : `Path ${letter}`;
  const cur = slot.current ?? null;
  const next = slot.next;
  if (!next) {
    return {
      path: slot.path,
      header,
      title: cur ? `T${cur.tier} ${cur.name}` : `T${slot.owned}`,
      status: 'maxed',
      cost: null,
      affordable: true,
      description: cur?.description ?? '',
      deltas: [],
      gains: [],
      notes: [{ text: 'MAXED: top tier owned', tone: 'ok' }],
      owned: null,
    };
  }
  const notes: DetailLine[] = [];
  const cross = next.lockReason === 'pathCapped' ? crosspathText(slot.crosspath) : null;
  if (next.lockReason === 'pathCapped') {
    notes.push({ text: cross ?? 'Path capped', tone: 'warn' });
  } else if (next.lockReason !== null) {
    // Verbatim VM text first (XP remaining, challenge rules, one-T5-per-type, ...).
    notes.push({ text: next.lockDetail ?? pathLockText(slot) ?? 'Locked', tone: 'warn' });
  }
  const need = next.xpRequired ?? 0;
  if (need > 0 && sel.xpBar !== undefined) {
    const have = Math.floor(sel.xpBar.xp);
    notes.push({
      text: `Tower XP ${have.toLocaleString('en-US')} / ${need.toLocaleString('en-US')}`,
      tone: have >= need ? 'ok' : 'warn',
    });
  }
  if (!next.affordable) notes.push({ text: 'Not enough cash yet', tone: 'warn' });
  return {
    path: slot.path,
    header,
    title: `T${next.tier ?? slot.owned + 1} ${next.name}`,
    status: next.lockReason === null ? 'buy' : 'locked',
    cost: next.cost,
    affordable: next.affordable,
    description: next.description,
    deltas: next.deltas,
    gains: (next.gainsAbilities ?? []).map((n) => `Gains ability: ${n}`),
    notes,
    owned: cur ? { title: `Owned: T${cur.tier} ${cur.name}`, description: cur.description } : null,
  };
}

/** The name a card shows: the owned tier on MAXED and capped cards, else the tier it buys. */
export function cardTitle(slot: UpgradeSlotVM): string {
  const cur = slot.current ?? null;
  const next = slot.next;
  if (!next) return cur ? `T${cur.tier} ${cur.name}` : 'MAXED';
  if (slot.crosspath === 'capped' && cur) return `T${cur.tier} ${cur.name}`;
  return `T${next.tier ?? slot.owned + 1} ${next.name}`;
}

/** First sentence of a description (up to and including its period), trimmed. */
export function firstSentence(text: string): string {
  const t = text.trim();
  const m = /^(.+?[.!?])(\s|$)/.exec(t);
  return m?.[1] ?? t;
}

/**
 * Longest word-prefix of `text` that `fits` (with "…" when cut). `fits` measures one line, so
 * the Hud passes a Phaser Text width check; tests pass a character count.
 */
export function ellipsize(text: string, fits: (s: string) => boolean): string {
  if (fits(text)) return text;
  const words = text.split(/\s+/);
  for (let n = words.length - 1; n > 0; n--) {
    const s = `${words
      .slice(0, n)
      .join(' ')
      .replace(/[,;:.]$/, '')}…`;
    if (fits(s)) return s;
  }
  return '…';
}

/** Popover geometry (logical px). Kept left of the 320 px side panel, over the play area. */
export const DETAIL = {
  w: 460,
  pad: 16,
  /** Gap between the popover and the side panel. */
  gapX: 10,
  /** Margin from the screen top / bottom. */
  margin: 12,
  close: 44,
} as const;

/**
 * Top-left of the popover for a card at screen y `cardY`: aligned with the card's top, clamped
 * so the whole box stays on screen (`screenH`), right edge `DETAIL.gapX` left of `panelX`.
 */
export function detailPlacement(
  panelX: number,
  cardY: number,
  height: number,
  screenH: number,
): { x: number; y: number } {
  const x = panelX - DETAIL.gapX - DETAIL.w;
  const maxY = screenH - DETAIL.margin - height;
  const y = Math.max(DETAIL.margin, Math.min(cardY, maxY));
  return { x, y };
}
