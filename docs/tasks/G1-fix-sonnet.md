# G1-fix-sonnet: G1 finding F1
- **Tier:** sonnet-builder · **Owns:** tests/e2e/**, playwright.config.ts

Fix F1 per docs/reviews/G1.md: derive touch vs mouse flow from `testInfo.project.use.hasTouch` (not the project name). Run locally with `PW_CHANNEL=chrome` for desktop-chromium and pixel-7-landscape. iPhone/WebKit can't run here; the Orchestrator verifies those on GitHub CI after the push. Make the iPhone path as robust as possible: wait for game-ready hooks rather than timeouts. `npm run check` green. Commit on `g1/sonnet`.
