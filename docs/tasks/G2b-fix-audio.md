# G2b-fix-audio: F2 (Phase 2 audio)
- **Tier:** sonnet-builder · **Owns:** src/audio/**, tests/audio/**, docs/audio.md, plus a minimal hook in src/game/scenes/Game.ts or the menu scenes for music only
- Per-tower shot sounds (Scatter shard burst, Sniper crack, Missile launch + explosion, Cryo pulse, Arc zap, Drone dart, Laser hum loop that pitches up with ramp, Ore collect chime), an ability sound for each ability id, boss sounds (boss spawn horn, boss hit thud, boss death big boom), freeze/burn/stun application blips, and a round-win jingle.
- Map these from events: `projectileFired` (by tower def / visual key), `towerFx` (chain/beam/burst/ramp), `abilityUsed`, `bossDamaged`, `unitSpawned` for bosses, `towerCash` / collect. Read the payloads in src/sim/events.ts. Keep the throttling; hard-throttle the laser loop.
- **Music:** 2–3 original procedural loops (menu, in-game, boss), generated in code (simple chiptune sequencer using the existing synth or the Web Audio oscillators). Crossfade between them, and switch to the boss track while a boss is alive. Respect the settings' music volume.
- Tests: every new preset renders; the event→sound mapping table; the music sequencer is deterministic.

`npm run check` green. Changelog. Commit on `g2b/audio`.
