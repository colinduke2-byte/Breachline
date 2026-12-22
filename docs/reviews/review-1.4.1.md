# Review review-1.4.1 — 2026-12-22
Verdict: PASS WITH FIXES
Summary: The seven fixes do what they say, and `init()` resetting state is safe for resume, the profile-not-loaded restart and the Sandbox. One small regression comes from the new key-repeat guard (F1), the Menu prefetch can download the map twice and log a console error (F2), and one BACKLOG claim is false (F4). None of it compounds; F1 and F4 are a few lines each.

Scope: `git diff main...review/1.4.1` (a631ad8). Reviewed by reading the diff, the code it touches and the Phaser 4.2.1 loader source. I ran only the three targeted vitest files (tests/game/r141-port, tests/assets/g7-boot-thumbs, tests/audio/audio: 29 tests pass). I did not run `npm run check` or the e2e; those results are the engineer's. F1, F2 and F3 were found by reading and are not reproduced in a browser.

Checked and fine:
- **`GameScene.init` reset** (Game.ts:228-239). `userPaused` is only set by `openSettings` / `closeSettings`. `portraitPaused` and `hiddenPaused` are set again in `installPauses` during `create()` (`installRotateOverlay` calls its callback at once, rotateOverlay.ts:20). `matchSummary` and the stepper were already reset in the world hook. Resume passes `{ resume: true }` and reads nothing that init clears. The profile-not-loaded path calls `scene.restart(data)` with the same data, so a second init is harmless. The Sandbox scene talks to the port only. `lastFrameAt = 0` also stops the first frame of a second match from feeding the Low-tier detector one huge interval.
- **Shared-load Set** (manifest.ts:263-283). A key leaves the Set on texture add, on `loaderror` and at scene shutdown, so within one scene it cannot stay stuck except in the F3 case. Phaser's `bootScene` calls `loader.reset()` between `init()` and `create()` (SceneManager.js:498), which drops the init-started file from the loader's own lists; that is why 1.4.0 downloaded twice, and the Set fixes it. The orphaned file still finishes and still emits `loaderror` (reset keeps listeners), so both the add and the veil lift work on that path. Shutdown order is fine: the loader's own shutdown runs first and removes its listeners; the later `off` calls are no-ops.
- **Menu prefetch eviction.** Only Game, MapSelect and the dev ViewPreview draw `bg-*` textures, and none of them is active while the Menu is (`showMeta` now returns early when the Menu was left). Nothing in use can be evicted. Worst case is churn: a save on map A plus Sandbox matches on map B reloads one background per menu visit.
- **Audio.** One handler, guarded by `unlockHandler`, so repeated `attachUnlock` calls (every non-running state change) cannot stack listeners. `applyMusic` (AudioManager.ts:319) and `setBossLayer(true)` (:282) are idempotent, so several pending `resume()` promises resolving together, or an unlock after the context recovered by itself, do not restart or double the music. Nothing in `src` suspends or closes the context on purpose, so the re-attach cannot undo a deliberate suspend.
- **simPort.** `roundBoss(round)` returns `undefined` past the authored rounds and `formatRound` already handles a round above `finalRound`, so the unclamped build-phase round is safe. The pops seed misses pops with no credited tower and a sold hero's pops; that is still better than 0 and the comment says what it counts.
- **Dead code and comments.** `roundBossName` and `BossBarFx` have no remaining users; the rewritten comments match the code (`Game.ts:384`, `:923`, `CombatFx.ts:178`).
- **Golden rules, determinism, IP.** The only sim change is a comment. No new tuning constants in logic. Game.ts only reads `state.tiers`.

