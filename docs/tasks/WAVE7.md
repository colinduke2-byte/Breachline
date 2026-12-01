# Wave 7: Visual overhaul (Colin 2026-11-30 21:38)
**Ask:** "make a plan to improve the visuals a lot."
**Answers:**
- Direction: **the same style, much richer.** Keep the bold outlined cartoon sci-fi look and add lighting, glow, shading, detail and animation. No neon or painted restyle.
- Scope: **everything, with a look test first.** One finished map goes to Colin before the rest is redone.
- Device: **full effects are tuned for the iPhone 18 Pro.** The iPhone 13 may get reduced effects through `graphics: auto`, but it must stay playable (no stutter on Low).

## Findings from the 1.2.0 sandbox shots (`/tmp/vis/*.png`)
1. Phaser 4 filters (Glow, Blur/bloom, Shadow, Vignette, ColorMatrix) are unused: no light, glow or shadow anywhere.
2. Towers read as ~55 px round badges with similar outlines; T5 barely differs from T2.
3. Maps are flat: one ground tone, sparse decals, large empty areas, no height or depth, plain spawn and base blocks.
4. Enemies are mostly the same "circle with an eye"; dense rounds read as mush.
5. Hits have little punch: few muzzle flashes, impact sparks or trails.
6. The ability bar (12 identical orange circles) covers the bottom of the map.
7. The menu is static and plain.

## Stages
- **7A, the look test (now):**
  - **P7-00 (Opus):** lighting and post pipeline, grounding shadows, a bigger tower scale, a combat-FX base and the perf budget.
  - **P7-01 (Sonnet):** style bible v2; Verdant Hollow repaint; full art sets for Pulse, Laser and Cryo; Spark, Plated and Carrier.
  - Then integrate on `wave/7`, take before/after shots, publish, and **Colin approves the look**.
- **7B, the content fan-out (after approval):**
  - the other 9 towers' art
  - the other 16 enemies
  - the other 6 maps
  - per-tower combat FX
  - T5 auras
  - boss entrances
- **7C, UI:** the HUD refresh (slim ability tray, shop art, glass panels, animated counters, upgrade art preview), the live menu, map-select previews, victory and defeat screens.
- **G7:** Fable gate with before/after pairs for every map and tower, plus perf numbers on a throttled mobile profile. Then the link.

## Rules for every card
- Sim untouched: visuals only. Hit boxes, ranges and placement footprints don't change, even if sprites grow.
- Every new effect has a Low-graphics path (off or cheaper) and respects `reduceMotion`.
- No per-frame allocations in views (pools).
- Original IP only.
