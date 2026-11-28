# Review G4-delta-1 — 2026-11-28
Verdict: PASS WITH FIXES
Summary: F1, F2, F6, F8 and the Rimeholm hint are fixed, and F4's harness work is done, but CI e2e is red again at HEAD (460cc15): the new artifact sandbox spec fails on three of five projects. F7 shows the toast but the retry never succeeds in Chrome, because the browser itself caches the failed import. F3 is out of scope here; the tag still waits on N1, the F3 delta and the user's iPhone check.

Scope: `git diff 5772f7b..HEAD` on wave/4, F1, F2, F4–F8 and decision 1. I ran `npm run check` (1756 passed), `npm run build:artifact` (27 files, 2.5 MB, checks OK), the menu / tutorial / help / artifact specs on local Chrome 153 for desktop + Pixel 7 (16 passed), one `hard3x` perf run, and my own Chrome probes for F7, the help scales and the map card. Firefox / WebKit / iPhone results are from GitHub CI runs 46124756955 (fb609d5) and 46126801821 (HEAD).

## Per-finding verdicts

| Finding | Verdict | Evidence |
|---|---|---|
| F1 Quit e2e | FIXED | Panel and specs both read `settingsButtonRects`; Quit centre (783, 644) is unit-tested. Green locally and on all five CI projects at fb609d5. See N3 for an unrelated flake that reddened one CI run. |
| F2 Help overflow | FIXED | CI at fb609d5 passes the 10% slack assertion on all five projects. On local Chrome only Controls scales (0.95, 491 of 574 px); the other six pages stay at 1.0. |
| F4 Heavy perf case | FIXED (harness); criterion still open | Scenario exists and runs. My single run on a loaded box does not reproduce the reported tail. See N4. The iPhone measurement is the user's. |
| F5 Artifact build | NEW ISSUE | Build, README, PLAYTEST and the Deploy skip are good (the skip ran on GitHub at HEAD: 404, notice, success in 7 s). The new smoke spec is red on CI. See N1 and N5. |
| F6 Regen wording | FIXED | PLAN §1.3 and help page 6 state the split rule; the page still fits. |
| F7 Lazy retry | NOT FIXED | Toast appears and `pending` is cleared, but a second tap never loads the scene in Chrome. See N2. |
| F8 Release leftovers | FIXED, one item not done | 1.0.0 from package.json through `GAME_VERSION` in Menu and Credits; package.json is not pulled into the bundle. README pointer fixed. Match duration in the balance report was left off the card and is still missing; docs/PLAYTEST.md:46 still says the tutorial replays from Credits only. |
| Decision 1 Rimeholm hint | FIXED | The pill renders on the Rimeholm card. The text uses about 95% of the pill width in Chrome, so a wider `system-ui` font may touch the edge; "Advanced:" repeats the badge and could be dropped. |

## Findings (most severe first)

### N1 [blocker] CI e2e is red at HEAD: the sandboxed-iframe artifact spec fails on three projects
- Where: tests/e2e/artifact-smoke.spec.ts:260 (and :197 in `playToFirstTower`), src/main.ts (Phaser game config)
- Problem: run 46126801821 on 460cc15: 3 failed, 123 passed, both attempts each.
  - desktop-chromium and pixel-7: `errors` contains "Permissions policy violation: focus-without-user-activation is not allowed in this document." Phaser's `autoFocus` defaults to true and calls `window.focus()`; CI's bundled Chromium logs that as a console error inside `sandbox="allow-scripts"`. Local Chrome 153 does not, which is why the worker saw green.
  - iphone-13-landscape (WebKit, touch): the tap on Play inside the sandboxed frame does nothing (scene stays `Menu`). desktop-webkit (mouse) and the top-level iPhone test pass, so it is touch + WebKit + opaque-origin iframe. I can't tell from the log whether this is a Playwright tap-routing limit or a real input problem in the artifact frame on iOS.
- Why it matters: `main` only moves on a green gate, and this is the same class of problem as the original F1: a spec that was only run on local Chrome. If the iPhone case is real, the quick-play link is unplayable on the target device.
- Fix direction: set `autoFocus: false` in the game config (or only when `window.self !== window.top`) rather than filtering the message; the real viewer frame would log it too. For the iPhone case, first find out which it is: dispatch the tap through the frame's own locator (`f.locator('#game canvas').tap({ position })`) and check whether Phaser receives a pointer event. If it is test-only, use the locator tap; if Phaser really gets no touch in a sandboxed frame on WebKit, that is a product bug to fix. Confirm on a full five-project CI run, not local Chrome.
- Owner: opus

