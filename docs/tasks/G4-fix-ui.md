# G4-fix-ui: G4 F2, F6, F7, F8
- **Tier:** sonnet-builder · **Owns:** src/game/ui/help/**, src/game/scenes/lazy.ts, src/game/scenes/{Menu,Credits}.ts (version text), src/data/tutorial.ts (version/credits text only), package.json ("version" only), README.md, PLAN.md (§1.3 regen wording only), tests/ui/g4-*, tests/e2e/p4-25-help.spec.ts
- **F2:** the How-to-play "Controls" page overflows (593 px used vs 574 available) on Firefox, WebKit and iPhone 13 emulation in CI, because `system-ui` font metrics differ. Make every help page fit with ≥ 10% margin regardless of font: split the content onto more pages, shrink spacing, or measure and auto-split. Make the e2e assert the margin.
- **F6:** help page 6 and PLAN §1.3 still describe the old regen rule. Update them to the new rule (a split resets the regen ceiling, so regen mainly matters on the Spark→Swarmer chain); generate from data if the help already does.
- **F7:** `lazy.ts` caches a failed chunk import forever. Add a catch that clears the cache, shows a toast ("Couldn't load — check your connection") and allows a retry.
- **F8:** version strings: set `package.json` version to `1.0.0`; show it from one source (import from package.json via Vite `define` or `import.meta.env`) in Menu and Credits instead of the "v0.1 dev build" literals; fix the stale README tutorial pointer.
- **UI hint (Fable decision 1):** on map select, Rimeholm's card says "Advanced: a hero and research recommended".
`npm run check` and `npm run build` green; run the help e2e with `PW_CHANNEL=chrome` (a unique `PW_PORT`). Changelog. Commit on `g4/ui`.
