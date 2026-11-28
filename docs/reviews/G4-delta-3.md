# Review G4-delta-3 — 2026-11-28
Verdict: PASS
Summary: Every open finding from G4-delta-1 (N1–N3, ordnance-5, small items) and G4-delta-2-F3 (F1–F3) is fixed or closed, and CI run 46135578682 at a0b24f6 is green on all five projects on the first attempt. The viewport-meta change is a correct fix to the test host, not a workaround: the CI diagnostic shows a Playwright WebKit coordinate error in a scaled page, with the game reading the touch correctly. wave/4 can merge to main as 1.0; three minor findings and two human checks (live artifact link, iPhone) remain and are listed below.

Scope: `git diff a9b305d..HEAD -- src tools tests .github` plus the changelog, PLAYTEST and balance docs. At HEAD I ran `npm run check` (124 files, 1768 tests passed), `npm run build:artifact` (2,534 kB, checks OK) and the Hard half of the balance matrix (240 matches, hash `97dce4ee`). CI results and the tap diagnostic lines are from the log of run 46135578682 (check and e2e jobs both success; 133 passed, 7 skipped, no flaky or retried tests reported). The 7 skips are expected: the perf note on four non-Chromium projects and the touch diagnostic on three desktop projects.

## Per-item verdicts

| Item | Verdict | Evidence |
|---|---|---|
| N1 Chromium focus error | FIXED | `autoFocus: false`; `focusOnPress` takes focus on `mousedown` / `touchend` only. The sandboxed spec presses Esc after the first click on the three desktop projects and the scene returns to Menu, so hotkeys work in the frame. `errors` is empty on all five projects without filtering the message. |
| N1 iPhone frame tap | FIXED (harness cause, proven) | See "Viewport meta" below. The gating run used native taps throughout: the log has no "native tap not delivered" line on either touch project. |
| p3-34 challenge tap (regression at 0263eb5) | FIXED | Caused by round 1's `window.focus()` on `touchstart`; round 2 moved it to `touchend`. Green on iphone-13 without a retry. |
| N2 lazy retry | FIXED | Toast now carries a 240×64 Reload button; lazy-retry.spec blocks the chunk with `page.route`, unblocks, taps Reload and opens Research, on all five projects. The unit test still pins the strings the e2e matches. |
| N3 play.spec unit count | FIXED | Turrets are placed after the count is reached; CI logged `units=320`. See M3 for a small leftover. |
| ordnance-5 | ACCEPTED | `mul pierce 1.1` deviates from both card options for a valid reason (research buffs cannot carry pathMods). The world-level test shows one blast popping 9 then 10 Sparks. The description matches the effect. No Hard cell moved (see M1). |
| Small items | FIXED | PLAYTEST tutorial line corrected; the hint pill text is capped at 85% of the pill width after layout. |
| N4 perf tail | OPEN by design | No code change was asked for. Decided by the iPhone device check. |
| N5 live artifact link | STILL OPEN | Nothing in PLAYTEST or README records that the live link was republished from `dist-artifact/`, or what the viewer accepted. "Open Research" was not added to the sandbox spec. Not a merge blocker; see "Before telling friends". |
| F1 Verdant lane | FIXED | The JSON edit is exactly the one specified. Acceptance met: Hard `none` generalist 4/4 at 73, 72, 63, 100 lives (leaks in 3 of 4 seeds). My run at HEAD reproduces every Hard summary cell of g4-after-3.md on all three maps and both loadouts. p2-11 now asserts one self-crossing; the Verdant e2e specs are green. |
| F2 challenges | FIXED | Re-measured; all three Hard challenges winnable; numbers agree with my delta-2 spot run. |
| F3 comments + refinement | FIXED | Rounding sentence is in the schema and difficulty comments; the refinement rejects `fromRound >= finalRound` and is tested on both sides of the boundary. Only the card's refinement was added to schemas.ts; the rest of that hunk is re-indentation. |
| matchContent.ts edit (outside owned paths) | ACCEPTED | Behaviour-preserving: `roundScaling` clamps `j = min(round, finalRound) − fromRound` at 0, so a `lateScaling` whose `fromRound` is at or past the capped `finalRound` could never apply, in freeplay either. It is only reachable through the dev `finalRound` override; the shipped `MATCH.finalRound` is `'data'`, which returns before this branch. Reporting it to the Orchestrator was the right process. |

## Viewport meta: real fix or test-only?

It is a real fix to a wrong test fixture. It changes no product code, and it does not hide a product bug.

Evidence, from the non-gating diagnostic in run 46135578682 (host page without the meta tag):

| | iphone-13 (WebKit) | pixel-7 (Chromium) |
|---|---|---|
| Aimed at (logical px) | 800, 435 | 800, 435 |
| Touch landed in the frame | 1101, 568 | 800, 435 |
| Phaser's pointer | 1101, 568 | 800, 435 |
| Host layout width / visual scale | 980 / 0.765 | 981 / 0.881 |
| Scene after the tap | Menu | MapSelect |

- On WebKit the touch arrives on the canvas and Phaser's pointer equals the DOM touch point exactly, so the game's touch path is correct inside the opaque-origin frame.
- The point is displaced by the host's visual scale (435 / 0.765 = 568). Playwright's WebKit touch injection and the layout disagree about coordinate space when the page is scaled. A finger has no such mismatch; the browser hit-tests the real contact point.
- Chromium, in the same scaled host, lands the tap exactly and the game plays.
- With the meta tag (scale 1), iPhone WebKit plays to the first tower in the sandboxed frame with native taps.

