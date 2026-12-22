# FX spec: how a tower's attack looks, per tier (P7-50)

The FX spec is the contract for the Wave 7B per-tower FX cards (P7-6x, Sonnet). Every upgrade should change how the attack looks: the muzzle flash, the projectile and its trail, the impact and the beam. Each tower describes that look as **data** in one table, and shared renderers draw it. You never write renderer code to change a tower's look.

| File | What it holds | Who edits it |
|---|---|---|
| `src/game/render/fx/towerFx.ts` | `TOWER_FX`: one row per tower (`base` plus `tiers` patches) | Each P7-6x card edits **only its own tower's row** |
| `src/game/render/fx/fxSpec.ts` | The types, the zod schema, `FX_FRAMES` and `IMPACT_KINDS` | Opus only (frozen contract) |
| `src/game/render/fx/fxTuning.ts` | How each impact kind is drawn (particle recipes), caps and budgets, purchase juice | Opus (or a card that asks for it) |
| `src/game/render/fx/resolveFx.ts` | Tower type + tiers → resolved entry, and the per-world cache | Opus only |

Everything here is presentation only. The sim never reads it, and changing it changes no balance.

## A row

```ts
'pulse-turret': {
  base: {
    muzzle:     { sprite: 'fx:flash', scale: 0.9, color: 0x9ff0ff, ms: 70 },
    projectile: { scale: 1, spin: 0, trail: { kind: 'ribbon', color: 0x4fd8ff, length: 30, width: 5 } },
    impact:     { kind: 'spark', color: 0x9ff0ff, size: 0.9 },
    beam:       { core: 0xe8fbff, edge: 0x4fd8ff, width: 1, jitter: 6 },
    lights:     { intensity: 1 },
  },
  tiers: {
    a3: { muzzle: { sprite: 'fx:burst', scale: 1.15 } },
    a5: {
      muzzle: { sprite: 'fx:burst', scale: 1.5, color: 0xffd54a },
      projectile: { scale: 1.3, trail: { kind: 'ribbon', color: 0xffd54a, length: 44, width: 8 } },
      impact: { kind: 'splash', color: 0xffd54a, size: 1.1 },
      lights: { intensity: 1.5 },
    },
  },
},
```

- **`base`** is complete: all five blocks, all required fields.
- **`tiers`** is optional. Its keys are `<path letter><tier>`: `a3`, `b5`, `c4` and so on (`a1`–`c5` are accepted, but T3–T5 are the ones that matter). A patch lists only the blocks and fields that change. Every other field comes from `base`.

## How the look is resolved

`resolveTowerFx(type, tiers)` in `resolveFx.ts` works like this:

1. **Pick the head path.** It is the path with the highest tier. The upgrade rule allows only one path above T2, so from T3 on this is that path. On a tie, the earlier path wins. A tower at 0-0-0 uses `base`.
2. **Walk down that path.** Start at the current tier and step down toward 1. The first patch found wins: a tower at `a5` with no `a5` patch uses `a4`, then `a3`, and so on.
3. **Merge.** The patch is merged over `base` one block at a time, and inside each block one field at a time. A patch of `trail: null` removes the trail.

Each result is memoised. In game, `fxForWorld(world).forTower(id)` caches the result per tower and refreshes it on `towerUpgraded`.

## Blocks and fields

**Colours** are `0xRRGGBB` numbers. Use the tower's STYLE-v2 accent (render/accents.ts) for the identity colour and gold `0xffd54a` for T5 trim.

**Sprite keys** take one of two forms:

- `fx:<frame>`: a frame of the runtime FX sheet (fxSheet.ts). No SVG and no manifest entry is needed.
- Any loaded texture key, for example `proj-scatter-nova`. Real SVG art needs an entry in the asset manifest, which is not yours to edit, so ask in `docs/requests.md`.

| Frame | Look | Kind | Typical use |
|---|---|---|---|
| `glow` | Soft round light | Soft | Energy muzzles, glow cores |
| `flash` | 4-point star | Solid | Gun muzzles, hit stars |
| `burst` | 8-point star | Solid | Big muzzles, explosions |
| `fan` | Forward wedge (points +x) | Soft | Shotgun and flame muzzles |
| `ring` | Crisp ring | Soft | Pulses, shockwaves |
| `spark` | Thin streak (+x) | Solid | Sparks, debris |
| `shard` | Kite shard | Solid | Shatter, chips |
| `crystal` | 6-point ice crystal | Solid | Frost |
| `flame` | Flame lick (points up) | Solid | Burn, embers |
| `bolt` | Jagged bolt (+x) | Solid | Shock |
| `droplet` | Round drop | Solid | Splash, liquids |
| `smoke` | Very soft puff | Soft | Smoke trails, dust |
| `coin` | Gold coin | Solid | Cash |
| `ribbon` | Soft bar | Soft | Ribbon trails |

The two kinds of frame draw differently:

- **Soft** frames are pure light. They draw additive and bloom on Graphics High.
- **Solid** frames carry the STYLE-v2 ink outline (`#141a2b`) and draw with normal blending, so they read on bright maps such as Rimeholm's snow. A solid muzzle also gets a soft glow under it.

### `muzzle`: one flash per shot, at the barrel, pointing along the shot

| Field | Meaning |
|---|---|
| `sprite` | `fx:<frame>` or a texture key |
| `scale` | × 30 px. Use 0 for no muzzle flash |
| `color` | Tint |
| `ms` | Life in ms (16–600) |

When the muzzle plays depends on the attack:

- **Projectile towers:** on every `projectileFired`.
- **Chains:** on the first jump. **Beams:** on each beam.
- **Burst and pull towers:** at the tower, at about 2.2× size, on every pulse.
- **Cone towers:** at the apex, at 1.3× size, pointing along the flame.

