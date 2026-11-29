# Audio

Code lives in `src/audio/`; tests in `tests/audio/`.

- `sfxr.ts`: pure synth, `renderSfx(params) -> Float32Array` at 44.1 kHz, deterministic (seeded noise).
- `presets.ts`: named presets (`PRESETS`), throttle groups and throttle numbers.
- `throttle.ts`: pure throttle and rotation logic.
- `AudioManager.ts`: Web Audio (unlock, bake, gain buses, limiter, `play`, `setMusicMode` crossfade).
- `shared.ts`: `sharedAudio()`, one manager for all scenes so music carries from menu into a match.
- `soundMap.ts`: data tables event → preset (`VISUAL_KEY_SOUNDS`, `TOWER_FX_SOUNDS`, `ABILITY_SOUNDS`, `EXPLOSIVE_TOWERS`, `STATUS_SOUNDS`).
- `musicTracks.ts` / `music.ts`: original procedural chiptune loops (menu, game, boss) as data plus a pure deterministic renderer.
- `events.ts`: `attachSimAudio(world.events, audio)` maps sim events to presets.

## Add or tweak a preset
1. Add the name to `PRESET_NAMES` and an entry in `PRESETS` (use `sfx({...})`; unspecified fields use `DEFAULT_PARAMS`).
2. Fields: `wave` (square/saw/sine/triangle/noise), `baseFreq` Hz, `slide` octaves/sec, `attack/sustain/decay` seconds (total must stay under 2 s), `punch`, `arpTime`+`arpMul` (pitch jump), `vibratoRate/Depth`, `lowpass` Hz, `volume`, `seed` (noise).
3. To throttle it with others, add it to `THROTTLE_GROUPS`; tune `THROTTLE_MAX` (plays per `THROTTLE_WINDOW_MS`). Ungrouped presets are their own group and use `THROTTLE_DEFAULT_MAX`.
4. Map it to a sim event in `events.ts` if needed. `npm run test -- tests/audio` checks length, range and determinism.

Pops: `play('pop1')` rotates through pop1..pop4 so repeated pops vary. Audio unlocks on the first pointerdown/keydown/touchend via `attachUnlock()`.

## Event mapping
`attachSimAudio(events, audio, { isBossType, onBossChange, towerTypeOf })`:
- `projectileFired` by `visualKey` (pulse, scatter, missile, cryo, drone dart, sniper); `towerFx` by `towerType:fx` (tower type from `towerPlaced`, or the `towerTypeOf` resolver): sniper crack, arc zap, cryo pulse, laser hum (detune rises with `value` = ramp 0..1).
- `abilityUsed` by ability id; `towerCash` is the ore chime; `roundEnded`/`gameWon` the win jingle.
- Bosses (needs `isBossType`): `unitSpawned` horn, `bossDamaged` thud, boss `layerPopped` big pop or death boom. `onBossChange(alive)` flips while any boss unit lives.
- Throttle: `THROTTLE_MAX` per `THROTTLE_WINDOW_MS`, with `THROTTLE_WINDOW_OVERRIDE_MS` per group. The laser hum is one play per 110 ms however many beams fire per tick.

## Music
`MUSIC_TRACKS` (menu, game, boss): a chord per bar plus 16-step patterns relative to the chord, so every note is consonant. `renderTrack(mode)` renders one seamless mono loop at 22.05 kHz (seeded noise drums); the manager bakes each lazily on first use and loops it. `setMusicMode(mode|null, fade)` crossfades, defers until unlock, and rides the music bus (settings slider). Menu scenes request `menu`; Game requests `game` and `boss` while a boss lives. No audio files ship.

## Open
No `statusApplied` or projectile impact events exist; see docs/requests.md. Freeze/burn/stun blips and a true missile detonation are TODO.

## Wave 5 (P5-52)
- `presetsP5.ts`: Gravity hum/pull, Radar ping, Inferno loop, Aegis hit/break, Phantom blink, Mender chime, Burrower dig, Hive Queen screech, UI click set, boss warning.
- `tuning.ts` (data): per-category limiters (`CATEGORY_MAX` per `CATEGORY_WINDOW_MS`, on top of the per-preset throttle), seeded pitch/volume `JITTER` per category (own RNG, never the sim's; `noJitter` opts out), `DUCK` and `DUCKING_PRESETS` (music bus dips under boss cues), `UI_CLICK_ROTATION` (`uiTap` rotates through three clicks).
- Music: `cinder` (driving, molten) and `orbit` (eerie, sparse) mapped by `MAP_MUSIC` / `musicModeForMap(mapId, bossAlive)`; `bossLayer` is a low pulse loop started with `setBossLayer(true)`.
- P5-00 unit events are subscribed by name in `events.ts` and are no-ops until emitted.
