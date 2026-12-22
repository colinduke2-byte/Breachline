/**
 * Static help text (P4-25). Words only: every number or list that tuning can change is derived
 * from the data in `threatGuide.ts` / `helpPages.ts`.
 */
import { SELL_CONFIRM } from '../hud/qolConfig';

export const HELP_TEXT = {
  title: 'HOW TO PLAY',
  intro:
    'Towers pop the swarm for cash. Spend it on more towers and upgrades. Do not let units reach the core.',
  controls: {
    pc: [
      'Click a shop card, or press its number key, then click beside the path to build.',
      'Click a tower to upgrade it. Press , . or / to buy from the first, second or third path. Hold the button to keep buying.',
      'With more than nine towers the shop has pages: use the arrows. Keys 1-9, 0, - and = pick towers 1-12.',
      `Selling a tower worth over $${SELL_CONFIRM.aboveCash} asks you to tap Sell twice.`,
      'Tab or the targeting button cycles First / Last / Strong / Close.',
      'Space starts the round, then speeds it up. New rounds keep your last speed.',
      'P pauses. Esc cancels placement or closes a panel.',
    ],
    phone: [
      'Tap a shop card, drag on the map to aim, then tap the green check to build.',
      'Tap a tower to open its upgrades. Tap an upgrade card to buy it, or hold it to keep buying.',
      'The shop pages with the arrows below the cards when there are many towers.',
      'Tap the targeting button to cycle First / Last / Strong / Close.',
      'Tap Start to begin the round, tap again to speed it up.',
      'The pause button (top right) opens Settings.',
    ],
  },
  damage: {
    intro: 'Every shot has a damage type. Some units shrug off one type completely.',
    immune: 'Immune',
    hits: 'Hits',
    note: 'A shot that cannot hurt a unit passes through it. Mix tower types.',
  },
  camo: {
    intro: 'Camo units (dashed outline, faded) can only be targeted by towers that detect camo.',
    selfTitle: 'Detect camo themselves',
    auraTitle: 'Give nearby towers camo detection',
  },
  flying: {
    intro: 'Flying units follow the air lane. Ground-only towers cannot target them.',
    airTitle: 'Can hit flying units',
    groundTitle: 'Ground only',
  },
  regen: {
    title: 'Regen',
    text: 'Regen units (pulsing green heart) grow back one layer at a time. A unit that splits does not grow back together. Pop them fast or finish them off.',
  },
  bosses: {
    title: 'Bosses',
    text: 'Bosses are slow and tough, and split into smaller bosses and units when popped. Save your strongest upgrades.',
  },
  // P5-53: the Wave 5 mechanics. Unit and tower names are read from the content (helpPages.ts).
  // P5-61: texts re-checked against the data (ids, numbers stay out of the text) and the Hive Queen,
  // Radar Array and Inferno Projector entries added.
  mechanics: {
    intro: 'New threats arrive in later rounds. Each one asks for a different answer.',
    shields: {
      title: 'Shields',
      text: 'Shielded units wear an outer shield that soaks damage before any layer pops. It recharges if you leave it alone, so burst damage and steady fire strip it best; slow single shots barely scratch it.',
      unitId: 'aegis',
    },
    phasing: {
      title: 'Phasing',
      text: 'Phasing units flicker out of reach for a moment and cannot be targeted or hit until they solidify. Fast fire, area blasts and towers with a long reach catch them.',
      unitId: 'phantom',
    },
    healers: {
      title: 'Healers',
      text: 'Healers restore layers to damaged units around them, but never to bosses or themselves. Pop them first, or focus down the unit they are repairing.',
      unitId: 'mender',
    },
    burrowers: {
      title: 'Burrowers',
      text: 'Burrowers dive underground three times along their route and cannot be hit while below. Every tower gets a window when they surface, so keep your damage ready for it.',
      unitId: 'burrower',
    },
    hive: {
      title: 'Hive Queen',
      text: 'A slow boss that lays Swarmers behind her as she walks, and splits into Bulwarks and Swarmers when popped. Her brood pays no cash, so kill the Queen rather than the swarm.',
      unitId: 'hive-queen',
    },
    gravity: {
      title: 'Gravity pull',
      text: 'A gravity tower drags groups of units back along their path every few seconds, buying time for every other tower. A pulled unit cannot be pulled again right away, and bosses barely budge.',
      towerId: 'gravity-well',
    },
    radar: {
      title: 'Radar sweep',
      text: 'A radar tower does no damage. It strips camo from everything in its sweep for good, and its upgrades paint targets and speed up the towers near it.',
      towerId: 'radar',
    },
    inferno: {
      title: 'Burning',
      text: 'A flame tower sets whole groups alight at short range. Burn does the real damage, so it shreds swarms and thick armour but is weak against bosses.',
      towerId: 'inferno',
    },
  },
  modes: {
    intro: 'Pick a mode on the map screen.',
    standard: 'Standard: Easy, Medium or Hard. Survive every round to win.',
    freeplay:
      'Freeplay: unlocked after a win. Keep going past the last round as units grow stronger.',
    sandbox:
      'Sandbox: infinite cash and lives, spawn any unit, skip to any round. Great for testing.',
    challenges: 'Challenges: special rules on a map you have beaten on Medium:',
  },
} as const;
