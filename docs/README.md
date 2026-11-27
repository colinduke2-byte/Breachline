# Breachline docs

## Index
- `../PLAN.md`: full design and phased build plan (team and work loop in section 3)
- `../CLAUDE.md`: golden rules, commands, conventions
- `tasks/`: one task card per unit of work (`P0-01.md`, ...)
- `templates/task-card.md`: template for new task cards
- `templates/review.md`: Fable review output format
- `reviews/`: gate and delta reviews written by `fable-reviewer`
- `requests.md`: contract-change requests and design questions from builders
- `CHANGELOG-agents.md`: append-only log; every finished task adds a 3-5 line summary

## Work loop (PLAN.md section 3.2)
1. **Task card:** the Orchestrator writes `docs/tasks/<id>.md` (goal, owned dirs, testable acceptance criteria, tier, dependencies).
2. **Build:** the assigned worker implements it in its own worktree, adds tests, runs `npm run check` until green, and appends to the changelog.
3. **Merge:** the Orchestrator merges finished worktrees into `wave/<n>` and runs full checks plus e2e.
4. **Gate review:** Fable reviews the whole wave diff plus its task cards in one pass and writes `docs/reviews/<gate>.md` (PASS / PASS WITH FIXES / BLOCK, findings with owner opus or sonnet).
5. **Fix:** the Orchestrator turns findings into task cards for the named tier.
6. **Delta review:** Fable re-checks only the fixed findings. On pass, `wave/<n>` merges to `main` and is tagged.

Escalation: a Sonnet builder failing the same criterion twice goes to Opus; Opus stuck twice goes to Fable for diagnosis, then back to Opus to fix.
