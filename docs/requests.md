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
