/**
 * REFERENCE EXAMPLE: `burst` + the status engine (Cryo Emitter shape). Copy it for any tower that
 * pulses an area around itself. Numbers are placeholders; real tuning goes in src/data/towers/.
 * Runtime: src/sim/behaviors/burst.ts; statuses: src/sim/status.ts (header = the rules).
 *
 * Patterns shown:
 * - A tower that doesn't aim: `targetingModes: []` (no targeting button; the pulse hits
 *   everything in range) and `targets: 'ground'` (flying units are never frozen).
 * - `burst` with `damage` (pops 1 layer per pulse; Deep Freeze `set`s amount 2 = 2 layers, since
 *   overkill carries into the children) and a MAIN `status` (freeze). The main status is its own
 *   field so upgrades can address it: `behaviors.main.status.duration` (mul),
 *   `behaviors.main.status.bypassImmunity` (set). Array elements are NOT addressable, so extra
 *   statuses are added with `append` on `behaviors.main.statuses`.
 * - freeze rules: cryo-immune units aren't frozen unless `bypassImmunity` (B4); bosses ignore a
 *   freeze unless it has `bossSlowFactor` (then they are slowed to that factor).
 * - G2a F2: the field freezes WHOLE splits. Children a pulse pops off get the pulse's statuses,
 *   and a frozen unit popped by any other tower splits into frozen children (time left). So
 *   tune Deep Freeze against "the field holds every layer of a split", not one child of it.
 *   Keep the freeze `duration` below `interval` at every tier combination (re-application
 *   refreshes, so longer = a permanent freeze).
 * - A3 Permafrost: `append` a slow that outlasts the freeze (frozen = speed 0 anyway; the slow
 *   shows after the thaw). Different status kinds coexist.
 * - B2 Shatter: `append` a `vulnerable` status: +1 damage from every source and the kinetic
 *   immunity removed (kinetic towers can now pop frozen Plated; targeting honours it too).
 * - B3 `addBehavior` of a second attack (`projectile` with an `onHit` slow) next to the field.
 * - A4 ability `applyStatus` on `area: 'screen'` (every ground unit; bosses slowed via
 *   `bossSlowFactor`). Note `appliesTo` on statuses: 'all' | 'boss' | 'nonBoss'.
 * Stacking: same status + same stackKey → strictly stronger replaces, else the duration is
 * refreshed to the longer one. Give a status a `stackKey` only to let two sources stack.
 */
import { defineTower } from '../schemas';

export const exampleCryoEmitter = defineTower({
  id: 'cryo-example',
  name: 'Cryo Example',
  flavor: 'Shows the freeze field and every status.',
  category: 'attack',
  cost: 400,
  footprint: 24,
  visualKey: 'tower-cryo-example',
  targetingModes: [],
  base: {
    range: 110,
    targets: 'ground',
    behaviors: [
      {
        kind: 'burst',
        id: 'main',
        interval: 2,
        damage: { amount: 1, type: 'cryo' },
        status: { status: 'freeze', duration: 1 },
        visualKey: 'fx-cryo-pulse',
      },
    ],
  },
  paths: [
    {
      name: 'Deep Cold',
      tiers: [
        {
          name: 'Longer Freeze',
          description: 'Frozen units stay frozen longer.',
          cost: 200,
          patch: { mul: { 'behaviors.main.status.duration': 1.5 } },
        },
        {
          name: 'Deep Freeze',
          description: 'Each pulse pops two layers.',
          cost: 350,
          patch: { set: { 'behaviors.main.damage.amount': 2 } },
        },
        {
          name: 'Permafrost',
          description: 'Units stay slowed after they thaw.',
          cost: 900,
          patch: {
            append: {
              'behaviors.main.statuses': [{ status: 'slow', factor: 0.5, duration: 3 }],
            },
          },
        },
        {
          name: 'Absolute Zero',
          description: 'Gains an ability that freezes every unit on screen.',
          cost: 3000,
          patch: {
            addAbility: [
              {
                id: 'absolute-zero',
                name: 'Absolute Zero',
                description: 'Freezes every ground unit on screen; bosses are slowed.',
                cooldown: 60,
                iconKey: 'ability-absolute-zero',
                effects: [
                  {
                    effect: 'applyStatus',
                    area: { area: 'screen' },
                    status: {
                      status: 'freeze',
                      duration: 4,
                      bossSlowFactor: 0.5,
                      stackKey: 'absolute-zero',
                    },
                  },
                ],
              },
            ],
          },
        },
      ],
    },
    {
      name: 'Wide Field',
      tiers: [
        {
          name: 'Wide Field',
          description: 'Increases range.',
          cost: 150,
          patch: { add: { range: 30 } },
        },
        {
          name: 'Shatter',
          description: 'Frozen units take extra damage from everything and lose their armor.',
          cost: 400,
          patch: {
            append: {
              'behaviors.main.statuses': [
                {
                  status: 'vulnerable',
                  duration: 1,
                  bonusDamage: 1,
                  removeImmunity: ['kinetic'],
                },
              ],
            },
          },
        },
        {
          name: 'Cryo Lance',
          description: 'Also fires slowing bolts at single targets.',
          cost: 1000,
          patch: {
            addBehavior: [
              {
                kind: 'projectile',
                id: 'lance',
                interval: 1,
                range: 160,
                projectile: {
                  speed: 600,
                  damage: { amount: 2, type: 'cryo' },
                  pierce: 1,
                  lifetime: 0.5,
                  onHit: [{ status: 'slow', factor: 0.6, duration: 1.5 }],
                  visualKey: 'proj-cryo-lance',
                },
              },
            ],
          },
        },
        {
          name: 'Glacier Core',
          description: 'The field freezes cryo-immune units too.',
          cost: 2800,
          patch: { set: { 'behaviors.main.status.bypassImmunity': true } },
        },
      ],
    },
  ],
});
