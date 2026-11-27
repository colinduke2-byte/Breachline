# Carry-over from G0 delta 1 (must be closed before the G1 freeze)
Source: docs/reviews/G0-delta-1.md

- **Phase 1 Opus card must include:**
  - D1: the world applies damage/pierce buffs at the ctx boundary
  - D2: prefix-based same-path discard
  - D3: rate buffs use cooldown -= dt*factor, clamped, plus a total-order tie-break
  - D4: `ctx.inRound`, idle cooldown clamp, and modules declaring the signals they handle
  - D6: make `World.rng` private
- **Small Sonnet card:**
  - D5: Math allow-list, ban `**`, extend to src/data
  - D6: no-restricted-imports of @sim/testing from game/meta/audio, plus a fixture test
- **User:** confirm the F4 refund rule (docs/requests.md)
- **G1** re-checks D1–D6 before freezing contracts.
- HUD polish (Phase 2 UI): upgrade cards cramped at 22px two-column; damage-type icon placeholder; Support Drops row needs a port field (Phase 3).
- HUD polish (Phase 2 UI): upgrade cards cramped at 22px two-column; damage-type icon placeholder; Support Drops row needs a port field (Phase 3).
- Balance (Phase 4): rounds 1–10 are very easy (3 plain Pulses: zero leaks, $1676 banked by r10). Tighten toward BTD5 feel.
