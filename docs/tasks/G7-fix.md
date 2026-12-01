# G7 fixes (see docs/reviews/G7.md for each finding's detail)

## G7-fix-opus (branch `g7/opus`, PW_PORT 5490)
**Owns:** `src/game/render/**`, `src/game/views/**`, `src/game/loop/**`, `src/game/config.ts`, `src/game/scenes/Game.ts` (wiring), `src/game/ui/hud/**`, `src/meta/settings.ts` (an additive field only, with migration), `tests/ui/g7-*`, `tests/e2e/g7-*`, `tools/shots-p7.mjs`

- **F1:** Graphics Auto.
  - Persist the auto verdict across launches (settings or profile, additive with a migration).
  - Measure from the build phase too.
  - No re-raise to post-on within a match after a drop.
  - Detect a steady 30 fps cap (iOS Low Power Mode) and don't treat it as struggling (e.g. a stable p95 near 33 ms keeps post on if p95-to-p50 jitter is low), or degrade to "post on, lights reduced" rather than all-off.
  - Colin's target: full effects on the iPhone 18 Pro, playable on the iPhone 13.
- **F2:** Bloom.
  - Make the threshold luma-based (or apply a luma pre-pass) so pale fills don't bloom, plus an optional per-map threshold in `mapStyle.ts`.
  - Add a raster test: render each bg (or sample its SVG fills) and assert luma above the threshold covers ≤ 3% of pixels. Rimeholm must pass after the map fix (coordinate via the assert's numbers).
  - Fix the STYLE-v2 pad contradiction in your report; the orchestrator edits STYLE-v2.
- **F6 (part):** Cinder's vignette must not hide the landing pad. Reduce the per-map vignette where it covers HUD or pads.
- **F7:** Raise tray slot size toward about 64–68 logical px if it fits without overlapping Collect all/Support Drops. Keep the Q–T hotkeys bound to ability *types* in a stable order across pages (paging only changes what's visible).
- **F10 (code):** unify the accent tables into one `TOWER_ACCENTS` module that both render and hud import.
- **F8:** Measure bg decode/boot cost (rasterization at boot) and, if over about 150 ms per map on 4× CPU throttle, pre-rasterize map bgs to PNG/WebP at build time (`npm run atlas`-style step) or lazy-load per map. Report numbers.
- **F4:** After the other G7 fixes merge, the orchestrator reruns shots. You only need to ensure `tools/shots-p7.mjs` can also shoot the menu and the match-end panel (`--menu`, `--matchend won|lost`).

`npm run check` and `npm run build` green; e2e for your changes. Changelog. Commit.

## G7-fix-art (branch `g7/art`, Sonnet)
**Owns:** `assets/svg/towers/{gravity,sniper,arc}-*.svg`, `assets/svg/units/unit-{prism,hybrid,mender}*.svg`, atlas outputs

- **F5:**
  - **Gravity:** paths must differ by big shapes *and* a secondary color. A stays indigo (one thick ring that gets heavier); B gets a cyan accent (multiple crossing rings and orbs); C gets a pink/magenta accent (ripples plus dishes). Restore some of the old pink/cyan life.
  - **Sniper:** shrink the pad (radius about 34 at 96 px canvas) so the rail clearly overhangs; make the rail thicker with a lime slit of at least 5 px.
  - **Arc:** lighten the pad to `#c9d3ea`/`#9aa6c4` like the other towers.
- **F10:**
  - **Prism:** keep the rainbow but return a heptagon or round gem silhouette closer to the old one, so players recognise it.
  - **Hybrid:** must clearly read as half void and half ice (the old split ball).
  - **Mender:** keep the cross, but restore its old green orb-and-antennae cue (two small antennae).
- Pads: use `#c3cde3`/`#9aa6c4` (blue channel under 0.9) to stay below the bloom threshold.
- Make contact sheets old vs new and read them. Run `npm run atlas` and `npx tsc --noEmit -p .`. Changelog. Commit.

## G7-fix-maps (branch `g7/maps`, Sonnet)
**Owns:** `tools/gen-{dustfall,orbit-nine,rimeholm,tidewater-docks,cinder-rift}-bg.ts` and their `assets/svg/maps/bg-*.svg`

- **F3:** Decorative raised terrain on buildable ground must never look like a blocker.
  - Rule: **real blockers** (`blocked` polygons in the map JSON) keep tall rock/hull with dark shadow sides, hazard marks or a darker tone.
  - **Buildable areas** may only have *low* terraces: a flat top in the ground tone (slightly lighter), a thin 4–6 px lip, no tall shadow face, no props that look solid. Alternatively, convert them to ground-tone pads with a subtle edge.
  - Dustfall: the four buildable plateaus must look clearly different from the two blocker mesas.
  - Orbit Nine: lockers and props in buildable gaps become flat deck markings or low cargo with no tall faces.
  - Rimeholm: buildable slabs become flat packed-snow terraces.
  - Docks: buildable slabs are flat paving; keep containers only on blockers.
- **F2 (maps):** keep every ground/plateau fill's luma under about 0.85 and every channel under 0.9. Rimeholm's snow especially: use a blue-grey snow (e.g. `#b8c6d8` tops, `#9fb0c7` ground), not near-white.
- **F6:** declutter Docks. Halve the small-prop density on buildable ground so towers read first; keep props clustered at edges and near water.
- Overlay `blocked` polygons from the JSON on your render to verify the visual distinction. Render before/after sheets and read them. Run `npx tsc --noEmit -p .`. Changelog. Commit.

## G7-fix-tests (orchestrator, at merge)
- **F9:** document throwaway generators in STYLE-v2; record that palette tests are now loose.
- **F10:** the two accent tables are unified by G7-fix-opus (it owns render and hud): one `TOWER_ACCENTS`.

## G7-fix-boot (branch `g7/boot`, Opus, PW_PORT 5491): F8
**Owns:** `src/game/assets/**`, `src/game/scenes/Boot*.ts`, `src/game/scenes/MapSelect.ts`, `src/game/scenes/Game.ts` (bg loading only), `tools/build-atlas.ts` (adding a thumbnail step), `assets/thumbs/**` (new), `tests/**/g7-boot*`

Make the work in docs/requests.md "F8, lazy per-map backgrounds" happen:
1. Boot stops loading the `bg-*` SVGs.
2. The Game scene's `lazyBackground` loads the map's background on entry. Hide the pop-in: show a short loading veil, or start the match render only once the bg is ready. Rasterise at the display size the game actually needs (not 2560×1800 if 1600×900 × DPR covers it).
3. Small pre-rasterised map thumbnails (WebP or PNG, about 320×180) generated by `npm run atlas`, used by MapSelect and anything else that showed a bg thumbnail (check the Menu diorama, the Profile medal board and the Stats screen).
4. Measure boot-to-menu and map-entry time at 1× and 4× CPU throttle, before and after, and report the numbers. Target: boot-to-menu back near the 1.2.0 time, and map entry under about 1.5 s at 4×.
5. The artifact build (`npm run build:artifact`) must still pass its checks: relative URLs, no service worker, lazy chunks.

`npm run check` and `npm run build` green; e2e: map select, enter a match, the bg is present (on desktop and pixel-7). Changelog. Commit.

## G7-D1 fixes (see docs/reviews/G7.md "Delta 1 + Wave 7B")
### G7-D1-opus (branch `g7/d1-opus`, PW_PORT 5495)
**Owns:** `src/game/render/**`, `src/game/views/**`, `src/game/scenes/Game.ts` (fenced), `src/game/ui/hud/**`, `src/game/ui/simPort*` (view model only, additive), `tests/**/g7-d1-*`, `docs/perf/**`
- **D1 (photosensitivity, top priority):**
  - Hit flash: throttle ≥ 350 ms per unit, alpha scaled down by unit size, and no full silhouette flash on bosses (use a rim/edge tint instead).
  - Fix the type-change-as-hit bug.
  - Add a shared ≥ 1 s minimum gap between any full-screen flashes (boss finale, T5 moment, others).
  - A test asserting any unit's flash rate stays < 3 Hz and full-screen flashes are ≥ 1 s apart.
- **D2:**
  - On Low, don't create the 7B pools (or create them lazily) so Low pays nothing.
  - Make forced splash impacts respect a budget.
  - Measure High/Low before (main) and after (wave/7) in the stress scene with `tools/shots-p7.mjs --perf`, and write `docs/perf/p7-7b.md`.
- **D3:**
  - Ore: use the existing `towerCash` event for the ore FX row and for `hud.cashPopup` at the extractor's position.
  - Radar: a render-side periodic ping per radar tower using its FX row.
- **D4:** an additive `roundHasBoss` on the view model from simPort (it reads the active round set). The HUD splash uses it.
- **D7:** remove the per-spawn Map allocation in `UnitFx.squashAt` (preallocated slots).

`npm run check` and `npm run build` green, plus e2e for D1/D3. Changelog. Commit.

### G7-D1-sonnet (branch `g7/d1-sonnet`)
**Owns:** `src/game/views/boss/bossFxConfig.ts` (numbers only), `src/game/render/fx/towerFx.ts` (numbers only), `tests/ui/g7-d1-fx-budget.test.ts`
- **D5:** smaller boss entrance. Banner at most 520×64 and placed at y ≈ 170 (below the boss bars, above the play-area centre). Cards compact (1 line each, max 3 plus "+N"). Darken ≤ 25%, total ≤ 2 s. If the HUD round splash shows BOSS ROUND in the same second, delay the entrance banner by 0.6 s (a config value; the opus card wires it if code is needed, otherwise just document it).
- **D6:** a table-wide test that ribbon `length × fire-rate` stays under a budget (derive fire rate from tower data; cap the length at 90 px for towers firing > 4/s), and trim Pulse B accordingly.
