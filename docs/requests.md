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

### Orbital Strike runtime (Drone Bay B4)
- Date: 2026-11-27
- Requester: P2-20
- Request: the `strike` ability effect with point-targeted `useAbility` (P2-01 ability runtime). `src/data/towers/drone.ts` already carries the Orbital Strike ability data; `useAbility` returns `notImplemented` until then. Also: no `drone-gunship` / `drone-scout` visual keys exist in the manifest; the drone craft uses `tower-drone-craft` for all tiers.
- Why: B4 ability is inert until the runtime lands.
- Status: open
## 2026-11-27 · P2-21 · simPort shop test hard-codes a one-tower roster
- **Request:** `tests/game/simPort.test.ts` ("starts from content", line ~54) does `expect(vm.shop).toEqual([pulse-turret])` against `standardContent`. Registering any Wave 2.1 tower in `standard.ts` breaks it (Ore Extractor added a second shop entry, hotkey 2). Change it to `toMatchObject`/`vm.shop[0]` or filter to `pulse-turret` (Orchestrator, at merge, since every tower builder hits it).
- **Why:** outside P2-21's owned paths, so left unedited; `npm run check` is red on this one test until then.
- **Status:** open
