# G6-fix-docs: G6 F4, F6, F7 (Sonnet)
- **Tier:** sonnet-builder · **Owns:** `docs/CHANGELOG-agents.md` (the P6-60 entry wording), `src/data/towers/{laser,gravity,radar,inferno,cryo,ore}.ts` (description/name text only, no numbers; g6/t5 edits numbers in parallel, so keep your edits to text lines), `PLAN.md`
- **F4:** fix the P6-60 changelog entry: the Verdant one-type win is MISSED (drone-air 82%), and the matrix is 2 seeds per cell.
- **F6:** the P6-13 towers say "enemies" where the glossary says "units" (19 places), so align them. Cryo C2 and Ore C2 are both "Shaped Charges"; rename Ore C2 (e.g. "Blast Caps").
- **F7:** `PLAN.md:25` and `:377` still state the 2×4 rule; update them to the 3×5 BTD6 rule (see §1.4 and CLAUDE.md rule 5). Also add Colin's T5 decisions (late game like BTD6, about r50–60; one T5 per tower type) to PLAN §1.4.
`npm run check` green. Commit on `g6/docs`. Never commit node_modules.
