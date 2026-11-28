/**
 * Static help text (P4-25). Words only: every number or list that tuning can change is derived
 * from the data in `threatGuide.ts` / `helpPages.ts`.
 */
export const HELP_TEXT = {
  title: 'HOW TO PLAY',
  intro:
    'Towers pop the swarm for cash. Spend it on more towers and upgrades. Do not let units reach the core.',
  controls: {
    pc: [
      'Click a shop card, or press its number key, then click beside the path to build.',
      'Click a tower to upgrade it. Press , and . to buy the first or second upgrade.',
      'Tab or the targeting button cycles First / Last / Strong / Close.',
      'Space starts the round, then speeds it up.',
      'P pauses. Esc cancels placement or closes a panel.',
    ],
    phone: [
      'Tap a shop card, drag on the map to aim, then tap the green check to build.',
      'Tap a tower to open its upgrades. Tap an upgrade card to buy it.',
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
  modes: {
    intro: 'Pick a mode on the map screen.',
    standard: 'Standard: Easy, Medium or Hard. Survive every round to win.',
    freeplay: 'Freeplay: unlocked after a win. Keep going past the last round as units grow stronger.',
    sandbox: 'Sandbox: infinite cash and lives, spawn any unit, skip to any round. Great for testing.',
    challenges: 'Challenges: special rules on a map you have beaten on Medium:',
  },
} as const;