### N2 [minor] F7: the retry after a failed chunk load cannot succeed in Chrome
- Where: src/game/scenes/lazy.ts:31-40, tests/ui/g4-ui.test.ts:35-63
- Problem: I blocked `Research-*.js` in Chrome 153 (once with a network abort, once with a 503), tapped Research, unblocked, and tapped three more times. Every tap shows the toast again and the scene never opens; the route handler saw one request in total. Chromium keeps a failed module fetch in its module map, so `import()` of the same URL rejects without touching the network. Clearing `pending` only fixes our own cache. The unit test passes because `vi.mock` re-runs its factory, which a browser does not do.
- Why it matters: on Chrome and Android the toast invites a retry that cannot work until a reload. The artifact build has no service worker, so this is the path friends on phone networks hit. Safari may behave differently; I did not test it.
- Fix direction: make the retry use a new URL or avoid poisoning the map. Options: probe the chunk with `fetch()` before the first `import()` (a failed `fetch` is not cached), or on a second failure change the toast to "Couldn't load. Reload the page." with a tap-to-reload. Add an e2e that blocks the chunk with `page.route`, then unblocks it, in place of trusting the mock.
- Owner: opus

### N3 [minor] play.spec "frame time with ~300 units" reddened CI on a commit that changed nothing near it
- Where: tests/e2e/play.spec.ts:183-222
- Problem: run 46123439563 (b3608ff, the P4-30 merge) failed on this test after its retry: 232 units against a floor of 280. It passed on fb609d5 and HEAD. G4 F1 already asked for a look (174–179 units on c9db604); nothing changed. The test waits 30 s of wall time for 320 stress units to accumulate at 3× while two turrets pop them, so on a slow runner the count never gets there.
- Why it matters: one of the three post-fix CI runs was red for this alone. A gate that fails one run in three on timing stops meaning anything.
- Fix direction: build the load without depending on runner speed: place the turrets after the unit count is reached, or top up with the sandbox spawner as `hard3x` does. Keep the frame-time print; drop the wall-clock dependence.
- Owner: sonnet

### N4 [minor] F4: the reported tail numbers are not stable, and Low buys nothing in this harness
- Where: tests/perf/frame.perf.ts (`hard3x`, `cpuAt60`), docs/CHANGELOG-agents.md (G4-fix-ops)
- Problem: my run of `hard3x High ×4` at HEAD (box load average 3.5 on 2 vCPUs): cpu at 60 fps 38.3 / 64.0 / 110.6 ms (avg / p95 / p99) with 555 units, against the reported 31.3 / 53.5 / 63.9. The window is 67 frames, so p99 is the single worst frame. Depth sorts ran in 97% of frames, against the reported 75–90% after the `setDepth` change. The average and p95 agree with the report within its stated ±30%; "p99 sits at the budget" does not hold up. The report's own Low row (29.7 / 49.0 / 64.7) is the same as High, so the planned fallback ("default this device tier to Low") has no measured CPU benefit; any gain would be GPU-side, which software GL cannot show.
- Why it matters: nothing to fix in the harness; the `cpuAt60` rescale is a fair model and is labelled as one. But nobody should read this table as "High passes on an iPhone 13", and the Low fallback is unproven.
- Fix direction: no code change now. Keep the claim at "average and p95 inside the ×4 budget on desktop; tail unknown". The user's device check in docs/PLAYTEST.md decides it. If High misses on the phone and Low does not help, the lever is CPU-side (the per-frame display-list sort, HUD text re-rasterising), which is Opus work.
- Owner: opus

### N5 [minor] F5: nothing shows that `dist-artifact/` is what the live link serves, or can be
- Where: tools/artifact/build.ts:11, README.md:7, docs/PLAYTEST.md ("upload the whole folder")
- Problem: G4 F5 asked for a single file with chunks and atlas inlined; the card changed that to a 27-file folder with relative URLs. The smoke spec tests a local model of the viewer (tools/artifact/serve.ts: a sub-path, `Access-Control-Allow-Origin: *`). Whether the Claude artifact viewer accepts a folder, serves the chunks with CORS to an opaque-origin frame, and which sandbox flags it sets are all unverified. README says the link is "Built with `npm run build:artifact`"; I found no evidence that it has been republished from this build. I did confirm in Chrome that the lazy Research chunk loads inside both sandboxed host pages, which the spec itself does not cover.
- Why it matters: if the viewer takes one HTML file, the release path is still hand-built and untested, which was the original finding.
- Fix direction: the Orchestrator republishes the artifact from `dist-artifact/` and records in PLAYTEST.md what the viewer accepted and whether the "can't be saved" line shows on the live link. If it needs a single file, Opus adds an inlining step to build.ts and points the smoke spec at that output. Add "open Research" to the spec either way.
- Owner: opus

## Partial balance merge (not gated; for the F3 delta)
- src/data/research.ts `ordnance-5` changed from `add damage 1` to `mul damage 1.1`. `buffedDamage` does not round, and Missile Battery's base and splash damage are 1 in most tiers, so 1.1 damage against whole-number layer HP looks like no extra pops. A 2-point capstone reading "+10% damage" may do nothing below the 2000-damage tier. I did not trace the overkill path to confirm; check it in the F3 delta.
- docs/balance/README.md now says the remaining lever is the round-gen late ease, which matches G4 F3's fix direction. No objection to the Opus escalation.

## Not verified
- Any real device, and the live artifact link (N5).
- F2 and F1 on Firefox / WebKit beyond the CI run at fb609d5 (HEAD's CI run also passed them; only the artifact spec failed).
- F7 on Safari / WebKit.
- The Deploy workflow with Pages enabled (only the skip path has run).
