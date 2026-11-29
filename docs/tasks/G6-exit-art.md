# G6-exit-art: fix the clipping at the end of each map (Colin)
- **Tier:** sonnet-builder · **Owns:** `tools/gen-*-bg.ts` + `tools/gen-common-bg.ts` (the exit gate and core drawing), `assets/svg/maps/bg-*.svg` (regenerated), `src/game/views/SupportFx.ts` (only if the core position used for +lives/crate fx must move to match), `tests/sim/p5-2*-*.test.ts` and `tests/ui/*` (only the background-in-sync checks), `tests/ui/g6-exit-*`
- **Colin's screenshot** is at `docs/screens/colin-exit-clipping.png` (Verdant Hollow, the lane exit at the right edge). The grey exit gate (a rounded block with two white pods) is overlapped by the big round orange-ringed core: the core sits on top of the gate's lower pod, cutting it off. The gate also runs under the right HUD panel at x ≈ 1280.
- **Fix on all 7 maps** (Dustfall, Verdant, Rimeholm, Cinder Rift, Orbit Nine, Tidewater Docks, Crystal Caverns):
  - the exit gate and core art must not overlap each other in a way that cuts parts off; lay them out as one clean composition (e.g. the core behind or beside the gate, the gate pods fully visible)
  - all of it must sit inside the play area (map width 1280) with a small margin, so nothing tucks under the HUD panel
  - the path must still read clearly into the gate
  - keep the existing style and palette
  - regenerate each background with its gen tool
- Check the blocked/keep-out regions still cover the moved art (placement must not allow towers on top of the core), and update any "background in sync with JSON" tests.
- Render each map's exit area (e.g. a sandbox screenshot via Playwright `PW_CHANNEL=chrome`, port 5485, or the SVGs with sharp) and include before/after crops in test-results, not docs/screens.
`npm run check` green. Changelog. Commit on `g6/exitart`. Never commit node_modules.
