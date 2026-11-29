# G6-fix-ui: upgrade detail on compact cards + T5 perf (G6 F1, F5), Opus
- **Tier:** opus-engineer · **Owns:** `src/game/ui/hud/**` (upgradePanel3, Hud upgrade panel; coordinate with g6/t5, which adds a small fenced T5 lock label), `tests/ui/g6-*`, `tests/e2e/g6-*.spec.ts`, `tests/perf/**`
- **F1:** the compact 3-path cards show only a name and price, with no description and no stat change; MAXED cards are empty. Add a **detail view**:
  - tap/long-press (touch) or hover (mouse) on a card opens a popover or expanded card with the tier name, description, stat deltas (from the existing VM `next.deltas`), XP and cost lock reasons, and the "Only one Tier 5" lock (g6/t5)
  - a MAXED card shows the owned top tier's name and a one-line summary
  - it fits 1600×900 and Pixel 7 landscape; ≥ 44 px targets
  - it must not break hold-to-repeat upgrade, so use a distinct gesture (e.g. an info "i" button on each card, or long-press with no buy)
  - e2e on desktop + pixel-7 with screenshots in test-results
- **F5:** add `hard3xT5` and a Low variant to the perf harness (T5 builds with heavy fx). Report High/Low ratios, and fix hot spots if Low isn't meaningfully cheaper.
`npm run check` and `npm run build` green. Changelog. Commit on `g6/ui`. Never commit node_modules.