Residual risk for the iPhone check:
- **The real viewer is not modelled.** Its sandbox flags, any nested frames or CSS transforms, and whether it serves a folder are unknown (N5). The test proves the game works in an `allow-scripts` frame of an unscaled page, nothing more.
- **Playwright WebKit on Linux is not iOS Safari.** It reported `maxTouchPoints: 0`. Real-device touch, audio unlock and safe-area behaviour in the frame are unverified.
- **A scaled host on real Safari is untested.** I expect it to work for the reason above, but the only evidence is from Chromium.
- **One more gap in the spec (M2):** the sandboxed test may fall back to synthetic touches and still pass. It did not in this run.

So the first thing to do on the phone is the plain test: open the artifact link, tap Play, place a tower. If the tap does nothing there, this conclusion is wrong and it becomes an Opus diagnosis.

## Findings (most severe first)

### M1 [minor] The committed balance reports carry a content hash that is not the shipped one
- Where: docs/balance/g4-after-3.md:3, docs/balance/p4-24-challenges.md (re-measured section), docs/balance/README.md
- Problem: both reports were generated on g4/verdant (hash `11490303`), which branched before the ordnance-5 change merged. Shipped content at HEAD hashes to `97dce4ee`. drone-air and missile-sniper use the `ordnance` research preset, so their `default` cells were measured without the pierce buff.
- Why it matters: little in practice. My 240-match Hard run at HEAD gives the same summary row for every map and loadout, including drone-air at 0/4 everywhere. Easy and Medium `default` and the challenge table were not re-run on the shipped hash, and the next tuner will look for a hash that matches no commit on main.
- Fix direction: after the merge, re-run the full matrix and `--challenge all` once and replace the two files, or add one line to the README giving the shipped hash and stating that Hard was re-checked with identical results.
- Owner: sonnet

### M2 [minor] The sandboxed artifact test does not assert that native taps were used
- Where: tests/e2e/artifact-smoke.spec.ts:463 (sandboxed test), :306 (`pressAndProve` fallback)
- Problem: if a native tap delivers no event into the frame, the test switches to synthetic in-frame touches, logs an annotation and passes. The top-level test asserts `input.mode === 'native'`; the sandboxed one does not.
- Why it matters: the fallback was written when the cause was unknown. Now that native taps work on both touch projects, a future regression of the "tap never reaches the frame" kind would pass with only a log line, and CI's `github` reporter does not surface annotations.
- Fix direction: add `expect(input.mode).toBe('native')` to the sandboxed test, or remove the synthetic path.
- Owner: sonnet

### M3 [minor] play.spec says its window "includes firing" but CI logged `projectiles=0`
- Where: tests/e2e/play.spec.ts:213-230
- Problem: the turrets go in after the swarm is on screen and the stats are read 1.5 s later; the CI line is `units=320 projectiles=0` at 6.8 fps. The count is now deterministic, which was N3's point, but on a slow runner the sample is taken before the turrets fire, so the printed frame time is for an idle-tower load.
- Why it matters: it is a printed perf note with no assertion, so nothing can fail. The label overstates what was measured.
- Fix direction: wait for `projectiles > 0` (or a pop) before the 1.5 s window, or drop the "includes firing" comment.
- Owner: sonnet

## Known issues to ship with 1.0
- **Verdant Hard with the default loadout is still won at 100% lives** by generalist, missile-sniper and eco-rush. Without a loadout the gap to Dustfall is closed to 77% against 68% but not reversed. A reversal needs a redesign of the coil; wait for playtest feedback.
- **Rimeholm misses its targets by design** (Easy 4/10 bots, Medium 0 strategies, Hard `none` 0/4, Hard `default` generalist 2/4). The card hint tells players to bring a hero and research.
- **Zero Tolerance is harder than designed:** bulwark 3/4, generalist 2/4 (was 4/4 for both).
- **Saved matches on Verdant are discarded** with the usual notice, because the content hash changed.
- **A failed lazy chunk needs a page reload** (the toast offers it). An in-match save is not affected, since the lazy scenes open from the menu.
- **iPhone 13 performance is unmeasured** (N4): desktop average and p95 fit the ×4 budget, the tail is unknown, and Low has no measured CPU benefit.
- **Balance report hashes are stale** (M1), and match duration is still absent from the balance report (left over from G4 F8).

## Before telling friends (human steps, not merge blockers)
1. Republish the artifact from `dist-artifact/` and record in docs/PLAYTEST.md what the viewer accepted and whether the "can't be saved" line shows (N5).
2. On the iPhone, open the artifact link: tap Play, place a tower, open Research. Then run the device check in docs/PLAYTEST.md for the High and Low rows (N4).
3. The Deploy workflow has only ever run its skip path; the first run with Pages enabled is untested.

## Not verified
- Any real device, the live artifact link, and the Pages deploy.
- Easy and Medium balance cells and the challenge table on the shipped hash `97dce4ee` (Hard only was re-run).
- The regenerated Verdant background by eye; I relied on the green Verdant e2e specs and the map tests.
- Firefox and WebKit locally; those results are from the CI log.
