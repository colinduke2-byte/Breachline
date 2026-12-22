# Playtesting Breachline

There are two ways to share the game. They are not equivalent:

| | Quick play: Claude artifact | Install and offline: GitHub Pages |
|---|---|---|
| Link | https://claude.ai/artifact/9a65xgVzVHJDyLcoBED8CA | https://colinduke2-byte.github.io/Breachline/ |
| Status | live | **not live until Pages is enabled** (below) |
| Add to Home Screen / offline | no (no service worker in a sandboxed frame) | yes |
| Saves | only if the viewer's frame allows storage (see "Saves in the artifact") | IndexedDB + localStorage, reliable |
| Updated by | `npm run build:artifact`, then upload `dist-artifact/` | every push to `main` / `wave/*` |

## One-time GitHub setting (enables the Pages link)
Repo **Settings -> Pages -> Build and deployment -> Source: GitHub Actions**.
Until this is set, the "Deploy playtest build" workflow skips its build and deploy jobs and
shows a notice ("Deploy skipped: GitHub Pages is not enabled") instead of failing. If the
`github-pages` environment restricts branches, allow `main` and `wave/**`.

Once enabled, every push to `main` or `wave/*` redeploys (latest push wins). Watch the "Deploy
playtest build" run under the Actions tab; it takes about a minute.

## Artifact build (quick-play link)
```
npm run build:artifact
```
Builds into `dist-artifact/` with relative URLs (`./`), so it works from whatever sub-path the
viewer uses, and without the service worker, its registration and the PWA manifest (nothing logs
an error about a missing `sw.js`). The atlas pages and the lazy Research / Profile chunks load by
relative URL. The script checks this and prints every file; upload the whole folder
(`index.html`, `assets/`, `icons/`). `node tools/artifact/serve.ts` serves it locally under
`/play/artifact/`, plus two sandboxed-iframe host pages (`/host-sandboxed.html`,
`/host-same-origin.html`). `tests/e2e/artifact-smoke.spec.ts` tests all three.

### Saves in the artifact
Whether progress persists depends on the sandbox flags of the viewer's frame (tested in
`tests/e2e/artifact-smoke.spec.ts`, Chrome):
- `sandbox="allow-scripts"` (no `allow-same-origin`): `localStorage` and `indexedDB` both throw
  `SecurityError`. The game still boots and plays, keeps progress in memory for the session, and
  the menu shows "Progress can't be saved in this browser mode." Closing the tab loses it.
- `sandbox="allow-scripts allow-same-origin"`: both work and saves persist (for that frame's
  origin), with no notice.
So the menu line is the test: if you don't see it in the artifact, saves are kept. If you do,
use Menu -> Settings -> Copy Save Code before closing, or play from the Pages link.

## First-run tutorial
The first Easy Dustfall game shows five guided tips (build, start, upgrade, targeting, fast-forward). Skip it any time; replay it from Menu -> Settings -> Replay tutorial (also in Menu -> Credits). The flag is stored in this browser only (localStorage `breachline.tutorial.v1`), so it is not part of save codes. `?tutorial=1` forces it for testing.

