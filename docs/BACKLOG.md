# Backlog

What the 1.4.1 code review (2026-12-22, Opus 5.6) found and did not fix, plus the older open items
that are still true. Sorted by how much a player would notice. Size: S = under an hour,
M = a few hours, L = a day or more.

## 1. Gameplay (needs Colin's yes, because it changes how the game plays)

| # | Item | Size |
|---|---|---|
| 1 | **Late game is too easy.** Toughen rounds after about 50 and more steeply past 100. Leave the economy alone. Freeplay HP growth today is a straight line (`rules.freeplay.hpScalePerRound`), while income and T5s compound. | M |
| 2 | **Hard is easy on several maps.** The default generalist bot wins Hard at 100% lives on 5 maps. The levers are the hero (Rook) and the research presets, not tower numbers. | M |
| 3 | **Orbit Nine Hard is the opposite.** With no hero or research it dies at rounds 42-46 since the exit gates blocked some build spots. | M |
| 4 | **Support towers can't earn XP from helping.** Radar has no XP gates because it never pops anything, and a Gravity Well built only on path B earns nothing before T4. Add assist XP. | M |
| 5 | **A tier 0 Radar has no aura.** It only starts buffing with its first upgrades. Give it a small one, or say so on its card. | S |
| 6 | **Substitute mechanics.** Missile Napalm has no real burning ground, Cryo Mines are not real mines, and the Turret Pod and Bounty Beacon Support Drops use stand-in effects. Each needs a new sim primitive. | L |

## 2. Bugs and robustness

| # | Item | Size |
|---|---|---|
| 7 | **Two open tabs overwrite each other's progress** (the last write wins). Lock the profile with the Web Locks API, or warn in the second tab. | M |
| 8 | **Slow devices play in slow motion.** The stepper is fed Phaser's smoothed frame time, so the catch-up limit (`maxStepsPerSpeed`) rarely applies. Decide whether to feed it real time. | S + testing |
| 9 | **Resuming in the middle of a boss round has no boss music.** `attachSimAudio` only learns about bosses from spawn events. Seed it from the world's live units. | S |
| 10 | **The save warning overpromises.** It says the game keeps trying, but a failed save is only retried at the next save, on entering the menu, or when the tab comes back. Add a timer or change the text. | S |
| 11 | **Music keeps playing on desktop when the tab is hidden**, although the game pauses. | S |
| 12 | **The Challenges button briefly says "(locked)"** while the profile loads. | S |
| 13 | **Fractional HP multipliers jump.** `unitHpMul` 1.15 turns every 1 HP unit into 2 HP, so a Challenge can't be tuned gently. | M |

## 3. Look and feel

| # | Item | Size |
|---|---|---|
| 14 | Mender and Hybrid pop frames still show the old shapes. | S |
| 15 | Every button should have the press spring; only the match-end panel uses it. | S |
| 16 | Upgrade cards: clearer wording for stat changes. | S |
| 17 | Rail Sniper's barrel reads slightly short. Tidewater Docks may be too busy. | S |
| 18 | Beam towers can't thicken their side beams separately, and Cryo can't stack two muzzle effects. | M |
| 19 | The buff stats' tap zone overlaps the badge row a little on phones. | S |

## 4. Speed and devices

| # | Item | Size |
|---|---|---|
| 20 | **No numbers from a real phone yet.** Measure iPhone 13 on Auto and iPhone 18 Pro on High (steps at the end of `docs/perf/p7-7b.md`). | S, needs the phone |
| 21 | WebP map backgrounds would cut about 1.1 MB from the download. | S |
| 22 | Firefox CI runs without real WebGL. Set `webgl.force-enabled`. | S |
| 23 | The balance runner should flag any run that hits the 2,500 live-unit cap. | S |

## 5. Code health

| # | Item | Size |
|---|---|---|
| 24 | `world.ts` (4,400 lines) and `Hud.ts` (2,500) are too big to change safely. Split commands, queries and the damage pipeline out of the world, and one file per panel out of the HUD. No behaviour change; the golden test guards it. | L |
| 25 | Test hooks (`__breachlineTest`, `__breachlineBuffHud`) ship in the public build. Harmless in a single-player game. Keep them behind a flag if scores ever go online. | S |
| 26 | About 800 unit and tower colours are exempt from the palette test, so it guards little. | M |
| 27 | **Map art can download twice** if you leave Map Select before it lands, and Continue on the menu waits for its map. Track downloads game-wide, then prefetch the saved match's map on the menu. |  M |
| 28 | `drawDailyCard` (src/game/scenes/DailyCard.ts) is not used anywhere. Use it or delete it. | S |
| 29 | About 100 old git worktrees can be removed from the build machine. | S |

## Checked in this review and found fine

- The sim: no `Math.random`, dates, Phaser or DOM; snapshot and restore; hot paths don't allocate.
- Six matches in a row on Low and on High: no growth in textures, listeners or memory.
- Save import and export, migrations, and corrupt-save handling.
- `npm audit`: no known vulnerabilities in what ships.
