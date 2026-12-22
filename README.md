# Breachline

A sci-fi tower defense game for the browser, on PC and phone. Place towers beside the path, upgrade them, and pop the swarm before it reaches your Core. Three maps, nine towers, heroes, Support Drops, challenges and a meta-progression of Shards, Research and tower XP.

## Play

- **Quick play (Claude artifact):** https://claude.ai/artifact/9a65xgVzVHJDyLcoBED8CA. Plays in the browser, nothing to install. It runs inside the viewer's sandboxed frame, so it can't be installed or work offline, and saves only last if that frame allows storage: if it doesn't, the menu says "Progress can't be saved in this browser mode" (use Settings -> Copy Save Code to keep progress). Built with `npm run build:artifact`.
- **Install and offline (GitHub Pages):** https://colinduke2-byte.github.io/Breachline/. Not live until GitHub Pages is enabled for the repo (Settings -> Pages -> Source: GitHub Actions; see `docs/PLAYTEST.md`). This is the only link that can be added to the Home Screen, works offline after the first load, and keeps saves reliably.

The first Easy Dustfall game has a short skippable tutorial. You can replay it from Menu -> Settings -> Replay tutorial (also in Credits).

## Controls

| | PC | Phone (landscape) |
|---|---|---|
| Pick a tower | Click a shop card or press its number | Tap a shop card |
| Place it | Click a spot beside the path | Drag on the map, then tap the green check |
| Select a tower | Click it | Tap it |
| Upgrade | Click the cost button (or `,` `.` `/` for the three paths) | Tap the cost button |
| Targeting | Click Target or press `Tab` | Tap Target |
| Start round / fast-forward | Click START or press `Space` | Tap START |
| Cancel / deselect | `Esc` or right click | Tap the X |
| Pause and settings | `P` or the pause button | The pause button |

## Add to Home Screen (iPhone)

Only from the GitHub Pages link (the artifact link can't be installed):

1. Open the Pages link in Safari.
2. Tap Share, then Add to Home Screen.
3. Launch from the new icon: it runs fullscreen and works offline after the first load.

More detail (updates, LAN testing, measuring frame time on the iPhone): `docs/PLAYTEST.md`.

## Moving your save between devices

Progress is stored in the browser, per device. To move it: Menu -> Settings -> Copy Save Code on the old device, then Menu -> Settings -> Import Save Code on the new one. Import offers Merge (keeps the best of both) or Replace. Details in `docs/PLAYTEST.md`.

## Development

```
npm install
npm run dev            # dev server (add -- --host to test on a phone over Wi-Fi)
npm run check          # typecheck + lint + unit tests (must pass)
npm run build          # production build
npm run test:e2e       # Playwright smoke tests (PW_CHANNEL=chrome uses installed Chrome)
```

- `src/sim/` is pure deterministic TypeScript (no Phaser, no DOM). `src/game/` is rendering and input. `src/data/` holds every balance number.
- Read `CLAUDE.md` for the rules and `PLAN.md` for the design.