## Add to Home Screen (iPhone)
Pages link only (the artifact link can't be installed).
1. Open the Pages URL in **Safari**.
2. Tap Share, then **Add to Home Screen**, then Add.
3. Launch from the new icon: it runs fullscreen, landscape, and works offline after the first load.
4. After a new deploy, close and reopen the app once or twice; the service worker updates itself.

## Device check (iPhone)
The plan's performance bar is "round 80 under 16 ms per frame on an iPhone 13". The desktop
harness (`tests/perf`, CPU throttled 4x on software GL) can only estimate that; this is how to
measure it on the phone. Use the Pages link if it is live (the artifact link works too), and close
other apps first. Charge above 50 % or plug in: Low Power Mode and a worn battery throttle the CPU.

1. **Open with the overlay.** Add `?debug=1` to the URL, for example
   `https://colinduke2-byte.github.io/Breachline/?debug=1&difficulty=hard`. `debug=1` starts a
   match directly (Dustfall Mine; add `&map=rimeholm-colony` or `&map=verdant-hollow` for the
   others) with the green overlay at the top left. On a keyboard the backtick key toggles it.
2. **Get to a late Hard round at 3x.** Either play a real Hard game to round 60 or later, or,
   faster, open `?debug=1&difficulty=hard&mode=sandbox`, build about 25 towers of every type and
   upgrade them (one path to tier 4, the other to tier 2), then use the SANDBOX panel: Skip to
   round 70 -> Go to round 70, and Spawn extra units (plated, prism, bulwark) until the overlay
   shows a few hundred units. Press START twice more so the speed reads 3x.
3. **Read the overlay** for about 10 seconds while the swarm is on screen. Note down:
   - `frame` (ms) and `fps`: what you feel. 16.7 ms = 60 fps; 33 ms = 30 fps.
   - `cpu` (average and max): our JavaScript plus Phaser's render submission per frame. This is
     the number to compare with the desktop table in `docs/CHANGELOG-agents.md`.
   - `sim` and `update`: the simulation and the whole scene update inside `cpu`.
   - the unit and projectile counts on the last line.
4. **Try Graphics Low, then Auto.** The pause button (it opens Settings) -> Graphics: Low,
   resume, and read the overlay again at the same moment of the round. Since P5-30, Low draws
   every unit as one sprite (status and modifier tells become a tint: icy = frozen, yellow =
   stunned, orange = burning, purple = vulnerable, green = regen; camo stays see-through and
   flyers stay larger), caps the drawn projectiles at 96, and keeps the P4-02 cuts (fewer
   particles and glows, no shake). Then pick **Auto** (the default since P5-30): it starts on
   High and, during a round, switches to Low with a "Graphics: Auto switched to Low" toast when
   the slowest 5% of frames over 3 s are slower than about 30 fps. It goes back to High after
   9 s at about 50 fps or better, at most once per page load. Note whether and when the toast
   appeared.
5. **Record** in the table below (one row per graphics setting) and tell the orchestrator. If
   High misses 16.7 ms per frame and Low makes it, Auto is doing its job; if Auto switches on a
   phone that felt smooth (or never switches on one that stutters), give the frame ms you saw so
   the thresholds in `AUTO_GRAPHICS` (src/game/config.ts) can be tuned.

Desktop harness (P5-30): `PW_CHANNEL=chrome PW_PORT=5430 PERF_THROTTLE=4 PERF_ONLY=hard3xAB,hard3xAuto npx playwright test -c tests/perf/playwright.perf.config.ts`.
`hard3xAB` switches High and Low every 6 s on the same swarm (12 slices; `PERF_AB=slices,ms`), so the Low/High ratio is not skewed by other load on the machine; `hard3xAuto` checks that Auto drops to Low. The results are in docs/CHANGELOG-agents.md (P5-30).

| date | device / iOS | link | map, round, speed | graphics | units | frame ms | cpu ms avg / max | sim ms |
|---|---|---|---|---|---|---|---|---|
| | iPhone 13 / | | | High | | | | |
| | iPhone 13 / | | | Low | | | | |
| | iPhone 13 / | | | Auto (toast? when?) | | | | |

**Slow devices play slower, not worse (G5 F13, Orchestrator decision).** The sim steps at a
fixed 60 ticks/s but is fed the browser's smoothed frame time, capped per frame. On a device that
can't keep up, a match therefore runs in mild slow motion (a round takes longer in wall time)
instead of skipping ticks or spiralling. That is accepted for a tower defense game: nothing is
missed and the result is the same as on a fast device. When filling in the table, note it if a
round felt clearly slower than on desktop at the same speed; that is the cue to try Low.

**Graphics after the 1.1 update (G5 F8).** 1.0.x stored High as its default, so a device that
never touched the setting moves to **Auto** once on the first launch of 1.1. Low stays Low. A
choice made after that (High included) is kept.

### Safari Web Inspector (Mac), for a frame-by-frame view
1. iPhone: Settings -> Apps -> Safari -> Advanced -> turn on **Web Inspector**.
2. Mac Safari: Settings -> Advanced -> turn on **Show features for web developers** (older macOS:
   "Show Develop menu in menu bar").
3. Connect the iPhone to the Mac with a cable, unlock it and tap **Trust** if asked.
4. Open the game on the iPhone (Safari tab or the Home Screen app). On the Mac: **Develop** menu
   -> your iPhone -> the Breachline page.
5. In the inspector, open **Timelines**. In its settings (Edit) enable **JavaScript & Events**,
   **Rendering Frames** and **CPU**. Press record during the busy part of the round for about
   10 s, then stop.
6. In **Rendering Frames**, each bar is one frame; the 60 fps line is 16.7 ms. Note how many
   bars cross it and the tallest one. The **JavaScript & Events** track shows what ran inside a
   slow frame (sort the Call Trees by total time). The **CPU** track shows main-thread usage.
7. Repeat with Graphics Low. A screenshot of the Rendering Frames view for each is enough.

## LAN testing from the MacBook
```
npm run dev -- --host
```
Open the printed `Network:` URL (for example `http://192.168.x.x:5173/`) in iPhone Safari on the
same Wi-Fi. The service worker is only active in production builds, so use the Pages URL to test
install/offline behavior.

## Save codes: "Merge" is generous (by design)
Importing a save code with **Merge** keeps the best of both profiles field by field (XP, Shards, tower XP, Support Drops, stats, medals: the higher value; unlocks: both). It is not a sum, so importing the same code twice changes nothing, but it is generous: export a code, spend Shards on drops, then merge the old code back and you get the Shards back and keep the drops. That is accepted for a friends-only game (G3 F4 decision). Use **Replace** to make a device match a code exactly.

Since 1.1 (G5 F2/F5) a code also carries Tower Lab levels, unlocked achievements and the daily crate state, because they cost or paid Shards: Replace restores them together with the Shards, an achievement or a crate already paid on one device is not paid again on another, and Merge keeps the higher Lab level, both sides' achievements and the later crate claim. Lifetime stats, the Bestiary and the mode boards stay per device.

## Saves on iPhone / private browsing
Progress lives in IndexedDB with a copy of the profile in localStorage. If the browser can't store anything (some private modes), the menu says "Progress can't be saved in this browser mode". If the saved progress can't be read on a boot, the game says so, plays on without overwriting it and merges it back in once it can be read.

## Artifact link: release record
- 2026-11-28: 1.0 (main df2e941) was republished from `dist-artifact/` as 27 files (`npm run build:artifact`) to https://claude.ai/artifact/9a65xgVzVHJDyLcoBED8CA, version 1795863373-3dcc. The viewer accepted the multi-file folder (no single-file inlining needed). Whether saves persist there depends on the viewer's sandbox flags: if the menu shows "Progress can't be saved in this browser mode", use the Pages link for saves.
- 2026-11-29: **1.0.1** (main 5cf1c46) republished to the same link, version 1795935357-6adf: Continue (Freeplay) works, heroes show pops, and freeplay rounds show "Round N".
- 2026-11-29: **1.1.0** (main cd8b837, Wave 5, G5 PASS) republished to the same link, version 1795959391-df6a, 44 files.
- 2026-11-29: **1.2.0** (main eca9825, Wave 6, G6 PASS) republished to the same link, version 1795988950-a3e5, 48 files: 3×5 upgrade paths, T5s (one per type), multi-boss rounds, Radar Uplink is range-only, clean map exits.
- 2026-11-30: **1.3.0 look test** (wave/7 2a4c360, Wave 7 visual overhaul, before G7) published to the same link, version 1796097691-ed18, 148 files.
- 2026-12-01: **1.3.0 preview 2** (wave/7, G7 fixes + Wave 7B: FX contract, purchase juice, boss events, living maps, unit status FX, upgrade panel, lazy backgrounds) published to the same link, version 1796107649-678b, 51 files. Per-tower FX rows for 8 attack towers were still in progress.
- 2026-12-01: **1.3.0** (main 129d252, Wave 7 + 7B, G7 PASS after delta 2, CI e2e green) published to the same link, version 1796118605-2c89, 51 files.
- 2026-12-01: **1.3.1** hotfix (main d5be9a2: blank screen leaving a match on Graphics High) published, version 1796137593-7b30.
- 2026-12-22: **1.4.1** (main b0f91ff, code review fixes, review PASS after delta 2; desktop Chrome e2e only) published, version 1797961141-0a20.
- 2026-12-01: **1.4.0** (main 684f854, Wave 8 buff visibility, G8 PASS after delta 1, CI e2e green) published, version 1796147084-eeed.
