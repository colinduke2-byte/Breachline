# Audio

Code lives in `src/audio/`; tests in `tests/audio/`.

- `sfxr.ts`: pure synth, `renderSfx(params) -> Float32Array` at 44.1 kHz, deterministic (seeded noise).
- `presets.ts`: named presets (`PRESETS`), throttle groups and throttle numbers.
- `throttle.ts`: pure throttle and rotation logic.
- `AudioManager.ts`: Web Audio (unlock, bake, gain buses, limiter, `play`, music stub).
- `events.ts`: `attachSimAudio(world.events, audio)` maps sim events to presets.

## Add or tweak a preset
1. Add the name to `PRESET_NAMES` and an entry in `PRESETS` (use `sfx({...})`; unspecified fields use `DEFAULT_PARAMS`).
2. Fields: `wave` (square/saw/sine/triangle/noise), `baseFreq` Hz, `slide` octaves/sec, `attack/sustain/decay` seconds (total must stay under 2 s), `punch`, `arpTime`+`arpMul` (pitch jump), `vibratoRate/Depth`, `lowpass` Hz, `volume`, `seed` (noise).
3. To throttle it with others, add it to `THROTTLE_GROUPS`; tune `THROTTLE_MAX` (plays per `THROTTLE_WINDOW_MS`). Ungrouped presets are their own group and use `THROTTLE_DEFAULT_MAX`.
4. Map it to a sim event in `events.ts` if needed. `npm run test -- tests/audio` checks length, range and determinism.

Pops: `play('pop1')` rotates through pop1..pop4 so repeated pops vary. Music: `playMusic(track|null, fade)` is a stub (no tracks yet). Audio unlocks on the first pointerdown/keydown/touchend via `attachUnlock()`.
