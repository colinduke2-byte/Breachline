# Wave 7B: "BTD6 standard" motion and effects (Colin 2026-12-01 00:03: "make sure that it gets to the standard of BTD6. go crazy")
The art (7A) is done. BTD6's polish comes from **motion and feedback**, so 7B makes every action read and feel great:
- **Every upgrade changes the attack visuals:** projectile sprite, muzzle flash, trail, impact.
- **Impacts land:** hit flash on units, impact sparks/rings, layer-coloured pop bursts, armour chips.
- **Purchases feel rewarding:** placement drop-in with a dust ring; upgrade burst plus a tier-up flash; a T5 "ultimate" moment (screen flash, banner, aura ignites).
- **Bosses are events:** warning siren banner, darken, name card, stacked HP bars, crack overlays by HP, a multi-stage death explosion.
- **Maps are alive:** flowing water and lava, drifting embers, snowfall, crystal pulses, flocks and drones, ambient critters.
- **The UI is BTD6-clear:** tier art previews in the upgrade panel, path pips, a round-start splash, cash pop-ups on collect, glass panels.

**Rules:**
- **Visual only:** sim untouched.
- **Performance:** every effect is pooled with no per-frame allocation, has a Low path (off or cheap), respects reduceMotion, and is capped.
- **Contracts:** P7-50 defines the FX spec contract (Opus); the per-tower FX cards (P7-6x, Sonnet) fill it in after it merges.
- **Accents:** use `src/game/render/accents.ts` (one accent table).
- **Shared wiring:** `src/game/scenes/Game.ts` is shared. Keep edits minimal, inside `// P7-xx begin/end` fences.
