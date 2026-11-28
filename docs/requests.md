# Requests

Builders (and anyone who does not own the file in question) use this file to ask for contract changes, new primitives, or design decisions. Do not hack around a missing capability and do not edit files you do not own. Write a request here, leave a clearly marked `TODO(request)` in your code if you must work around it, and carry on.

The Orchestrator reads this file between tasks and either turns a request into a task card (usually for an Opus engineer, since contract changes are Opus-only), answers it, or rejects it.

## How to add a request
Append a new entry at the bottom using the format below. Never rewrite someone else's entry; only the Orchestrator changes `Status`.

Fields:
- **Date:** YYYY-MM-DD
- **Requester:** task id (e.g. `P2-07`)
- **Request:** what you need (new behavior primitive, schema field, event, design answer, ...)
- **Why:** what is blocked or what acceptance criterion needs it
- **Status:** `open` | `accepted (task <id>)` | `answered` | `rejected (reason)`

Template:

```
### <short title>
- Date: YYYY-MM-DD
- Requester: <task id>
- Request: ...
- Why: ...
- Status: open
```

## Entries

(none yet)

## 2026-11-27 · G0 F4 · Same-round sell refund
- **Request:** PLAN §1.4 says selling gives 100% in the same round it was placed. That is an infinite-cash exploit with economy abilities, and it lets you rent towers for free.
- **Default applied:** full refund only if the tower has **not fired, used an ability or generated cash** since placement, and it's still the same build phase; otherwise 70%.
- **Status:** ✅ Confirmed by the user 2026-11-27.

### Sandbox sim commands (spawn unit, skip to round)
- Date: 2026-11-27
- Requester: P2-23
- Request: two commands, valid only when `world.mode === 'sandbox'` (reject `invalidCommand` otherwise): `{ type: 'sandboxSpawn'; unitType: string; modifiers: ModifierKey[]; lane: number /* index into map lanes */ }` (spawn at the lane start, as a round would; `unitSpawned` event; same modifier validity as spawn groups) and `{ type: 'sandboxSkipToRound'; round: number }` (build phase only; sets the next round to start to `round`, recomputes freeplay scaling). Also an additive port action pair on `UiActions` or a `SandboxBackend` implementation in src/game/ui/sandbox/sandboxBackend.ts.
- Why: the Sandbox panel (spawn any unit with camo/regen/flying/fortified on a lane, skip to round N) is built and tested but runs against a stub backend (`createStubSandboxBackend`, shows "Needs a sim command"), because `world.testing` is blocked from src/game by the D6 lint guard. Infinite cash/lives already work via `rules: {infiniteCash, infiniteLives}`.
- Status: open