## Findings (most severe first)
### F1 [minor] Holding Tab or `/` now lets the browser act on the repeats
- Where: src/game/scenes/Game.ts:783 (guard), :786-791 (`preventDefault` calls after it)
- Problem: the new `if (ev.repeat || ...) return` runs before `ev.preventDefault()` for Tab and for the path keys. The first keydown is prevented, the auto-repeat keydowns are not. In 1.4.0 every Tab keydown was prevented. Hud.ts:616 handles the same case correctly for Space.
- Why it matters: holding Tab for about half a second moves focus out of the game (to the browser's own controls), and keys stop reaching it until the player clicks. Holding `/` opens Firefox Quick Find, which the new comment at :790 says it prevents. `/` with no tower selected also opens it, since the `preventDefault` sits behind `sel !== null`. No keyboard capture is registered anywhere in `src/game`.
- Fix direction: before the guard, call `ev.preventDefault()` when `ev.key === 'Tab'` or `upgradeHotkeyPath(ev.key) !== null` and no Ctrl/Meta/Alt is held (keep browser shortcuts such as Ctrl+Tab working). Then return on repeat as now.
- Owner: sonnet

### F2 [minor] A background still loading when its scene ends is downloaded again, and the second arrival logs a console error
- Where: src/game/assets/manifest.ts:276-283 (per-scene Set, cleared at shutdown); src/game/scenes/Menu.ts:185-186 (new caller); same pattern at src/game/scenes/MapSelect.ts:200 (older)
- Problem: Phaser does not abort an in-flight file when a scene shuts down. `LoaderPlugin.shutdown` only clears its lists, and the file later runs `nextFile` → `fileProcessComplete` → `addToCache`, adding the texture globally. `loads.clear()` forgets a download that is still running. If the player taps Continue before the Menu prefetch lands, Game finds no texture and an empty Set, and requests the same key again. Whichever copy lands second hits `TextureManager.checkKey` and logs `console.error('Texture key already in use: ...')`.
- Why it matters: the map still shows, so players see nothing wrong. But the prefetch then costs a second download on a cold cache (the case it was added for), the CHANGELOG line "each map background downloads once" is only true inside one scene, and e2e specs that fail on console errors and tap Continue early can flake. The Continue button and the prefetch start in the same call, so the window is the whole download time. A related effect: a prefetch that lands after the player has moved to another map stays resident as a second 4.6 MB background until the next `loadBackground` call; that is bounded, not a leak.
- Fix direction: track in-flight keys per texture manager (game-wide), not per scene, and drop a key only on add or on error. A scene that finds the key in flight just listens for the add. Because the first scene's loader has lost its listeners by then, the waiting scene needs its own fallback for a failed orphan (for example, re-request once if the key is no longer in flight and the texture is still missing). Add a unit test with two fake scenes sharing one texture manager.
- Owner: opus

### F3 [minor] The veil is only lifted for a failed request, not for a response that cannot be decoded
- Where: src/game/assets/manifest.ts:271-275; src/game/scenes/Game.ts:873-878
- Problem: `loaderror` is emitted from `LoaderPlugin.nextFile` only when the XHR fails. When the request returns 200 but the image does not decode, `ImageFile.onProcess` calls `File.onProcessError`, which goes straight to `fileProcessComplete` with no `loaderror`. `onError` never runs, the "Loading map" veil stays and keeps swallowing presses, and the key stays in the Set for the rest of the scene.
- Why it matters: this is the same dead end the fix is meant to remove, for a rarer cause (a truncated file, or an HTML fallback page served with 200 by a host or service worker).
- Fix direction: also treat the loader's `complete` event as a failure when the texture for `key` still does not exist (delete the key, call `onError`). `complete` fires on the orphaned init-started file too, because `fileProcessComplete` calls `loadComplete` when the lists are empty.
- Owner: opus

### F4 [minor] BACKLOG item 27 is false
- Where: docs/BACKLOG.md, section 5, item 27
- Problem: it says Boss Rush lives on a hidden difficulty because a Challenge can't set its own rounds or start cash. Since P5-58 a Challenge can (`ChallengeDef.roundSet` / `startCash` / `finalRound`, src/data/schemas.ts:1387-1388), and Boss Rush runs on Medium with those overrides (src/data/modes/bossRush.ts:20-27, src/data/challenges.ts:113-116). There is no `boss-rush` difficulty; the entry in src/data/difficulties.ts:186 is the mode-medal table.
- Why it matters: the backlog is the list Colin picks work from; this item asks for work that is already done.
- Fix direction: delete item 27 and renumber. The claims I could check against code are true (items 1, 8, 9, 10, 11, 13, 22, 24, 25, 28, 29). Not verified here: the balance claims (2, 3), item 21's 1.1 MB, item 26's count, and the "found fine" lines for six matches and `npm audit`.
- Owner: sonnet

### F5 [minor] Three of the changes have no test
- Where: tests/game/r141-port.test.ts:86-88; src/game/scenes/Game.ts:783; src/game/ui/hud/Hud.ts:615-618; src/game/scenes/Menu.ts:144, :174, :185
- Problem: the hotkey test only checks the `, . /` to path mapping. Nothing covers the repeat and modifier guards, the Menu prefetch, the Menu early return or the `storageLine` reset. tests/e2e/r141-next-match.spec.ts does prove the frozen-match fix (it fails on 1.4.0), but it calls `settingsPanel.opts.onQuit()` directly and only collects `pageerror`, not console errors.
- Why it matters: F1 slipped through for this reason, and F2 would show up as a console error the spec does not collect.
- Fix direction: with the F1 fix, add an e2e step that dispatches a `keydown` with `repeat: true` for `,` and for Tab and expects no second purchase and `defaultPrevented === true`. With the F2 fix, add the two-scene unit test named there. Collect console errors in the r141 spec like the other specs do.
- Owner: sonnet

## Delta 1 — 2026-12-22
Verdict: PASS WITH FIXES
Summary: F1, F2, F4 and F5 are closed. The F3 fix does not reach the Game scene, which is the one place it was for: one finding (D1) is still open.

Scope: `git diff a631ad8..f35f0f6`. Read only; I did not run `npm run check` or the e2e (the engineer reports exit 0 and 8 desktop e2e passed).

- F1 closed. `preventDefault` for Tab and the path keys runs before the repeat return, after the modifier return (Game.ts:783-787). `/` with no tower selected is covered too. The new e2e checks repeat, Tab and Ctrl+Tab.
- F2 closed by removal. The Menu prefetch is gone (Menu.ts), the CHANGELOG line now says "a match downloads its map background once", and the Map Select case is BACKLOG item 27. That item is accurate.
- F4 closed. The Boss Rush claim is gone.
- F5 closed as far as it applies. The Menu early return and `storageLine` reset remain untested; accepted, both are three-line guards.
- No early `complete`: `loadBackground` is the only loader use in Game and Map Select, and on success the texture is added (and the key leaves the Set) before `complete` fires.

### D1 [minor] The `complete` fallback only tells the first caller, and Game's veil belongs to the second
- Where: src/game/assets/manifest.ts:276-278 (`onComplete`), :270-274 (`onFail`); callers src/game/scenes/Game.ts:245 (init, no `onError`) and :879 (`lazyBackground`, `lift`)
- Problem: every `loadBackground` call registers its own `onComplete`, and each one is gated on the shared Set: `if (loads.has(key) && ...) onFail({ key })`. Listeners run in registration order. The first caller's `onComplete` passes the gate, and its `onFail` deletes the key. The second caller's `onComplete` then sees `loads.has(key) === false` and does nothing. In Game the first caller is `init()` with no `onError`, and the second is `lazyBackground` with `lift`, so on an undecodable response the veil still stays. The `loaderror` path is not affected, because `onFail` checks only the file key.
- Why it matters: F3 is unfixed in the only scene that shows a veil. The new unit case hides it: both of its callers pass `onError`, and it asserts `toBeGreaterThan(0)`, which the first caller alone satisfies.
- Fix direction: do not gate on the shared Set. Give each call its own `settled` flag, set in `onAdd` and `onFail`, and let `onComplete` call `onFail` when `!settled && !scene.textures.exists(key)`. In the test, make the first caller pass no `onError` (as Game does) and expect the second caller's `onError` exactly once.
- Owner: opus

## Delta 2 — 2026-12-22
Verdict: PASS
Summary: D1 is closed. No findings.

Scope: `git diff f35f0f6..HEAD` (b5f8fd8). Read only; I did not run `npm run check` or the e2e (the engineer reports exit 0 with 3,489 tests and 9 desktop e2e passed).

- D1 closed. Each `loadBackground` call has its own `settled` flag, set on add and on failure, and `onComplete` no longer looks at the shared Set (src/game/assets/manifest.ts:260-281). Every caller hears about a failed load once, whether it ends in `loaderror` or in a `complete` with no texture, and a later `complete` cannot report a second time.
- The tests now prove it. The unit case uses a first caller with no `onError`, as `Game.init` does, and expects exactly one `onError` on the second across two `complete` events. The e2e covers both causes in the real scene (HTML served with 200, and an aborted request) and waits for the `bg-veil` object to go.
- Removing the Set gate adds no false failure: on success the texture exists before `complete` fires, and in Map Select a second pick is still in the loader's lists when the first lands, so `complete` waits for both.
