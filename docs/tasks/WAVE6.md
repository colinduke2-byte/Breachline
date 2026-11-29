# Wave 6: Upgrade paths v2 (3 paths × 5 tiers), Colin 2026-11-29 00:09
**Rule (BTD6-style):** each tower has 3 paths of 5 tiers. One path may go to T5, a second path to at most T2, and the third stays at 0 (e.g. 5-2-0, 2-0-5, 0-2-4). This **replaces golden rule 5 (2×4)**, by Colin's request; update CLAUDE.md and PLAN §1.4 when it ships.

**Other answers:**
- Pure arcade: minimal text, no campaign.
- Keep the manual round start plus the auto toggle.
- Wants a **tower abilities bar** (added to P5-53).
- Not now: skins, map editor, co-op.

**Stages:**
1. **P6-00 (Opus, starts during wave 5):** engine, data and UI contract for N paths × M tiers.
   - Generic `canUpgrade` (primary ≤ maxTier, secondary ≤ 2, others 0), with existing 2×4 towers behaving identically.
   - Schema: `paths` length 2–3, tiers 4–5.
   - Tower XP gates per tier (T3/T4/T5) work with P5-56 live XP.
   - Port VM and HUD upgrade panel for 3 path columns (with a P5-53 handshake); save/snapshot migration; balance runner bots understand 3 paths.
   - Tier-art convention extended (`-mod-c1/c2`, `-head-a5/b5/c3/c4/c5`).
2. **P6-1x (Sonnet, after wave 5 merges):** per tower, a third path C (5 tiers) plus T5 for paths A and B, with names, intent, numbers and art. About 4 towers per builder, 3 builders, 12 towers.
3. **P6-60 (Opus):** balance with the new tiers. T5s cost a lot and feel like BTD "ultimates"; no T5 trivialises Hard alone.
4. **G6** Fable gate, then the link.
