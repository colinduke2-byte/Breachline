/**
 * The "How to play" pages as a declarative model (P4-25). `HelpPanel.ts` only lays these blocks
 * out; the numbers and tower lists come from the content data through `threatGuide.ts`.
 */
import { challenges } from '@data/challenges';
import { rules } from '@data/rules';
import { standardContent } from '@data/standard';
import type { DamageType } from '@data/schemas';
import { HELP_TEXT as H } from './helpContent';
import {
  buildThreatGuide,
  sourceLabel,
  typeName,
  type GuideContent,
  type ThreatGuide,
  type TowerSource,
} from './threatGuide';

export type HelpBlock =
  | { kind: 'text'; text: string; tone?: 'plain' | 'good' | 'warn' | 'dim' }
  | { kind: 'heading'; text: string }
  | { kind: 'list'; items: readonly string[] }
  | { kind: 'columns'; cols: readonly { title: string; items: readonly string[] }[] }
  | {
      kind: 'damageTable';
      types: readonly DamageType[];
      rows: readonly { name: string; immune: readonly DamageType[] }[];
      immuneLabel: string;
      hitsLabel: string;
    };

export interface HelpPage {
  id: string;
  title: string;
  blocks: readonly HelpBlock[];
}

export interface HelpInput {
  guide: ThreatGuide;
  challenges: readonly { name: string; description: string }[];
  regenInterval: number;
  /** P5-53: display names by id, so the mechanics page can name the matching unit or tower. */
  unitNames?: Readonly<Record<string, string>>;
  towerNames?: Readonly<Record<string, string>>;
}

export function defaultHelpInput(): HelpInput {
  const content: GuideContent = {
    towers: standardContent.towers ?? [],
    heroes: standardContent.heroes ?? [],
    units: standardContent.units ?? [],
  };
  return {
    guide: buildThreatGuide(content),
    challenges,
    regenInterval: rules.regenInterval,
    unitNames: Object.fromEntries((standardContent.units ?? []).map((u) => [u.id, u.name])),
    towerNames: Object.fromEntries((standardContent.towers ?? []).map((t) => [t.id, t.name])),
  };
}

const labels = (list: readonly TowerSource[]): string[] => list.map(sourceLabel);
const unique = (list: readonly string[]): string[] => [...new Set(list)];
const lower = (t: DamageType): string => typeName(t).toLowerCase();

