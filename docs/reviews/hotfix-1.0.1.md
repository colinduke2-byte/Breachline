# Review hotfix-1.0.1 — 2026-11-29
Verdict: PASS WITH FIXES
Summary: The freeplay fix is correct and verified in Chrome (desktop + Pixel 7 landscape): a win shows Continue (Freeplay), the press returns the match to build/freeplay, and round 41 starts and ticks. The hero "Pops N" text shows, but it overlaps the "Level n / max" line as soon as the hero has about 100 pops, so bug (2) is not really fixed for normal play. Sim purity, determinism and the golden are untouched (113 files / 1176 tests pass in tests/sim, ui, game, meta, lint; full `npm run check` and a run of the spec against main were not done).

Scope: `git diff main..51924c0` (Game.ts, Hud.ts, sim/world.ts, tests/sim/hotfix-freeplay.test.ts). New e2e: `tests/e2e/hotfix-freeplay.spec.ts` (2 tests, pass on desktop-chromium and pixel-7-landscape with `PW_CHANNEL=chrome`).

Checked and fine:
- Lost match: stays frozen (tick unchanged over 2 s). `port.continueFreeplay()` on a loss queues nothing. A command forced into the queue on a loss costs exactly one tick: it is rejected (`freeplayUnavailable` / `gameOver`), the tick body is skipped by `!isOver`, phase stays `lost`. Same for a won match with a non-freeplay command.
- The only port actions that enqueue without a prior `check` are `setAutoStart` and `setSpeed`; `setSpeed` is gated on `phase === 'round'`, and a stray `setAutoStart` on the end screen is one rejected tick with no state change beyond `state.tick`.
- Stepper burst: `stepper.advance` is not called while paused/over, so no time accumulates; `maxFrameMs` clamps the first frame after Continue. Settings cannot open while over; a hidden tab or portrait pause just delays the queued command.
- `for (i === 0 || !world.isOver)`: at most one tick while over; after `continueFreeplay` applies on tick 0 the rest of the frame's ticks run normally.
- `hasPendingCommands` is a read-only getter: no Phaser/DOM, no state, no event or schema change. Golden test passes.
- Rewards: win is paid once at `gameWon`; MatchSession already pays only the extra rounds on a later freeplay loss (not re-verified in the browser).

## Findings (most severe first)
### F1 [major] Hero "Pops N" overlaps the level line at normal pop counts
- Where: src/game/ui/hud/Hud.ts:667-677
- Problem: Pops is right-aligned on the same row as the left-aligned "Level n / max" text, and the row is too narrow for both. Measured in Chrome (logical px): "Level 2 / 10" ends at x=1496 while "Pops 1,234" starts at 1463 (33 px overlap); "Level 10 / 10" ends at 1506 while "Pops 48,213" starts at 1449 (57 px) and "Pops 1,234,567" at 1415 (91 px). It only fits below roughly 100 pops (the "Pops 61" case).
- Why it matters: This is the user-reported bug; in a real match the hero passes 100 pops within a few rounds and both texts become unreadable.
- Fix direction: Give Pops its own row or spot (e.g. under the description, or where towers show it), or shorten the level text. Then extend `tests/e2e/hotfix-freeplay.spec.ts` to assert no overlap with large pops (set `pops` to 1,234,567 and hero level to max via snapshot/restore, as the review did); the current assertion only covers a low count.
- Owner: sonnet

### F2 [minor] The unit test does not cover the Game.ts loop condition or the lost case
- Where: tests/sim/hotfix-freeplay.test.ts:11
- Problem: It proves the sim side only (pending flag + one tick applies the command). The actual bug was the pause condition in Game.ts, and nothing in vitest asserts that a command queued on a lost match is rejected and leaves `phase === 'lost'`.
- Why it matters: The regression guard for the loop now lives only in the e2e spec, which is not part of `npm run check`.
- Fix direction: Add a sim case: lose, enqueue `continueFreeplay` and one other command, tick once, expect both rejected, phase `lost`, `hasPendingCommands` false. Optional: move the `over`/tick-count rule into a tiny pure helper in `src/game/loop/` and unit-test it.
- Owner: sonnet

### F3 [minor] Freeplay HUD reads "Round 41/40" (not in this diff)
- Where: src/game/ui/hud/format.ts:54 (`formatRound`)
- Problem: After Continue the round label shows the round over the final round. Freeplay was unreachable in 1.0, so this is the first time it is visible.
- Why it matters: Looks like a bug to a player; cosmetic only.
- Fix direction: In freeplay show "Round 41" (or "Freeplay 41"). Can ship in 1.0.1 or later.
- Owner: sonnet

Notes:
- The e2e spec fast-forwards rounds with `world.tick()` and reaches the final round by snapshot/restore, because this box renders about 1-2 frames per second and a real-time round crashed the tab after minutes. The match-end panel, the Continue press (real mouse/touch on the button) and all ticks after the match ended run on the shipped loop.
- `playwright.config.ts` webServer timeout (120 s) was too short for the build under load; the spec was run against a manually built `vite preview` on port 5470.
- `src/dev/ViewPreview.ts:323` still has the old loop; dev-only, no Continue button there.

## Delta — 2026-11-29 (fix commit 0ab4713, `git diff e8bbb9b..0ab4713`)
Verdict: PASS (merge to main as 1.0.1)

- F1 fixed: Pops is left-aligned on its own row under the XP bar (Hud.ts:687-693), so it can no longer overlap the level line at any pop count. The e2e asserts the row is more than 40 px below the level line. The large-pops case I asked for was not added; with a full-width row it is no longer needed ("Pops 1,234,567" measured about 180 px wide).
- F3 fixed: `formatRound` returns "41" when round > finalRound; unit test added. Its only caller is the HUD round label (Hud.ts:296).
- F2 not addressed: accepted as a follow-up, not a merge condition. The loop guard is still covered only by the e2e, which is outside `npm run check`.
- Residual (minor, not verified in a browser): the new row moves the hero panel content down 34 px. Ability rows are cut by the existing `y + 56 > sellY - 4` guard, so nothing can overflow onto Sell, but a hero with a 3-line next-level text, Buy XP and several abilities may show one ability row less in the panel. The overlay row still has the same buttons.

Evidence:
- Run by the reviewer at 0ab4713: `npx vitest run tests/ui tests/sim/hotfix-freeplay.test.ts --testTimeout=300000`: 20 files / 144 tests pass.
- Reported by the Orchestrator, not re-run by the reviewer: `tests/e2e/hotfix-freeplay.spec.ts` "win, Continue (Freeplay)..." passed on desktop-chromium (fresh build, preview on port 5471, 2.6 min).
- Not run for this delta: full `npm run check`, the pixel-7-landscape project, a screenshot of the new hero panel.
