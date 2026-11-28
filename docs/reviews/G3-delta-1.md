# Review G3-delta-1 — 2026-11-27
Verdict: PASS
Summary: F1 to F5 are closed and F6 is closed except the "Replace your saved match?" confirm, which is already carded as a follow-up. The storage reconciliation, the mid-round Nonstop save and the single-transaction award hold up under code reading, the new tests and three probes of my own (`npm run check` re-run on ed4bd37: 104 files, 1602 tests green). Four minor items remain; none blocks the merge, and none changes a contract or a persisted format.

## Status of the G3 findings
- F1 closed. `KvStore.read` is three-state; a failed profile read gives a placeholder session that is never written to the primary or the mirror; the read is retried before every write and merged on recovery. The mirror uses the localStorage tier's keys, so a boot on the fallback is found and the newer `updatedAt` wins on the next IndexedDB boot. Failed writes stay dirty and raise a notice; the memory backend is announced. See N2 and N4 for the residue.
- F2 closed with the real fix. Chained Nonstop round ends are saved mid-round; the restored world equals the uninterrupted one tick for tick (tests/game/g3-nonstop-resume.test.ts, second test, compares against the live world, not restore against restore). See N1.
- F3 closed. `hero` is typed in `MetaWorldInputs` and the zod shape, `heroId` / `drops` are in `MatchSaveConfig`, `checkMatchSave` returns the parsed value, `LoadoutInputs` is gone.
- F4 closed. The award's profile commit and match clear go out in one `setMany` (one IndexedDB transaction, profile first on localStorage); `paidAwards` tokens stop a replayed final round paying twice. Merge generosity is documented in docs/PLAYTEST.md as decided.
- F5 closed. Hero card is a full-width row, grid rows shrink to 178 px with ten cards, the name wraps, the hero footprint is used for the tap pick (docs/screens/p3-33-shop-pill-pixel7.png).
- F6 closed except the new-match confirm (N3). Schema move, comment reword, `musicMode()` plus the boss assertion, and the Menu workaround removal are done.

## Findings (most severe first)

### N1 [minor] Continue on a Nonstop save drops the player into a running round, and no browser test covers it
- Where: src/game/scenes/Game.ts:336 (pause conditions), src/meta/session.ts:1-14 and 151-155, src/meta/matchSave.ts:2-3
- Problem: a Nonstop save restores into phase `round` with units on the lanes, and the scene starts ticking at the saved speed as soon as it loads. Every earlier resume landed in the build phase, so this path is new and only unit-tested. The header comments of session.ts and matchSave.ts and the `saveNow` doc still say only build-phase states are saved.
- Why it matters: a player tapping Continue on a phone loses lives before the screen is readable, possibly at 3x speed.
- Fix direction: when the restored world's phase is `round`, open the scene paused (the existing pause panel, or a "Tap to resume" overlay). Add one e2e: Nonstop, play two rounds, reload, Continue, assert units are drawn and the sim is paused. Update the three comments.
- Owner: sonnet

### N2 [minor] Earnings made during a read-failed session are mostly dropped when the read recovers
- Where: src/meta/service.ts:391-394 (`retryUnread`), src/meta/service.ts:72-73 (`STORAGE_NOTICE.readFailed`)
- Problem: recovery uses `mergeProfiles`, which takes the higher value per field, not a sum. Probe (not committed): stored profile 5000 XP / 400 shards, the read fails at boot, the placeholder session earns 600 XP and 135 shards, the read then succeeds: the result is 5000 / 400. Medals, unlocks and tower XP maxima survive; XP and shards from that session do not. The comment says "Nothing of this session or of the store is lost" and the notice says only that the save will not be overwritten.
- Why it matters: the stored profile is safe, which was the point of F1, but the comment and the player-facing text promise more than the code does.
- Fix direction: either keep the placeholder's base values and add the session's gains (XP, shards, stats) onto the stored profile on recovery, or accept it, correct the comment and change the notice to say that progress from this session may not be kept.
- Owner: opus

### N3 [minor] F6 leftovers: the new-match confirm, two stale request statuses, one more inspiration-game comment
- Where: src/game/scenes/MapSelect.ts:97, docs/requests.md:83 and 96, src/sim/world.ts:1883
- Problem: Start still replaces a saved match without asking; the TODO says `meta.hasSavedMatch()` does not exist yet, and it now does. Two request entries say the schema move and the typed hero pick are "still open (Opus)"; both landed in 79a97e5. A sim comment reads "the BTD5 model" (there since G2a, same class as the schemas.ts comment fixed here).
- Why it matters: the confirm is the one remaining avoidable way to lose a long match; the rest is bookkeeping and golden rule 6.
- Fix direction: do the already planned Sonnet card (confirm, persistent `storageWarning` line, "Rewards already received"), mark both requests done, and reword the world.ts comment (comment-only, but world.ts is an Opus file).
- Owner: sonnet

### N4 [minor] A failed write is retried only when the next write happens
- Where: src/meta/service.ts:366-369 (`retryStorage`, no caller in src/game), src/meta/service.ts:452-456
- Problem: after a failed write the value stays dirty until another `commit` or `saveMatch` schedules a write. A match-end award that fails to write is not retried while the player sits on the menu. Probe (not committed): with IndexedDB writes failing at the win, the mirror held the paid profile, the next boot took it, the stale save replayed as `alreadyPaid` with no second payment. So the mirror covers the IndexedDB case; on the localStorage tier there is no second copy. Also, an IndexedDB store that is gone tries two reopens per operation (up to 4 s each time).
- Why it matters: small window, but the retry hook is already written and unused.
- Fix direction: call `meta.retryStorage()` from Menu `create` and from the `visibilitychange` handler when `storageWarning` is set; fold it into the `storageWarning` Sonnet card. In `withRetry`, skip the second reopen when the first one just failed.
- Owner: sonnet

## Checked, no finding
- Reconciliation: primary wins ties; a newer mirror wins and is written back; an older mirror never overrides; a primary read error with a valid mirror plays on the mirror and holds the primary back until it reads, then merges; a placeholder is never written to either copy. A match left on the fallback moves to IndexedDB and its copy is deleted only after that write lands.
- F4 ordering: `award` calls `commit`, `consumeDrops` and `clearMatch` synchronously, so the queued write sees both keys dirty, including when the final round's autosave was queued in the same tick. Tokens union on merge and are capped at 16.
- Additivity: all new persisted fields are optional (`paidAwards`, `matchId`, `heroId`, `drops`, `inputs.hero`); no version bump is needed; pre-G3 saves fall back correctly. The parsed save keeps every field the game reads (`Unlocks` has exactly the three fields in the zod shape; the snapshot passes through whole). `KvStore.read` / `setMany` are new required members of an interface with no implementers outside src/meta and tests. No src/sim file is in the delta.
- Mid-round save cost: a Nonstop run to round 40 produced at most a 7.3 kB snapshot with 114 live units, serialized in under 1 ms. No frame hitch.
- `SettingsSchema` replaces the hand-written sanitizer with the same behaviour (tested); `newMatchId` uses `Math.random` in src/meta, which golden rule 1 allows.

## Not verified
- e2e was not re-run by me; 33 passed / 1 skipped is the Orchestrator's result. No WebKit, Firefox or device run. Real Safari storage failures are still covered only by fake-indexeddb and injected stores.
- IndexedDB reads and writes have no timeout (only `open` does). A request that never fires a callback would hang `MetaService.open`; unchanged from before this delta.