export function buildHelpPages(input: HelpInput = defaultHelpInput()): HelpPage[] {
  const g = input.guide;

  const damageRows = g.immuneUnits.map((u) => ({ name: u.name, immune: u.immune }));
  const counterLines: string[] = [];
  for (const u of g.immuneUnits) {
    const c = g.counters[u.id];
    if (!c) continue;
    const base = unique(c.base.map((s) => s.tower));
    const except = g.attackTowers.filter((t) => !base.includes(t));
    const ups = labels(c.upgrades);
    const hit =
      base.length === 0
        ? 'no tower at the start'
        : except.length < base.length
          ? `every tower except ${except.join(', ')}`
          : base.join(', ');
    const parts = [`${u.name} (immune: ${u.immune.map(lower).join(', ')}): ${hit}.`];
    if (ups.length > 0) parts.push(`Upgrades that work: ${ups.join(', ')}.`);
    counterLines.push(parts.join(' '));
  }

  const regenSeconds = `${input.regenInterval} second${input.regenInterval === 1 ? '' : 's'}`;

  const m = H.mechanics;
  const named = (text: string, name: string | undefined, noun: 'Seen on' | 'Tower'): string =>
    name ? `${text} ${noun === 'Tower' ? 'Tower' : 'Seen on'}: ${name}.` : text;
  const unitName = (id: string): string | undefined => input.unitNames?.[id];
  const mechanicsBlocks: HelpBlock[] = [{ kind: 'text', text: m.intro }];
  for (const e of [m.shields, m.phasing, m.healers, m.burrowers, m.hive] as const) {
    // A mechanic is listed once its unit exists in the content; names come from the data.
    if (input.unitNames && !unitName(e.unitId)) continue;
    mechanicsBlocks.push({ kind: 'heading', text: e.title });
    mechanicsBlocks.push({ kind: 'text', text: named(e.text, unitName(e.unitId), 'Seen on') });
  }
  // Towers: each is listed once it exists in the content (P5-61: ids are the real tower ids).
  // P5-58: on their own page ('mechanics-towers'); one page overflowed with all eight entries.
  const towerBlocks: HelpBlock[] = [];
  for (const e of [m.gravity, m.radar, m.inferno] as const) {
    const towerName = input.towerNames?.[e.towerId];
    if (input.towerNames && !towerName) continue;
    towerBlocks.push({ kind: 'heading', text: e.title });
    towerBlocks.push({ kind: 'text', text: named(e.text, towerName, 'Tower') });
  }

  return [
    {
      id: 'controls',
      title: 'Controls',
      blocks: [
        { kind: 'text', text: H.intro },
        {
          kind: 'columns',
          cols: [
            { title: 'PC', items: H.controls.pc },
            { title: 'Phone', items: H.controls.phone },
          ],
        },
      ],
    },
    {
      id: 'damage',
      title: 'Damage types',
      blocks: [
        { kind: 'text', text: H.damage.intro },
        {
          kind: 'damageTable',
          types: g.damageTypes,
          rows: damageRows,
          immuneLabel: H.damage.immune,
          hitsLabel: H.damage.hits,
        },
        { kind: 'text', text: H.damage.note, tone: 'dim' },
      ],
    },
    {
      id: 'counters',
      title: 'Who counters what',
      blocks: [{ kind: 'list', items: counterLines }],
    },
    {
      id: 'camo',
      title: 'Camo',
      blocks: [
        { kind: 'text', text: H.camo.intro },
        { kind: 'heading', text: H.camo.selfTitle },
        { kind: 'list', items: labels(g.camoDetectors) },
        { kind: 'heading', text: H.camo.auraTitle },
        { kind: 'list', items: labels(g.camoAuras) },
      ],
    },
    {
      id: 'flying',
      title: 'Flying units',
      blocks: [
        { kind: 'text', text: H.flying.intro },
        {
          kind: 'columns',
          cols: [
            { title: H.flying.airTitle, items: g.antiAir },
            { title: H.flying.groundTitle, items: g.groundOnly },
          ],
        },
      ],
    },
    {
      id: 'threats',
      title: 'Regen and bosses',
      blocks: [
        { kind: 'heading', text: H.regen.title },
        {
          kind: 'text',
          text: `${H.regen.text} A regen unit regrows a layer every ${regenSeconds}.`,
        },
        { kind: 'heading', text: H.bosses.title },
        {
          kind: 'text',
          text: `${H.bosses.text} (${g.bosses.map((b) => `${b.name} ${b.hp} HP`).join(', ')})`,
        },
      ],
    },
    // Only once at least one of the new mechanics exists in the content.
    ...(mechanicsBlocks.length > 1 || towerBlocks.length > 0
      ? [{ id: 'mechanics', title: 'New threats', blocks: mechanicsBlocks }]
      : []),
    ...(towerBlocks.length > 0
      ? [{ id: 'mechanics-towers', title: 'New towers', blocks: towerBlocks }]
      : []),
    {
      id: 'modes',
      title: 'Modes',
      blocks: [
        { kind: 'text', text: H.modes.intro },
        {
          kind: 'list',
          items: [H.modes.standard, H.modes.freeplay, H.modes.sandbox, H.modes.challenges],
        },
      ],
    },
    // P5-58: the challenge list grew past one page (P5-41/61/64); it gets its own page(s)
    ...challengePages(input.challenges),
  ];
}

/** P5-58: challenges per help page (one-line name + description each). */
const CHALLENGES_PER_PAGE = 5;

/** P5-58: the challenge list split into pages of `CHALLENGES_PER_PAGE`. */
function challengePages(list: readonly { name: string; description: string }[]): HelpPage[] {
  const out: HelpPage[] = [];
  for (let i = 0; i < list.length; i += CHALLENGES_PER_PAGE) {
    const n = out.length + 1;
    const pages = Math.ceil(list.length / CHALLENGES_PER_PAGE);
    out.push({
      id: n === 1 ? 'challenges' : `challenges-${n}`,
      title: pages > 1 ? `Challenges (${n}/${pages})` : 'Challenges',
      blocks: [
        {
          kind: 'list',
          items: list.slice(i, i + CHALLENGES_PER_PAGE).map((c) => `${c.name}: ${c.description}`),
        },
      ],
    });
  }
  return out;
}
