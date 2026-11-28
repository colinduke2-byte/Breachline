import { version as pkgVersion } from '../../package.json';
/**
 * P4-10: tutorial and credits data. All text and geometry live here (golden rule 2); the logic in
 * `src/game/ui/tutorial/` only reads it. Wording has a touch and a mouse variant.
 */

export type TutorialStepId = 'place' | 'start' | 'upgrade' | 'target' | 'speed';

/** A tooltip text; `touch` is used on phones/tablets, `mouse` on PC. */
export interface TutorialText {
  touch: string;
  mouse: string;
}

export interface TutorialStepDef {
  id: TutorialStepId;
  title: string;
  /** Text per variant (`sub`), chosen by the flow from the live game state. */
  texts: Record<string, TutorialText>;
}

export const TUTORIAL_STEPS: readonly TutorialStepDef[] = [
  {
    id: 'place',
    title: 'Build a tower',
    texts: {
      card: {
        touch: 'Tap a tower card in the shop to pick it up.',
        mouse: 'Click a tower card in the shop (or press its number key).',
      },
      ghost: {
        touch:
          'Drag on the map to aim, then tap the green check to build. Towers go beside the path, not on it.',
        mouse: 'Move over the map and click a spot beside the path to build.',
      },
    },
  },
  {
    id: 'start',
    title: 'Start the round',
    texts: {
      go: {
        touch: 'Tap START. The swarm walks the path and your tower shoots it.',
        mouse: 'Click START (or press Space). The swarm walks the path and your tower shoots it.',
      },
    },
  },
  {
    id: 'upgrade',
    title: 'Upgrade it',
    texts: {
      select: {
        touch: 'Tap your tower to select it.',
        mouse: 'Click your tower to select it.',
      },
      act: {
        touch: 'Popping units earns cash. Tap an upgrade card when you can afford it.',
        mouse: 'Popping units earns cash. Click an upgrade card when you can afford it.',
      },
    },
  },
  {
    id: 'target',
    title: 'Targeting',
    texts: {
      select: {
        touch: 'Tap your tower to select it again.',
        mouse: 'Click your tower to select it again.',
      },
      act: {
        touch:
          'Targeting picks which unit it shoots: First, Last, Strong or Close. Tap to change it.',
        mouse:
          'Targeting picks which unit it shoots: First, Last, Strong or Close. Click (or Tab) to change it.',
      },
    },
  },
  {
    id: 'speed',
    title: 'Fast-forward',
    texts: {
      build: {
        touch: 'Start the next round, then tap this button again to speed things up.',
        mouse: 'Start the next round, then click this button again to speed things up.',
      },
      round: {
        touch: 'Tap this button to cycle the speed: 1x, 2x, 3x.',
        mouse: 'Click this button (or press Space) to cycle the speed: 1x, 2x, 3x.',
      },
    },
  },
];

export const TUTORIAL_UI = {
  /** Only the first Easy Dustfall game runs the tutorial. */
  mapId: 'dustfall-mine',
  difficultyId: 'easy',
  storageKey: 'breachline.tutorial.v1',
  depth: 1150,
  box: { w: 470, pad: 18, gapToTarget: 30, margin: 20, fontSize: 24, titleSize: 28 },
  button: { h: 56, nextW: 150, skipW: 220 },
  /** Highlight ring around the target (logical px, pulse period in ms). */
  highlight: { grow: 6, width: 6, color: 0xffd84a, pulseMs: 900 },
  /** Variants with no anchor sit here (bottom centre of the play area). */
  floatingBox: { x: 640, bottom: 880 },
  doneText: 'Tutorial complete. Good luck, Commander!',
  doneMs: 2600,
  stepLabel: (n: number, total: number): string => `${n} / ${total}`,
  nextLabel: 'Next',
  skipLabel: 'Skip tutorial',
  /** Hand-made copies of the HUD panel geometry (hud/Hud.ts); the first screenshot checks them. */
  hud: {
    panelX: 1280,
    pad: 12,
    innerW: 296,
    midY: 108,
    midBottom: 762,
    cardW: 93,
    cardH: 180,
    cardGap: 8,
    heroRowH: 96,
    startY: 772,
    startH: 72,
    /** Selected-tower panel: targeting button y, upgrade cards top (with targeting). */
    targetY: 290,
    targetH: 48,
    upgradeTop: 346,
    upgradeBottom: 708,
  },
} as const;

/** The one version string (package.json), shown in the Menu and Credits. */
export const GAME_VERSION = `v${pkgVersion}`;

export const CREDITS = {
  title: 'CREDITS',
  game: 'Breachline',
  madeWith: 'Made with Claude',
  tech: ['Phaser', 'Vite', 'TypeScript'],
  generated: 'Original art, sound and music generated for this project',
  thanks: 'Thanks for playing!',
  replayLabel: 'Replay tutorial',
  replayDone: 'The tutorial will show in your next Easy Dustfall game.',
} as const;

/** Credits body text (title, "Made with Claude", tech list, generated-content note, version). */
export function creditsLines(): string[] {
  return [
    CREDITS.game,
    CREDITS.madeWith,
    '',
    `Built with ${CREDITS.tech.join(', ')}`,
    CREDITS.generated,
    '',
    CREDITS.thanks,
    GAME_VERSION,
  ];
}
