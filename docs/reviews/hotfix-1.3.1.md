# Review hotfix-1.3.1 — 2026-12-01
Verdict: PASS WITH FIXES
Summary: The PostFx and CameraOffset guards are correct and fix the reported blank screen. One more destroy path has the same bug (`Effects.stopShake`, any graphics tier, narrow timing window), and nothing in the shutdown chain is isolated, so any future throwing destroy blanks the screen again. Fix F1 and F2 in this hotfix; both are small and render-layer only.

Scope: `git diff main..hotfix/1.3.1` (c02318e). Reviewed by reading the code and Phaser 4.2.1 source; I did not run `npm run check` or the e2e myself.

Why the bug happens (confirmed in `node_modules/phaser/src`): `Systems.shutdown` emits SHUTDOWN, and the plugins' listeners run before the scene's own, because they registered first. By the time `Game.shutdown` runs, `cameras.main` is `undefined`, all tweens and timers are destroyed, and every display-list object is already destroyed. A throw inside the emit also aborts the scene manager's queue, so Menu never starts.

Checked and fine (every `destroy()` reachable from `Game.shutdown` and from the Juice / Ambient shutdown hooks):
- `PostFx.destroy` / `setEnabled` (PostFx.ts:85, 94): guarded; `enabled = false` makes a second destroy a no-op.
- `BossEntrance.destroy` → `releaseCamera` (BossEntrance.ts:391, 468): safe through the new `CameraOffset.release(undefined)` guard.
- `BossExplosions.destroy` (BossExplosions.ts:209): does not touch the camera; `bossSlowMo.reset()` is plain state. Its camera use (143, 230) is only in `setWorld` / update.
- CombatFx, PurchaseJuice, ProjectileTrails, UnitHitFlash, FxParticles, CombatLights, LightPool, Ambient, UnitFx, UnitOverlays, SoftShadows, TowerFx, SupportFx, HazardViews, BossBars, BossDamageFx, RoundJuice, GhostView, DroneView, PickupViews, TowerViews, ProjectileViews, Tutorial, cashPopups, roundSplash: only unsubscribe world events and call `destroy()` on game objects, which is a no-op on an already destroyed object.
- `Hud.destroy` / `SettingsPanel.destroy`: `scene.input.off` and `input.keyboard?.off` are still valid after the input plugin shuts down.
- `MatchEndPanel` / `MatchEndFx.destroy`: `Tween.stop()` on a destroyed tween is guarded by `this.parent &&` in Phaser 4.2.1.
- `FrameOverlay.destroy`: `scene.game.events` outlives the scene.
- No `scene.sys`, `scene.time`, `scene.tweens` or `scene.lights` access in any destroy path.

## Findings (most severe first)
### F1 [major] Effects.destroy throws the same way when a boss shake is active
- Where: src/game/views/Effects.ts:412-418 (`stopShake`), called from `destroy` at :444
- Problem: `stopShake` reads `this.scene.cameras.main` and writes `cam.scrollX`. If `shaking` is still true at shutdown, `cam` is `undefined` and it throws, on every graphics tier except Low. This skips `towerFx`, `combatLights`, `combatFx`, `post` and `overlay` destroys.
- Why it matters: same blank screen as the reported bug. The window is small: `shaking` is set on `bossDamaged` and cleared by `updateShake` after 90 ms (220 ms on boss death), and the match-end panel and Settings both take longer than that to reach Menu, which is why the new e2e does not hit it. Any faster route out of the scene during a boss fight would. Not reproduced, found by reading.
- Fix direction: in `stopShake`, use `const cam = this.scene.cameras?.main; if (cam) { ... }`, keeping `this.shaking = false` first. Same pattern as the PostFx fix.
- Owner: opus

### F2 [major] One throwing destroy still aborts the whole shutdown and the scene change
- Where: src/game/scenes/Game.ts:829-853; src/game/views/Juice.ts:39-45; src/game/views/Ambient.ts:427-431
- Problem: `Game.shutdown` runs about 20 steps in a row with no isolation. The Juice and Ambient hooks are separate `'shutdown'` listeners registered before Game's (Game.ts:431 vs :516), so a throw in either one skips `Game.shutdown` completely, including `session.detach()`, the `visibilitychange` cleanup and the FrameOverlay `game.events` listeners.
- Why it matters: every new view added to this list is a new way to blank the screen for a cosmetic cleanup error. Wave 7 added several, and F1 shows the class is not exhausted.
- Fix direction: do it now, in this hotfix. Add a small local helper in Game.ts, for example `safely(label, fn)` that wraps `fn` in try/catch and calls `console.error('[shutdown] ' + label, err)`, and run each step of `Game.shutdown` through it. Wrap the bodies of the Juice and Ambient shutdown hooks the same way. Use `console.error`, not a silent catch: the e2e specs fail on console errors, so tests still catch the bug while players get the menu. Keep the order of steps unchanged. Still fix F1 at its source; the wrapper is a safety net, not the fix.
- Owner: opus

### F3 [minor] The new e2e can pass without the post stack being on
- Where: tests/e2e/hotfix-131-menu-after-loss.spec.ts:26-36
- Problem: the spec sets Graphics High but never checks that PostFx was active. On a runner without WebGL (the hook has `graphics().webgl` for that reason) `post` is false and the test passes on unfixed code.
- Why it matters: the regression test may not guard the regression in CI.
- Fix direction: before `leaveToMenu`, read `h.graphics()`; assert `post === true` when `webgl` is true, and `test.skip` otherwise. After F1, add a second case that leaves while a shake is active (emit `bossDamaged`, then call `leaveToMenu` in the same `page.evaluate`).
- Owner: sonnet

## Delta 1 — 2026-12-01
Verdict: PASS
Summary: F1–F3 are all fixed in a8b9deb and no shutdown step changed order. Reviewed by reading `git diff c02318e..a8b9deb`; I did not rerun the e2e or unit suites myself (reported green by the orchestrator: e2e + smoke on desktop-chromium and pixel-7, tests/ui + tests/game 884).

- F1 fixed: `Effects.stopShake` (Effects.ts:412-419) clears `shaking` first, then returns if `scene.cameras?.main` is gone.
- F2 fixed: `safely()` (src/game/shutdownStep.ts) logs with `console.error` and continues. All 19 steps of `Game.shutdown` and each `cleanup` fn go through it, as do the Juice (5) and Ambient (3) hook steps. Order is identical to c02318e line for line; the `= null` / `= []` resets stay outside the wrappers in the same positions.
- F3 fixed: the spec skips without WebGL, asserts `post === true`, and sets `effects.shaking = true` in the same `evaluate` as `leaveToMenu()`. `scene.start` is queued and processed before the next scene update, so the shake is still active at shutdown. With `safely` in place a regression of F1 would surface as a console error, which the spec collects and asserts empty, so it still fails.

No new findings.