### `projectile`: how the shot is drawn

| Field | Meaning |
|---|---|
| `scale` | × the base projectile size |
| `spin` | rad/s; 0 = points along its flight |
| `sprites` | Optional swaps, from the sim's projectile `visualKey` to a sprite key: `{ 'proj-pulse': 'fx:glow' }` |
| `tint` | Optional; `0xffffff` = none |
| `trail` | A trail object (see below), or `null` for none |

The trail object has these fields:

| Field | Ribbon trail | Particle trail |
|---|---|---|
| `kind` | `'ribbon'`: a tapering glow strip behind the shot | `'particle'`: puffs left behind |
| `color` | Tint | Tint |
| `length` | Strip length in px | px between two puffs (smaller = denser) |
| `width` | Strip width in px at the head | Puff size in px |
| `frame` | Not used | The puff's frame. The default is `smoke`; `flame`, `crystal` and `glow` also work well |

Trails are pooled (64 ribbons). When the pool is full, new shots simply have no ribbon. Keep ribbons for towers whose shots are big or slow. A fast spray tower that shoots dozens of pellets per second should use no trail, or a sparse particle trail.

### Photosensitivity (applies to every effect)

- An effect that flashes the whole play area must ask `screenFlashGate.request(now)`
  (`src/game/render/fx/screenFlash.ts`) and skip its flash when refused. All sources share one gap
  of at least a second.
- Hit flashes stay under 3 per second per unit. Bosses get a rim, never a full silhouette
  (`PHOTO_SAFETY` in fxTuning.ts).

### `impact`: where a shot lands

Impacts play at:

- every pop credited to the tower (budgeted per frame),
- every splash or on-impact detonation (its own per-frame budget, `FX_TUNING.forcedImpactBudget`),
- the far end of each chain jump or beam, and on ramp beams about every 110 ms.

| Field | Meaning |
|---|---|
| `kind` | `spark`, `ring`, `splash`, `shatter`, `frost`, `burn` or `shock` (see `IMPACT_RECIPES` in fxTuning.ts) |
| `color` | Starting colour for the recipe. Solid pieces use it as is; cores and highlights use it lightened |
| `size` | × the kind's base size. 1 = a normal hit, 2 = a big explosion |

| Kind | Looks like |
|---|---|
| `spark` | Hit star plus 5 sparks (kinetic) |
| `ring` | Expanding ring plus star (tech, pulses) |
| `splash` | Burst, shockwave ring, debris and smoke (blast) |
| `shatter` | Spinning shards (rails, ice lances) |
| `frost` | Ice crystals plus mist (cryo) |
| `burn` | Rising flames plus embers (fire) |
| `shock` | Bolts plus ring (energy) |

### `beam`: chain lightning, hitscan tracers, instant beams, ramp beams

| Field | Meaning |
|---|---|
| `core` | The bright centre line |
| `edge` | The glow around it (High only). Burst rings use a light version of `edge` |
| `width` | × the base thickness of that beam kind |
| `jitter` | Lightning zig-zag in px (chains only) |

### `lights`: combat light flashes (High only)

| Field | Meaning |
|---|---|
| `intensity` | × the light radius for this tower's muzzle, impact and beam lights. 0 = none |

## Rules for fill-in cards

1. **Edit only your tower's row in `towerFx.ts`.** Do not change the shape: zod validates the table when the module loads, and `tests/ui/p7-50-fx-spec.test.ts` checks it in the unit tests.
2. **Every T3, T4 and T5 should look different.** Follow the STYLE-v2 path motifs:
   - Path A (power) gets bigger muzzles, impacts and lights.
   - Path B (speed/multiples) gets longer, thinner trails and sharper impacts.
   - Path C (utility/tech) gets rings, shocks and the accent shifted toward mint or violet.
   - T5 gets gold `0xffd54a` trim and `lights.intensity` of 1.4 or more.
3. **Keep it readable.** Impacts at size ≤ 1.3 for fast towers; reserve ≥ 1.6 for slow, heavy hits. A tower firing 10+ times a second should keep `muzzle.scale` ≤ 1 and ribbon `length` ≤ 40.
4. **Check it in game.** Run `npm run build`, then use the sandbox to place your tower, upgrade each path to T5 and look. `tools/shots-p7.mjs` can screenshot a fight. Software GL renders about 1 frame/s, so short FX may not reach a screenshot; `--exposure` stretches the lights.
5. **Graphics Low and Reduce motion are automatic.** You never handle them in a row:
   - Low: no trails; impacts draw their core flash only; no screen flash.
   - Reduce motion: no screen or art flashes, no drop bounce; the T5 banner fades instead of stamping.

## Purchase juice and hit feedback (fixed, not per tower)

These are drawn by `PurchaseJuice.ts` and `UnitHitFlash.ts`, and tuned in `JUICE7` in `fxTuning.ts`:

- **Place:** the tower drops in (1.25 → 1 with a settle bounce), with a dust ring and puffs in the map's ground colour (`MAP_DUST`), sparks and a light thump.
- **Upgrade:** accent sparks and motes rise from the base, and the tower art flashes white. The ring and tier pips are in `views/Effects`.
- **T5:** once per tower:
  - a full-screen accent flash (High only),
  - a gold shockwave and an accent ring,
  - the aura ignites in gold flames and embers,
  - the art flashes gold,
  - an `UPGRADE NAME` / `Tower · TIER 5` banner on the HUD layer.
- **Sell:** the art shrinks and spins away while coins pop out.
- **Hit flash:** a unit blinks white for about 2 frames when it takes a hit (HP or layer changed), throttled to once per 90 ms per unit. Camo units flash faintly; phased units do not flash.
