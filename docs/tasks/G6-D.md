# G6-D: G6 delta findings D1, D2 + release prep (Opus)
- **Tier:** opus-engineer · **Owns:** `tests/e2e/g6-ui-detail.spec.ts` (and any e2e using the same touch-detection pattern), `src/game/ui/hud/**` (only if D1 turns out to be a product bug), `src/game/ui/statDeltas.ts` + its tests (D2), `package.json` (version)
- **D1 (blocks 1.2.0):** CI e2e fails on iphone-13-landscape at `tests/e2e/g6-ui-detail.spec.ts:227` (assertion :270): after hold-to-repeat buys to MAXED, the path-B detail is still open.
  - Fable's hypothesis: the spec picks touch with `includes('pixel')`, so the iPhone project takes the mouse branch. The hover peek opens under the held mouse, and `mouse.move(10, 10)` lands in the letterbox, so Phaser never sees pointer-out.
  - Fix the spec: detect touch via `hasTouch` / `navigator.maxTouchPoints` and move the mouse inside the canvas.
  - Also check the product: on a real iPhone a touch must never open the hover peek, and the detail must not stay stuck open after a hold-to-buy; add a unit test for that state machine.
  - WebKit can't run locally, so reason defensively; the Orchestrator merges to wave/6 for the CI run.
- **D2:** the detail popover shows no stat lines for non-projectile behaviors (e.g. Rail Sniper A1 damage 1 → 2). Extend `statDeltas.ts` to cover beam/rampBeam/chain/burst/cone/pull/aura/reveal/strike behaviors where a stat changes (damage, pierce, range, rate, radius, duration…). Make the e2e titled "with stat deltas" assert a delta line exists on a few towers.
- **Release prep:** bump `package.json` to **1.2.0**.
`npm run check` green; Chrome e2e desktop + pixel-7 for g6-ui-detail. Changelog. Commit on `g6/d`. Never commit node_modules.

## Result (opus-engineer)
- D1 confirmed as a test artifact (reproduced with Chromium + the iPhone 13 landscape viewport at :270), fixed in the spec. One real touch bug found and fixed in the HUD: a stale card-body press could pin the detail on the release of a hold-to-buy that reached MAXED. Rules now in `src/game/ui/hud/detailGesture.ts`, unit-tested.
- No frozen contract changed (schemas, events, behavior interface untouched). `StatDeltaVM` shape unchanged; only more lines and some new labels.
