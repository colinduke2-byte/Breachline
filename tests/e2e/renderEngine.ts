/**
 * G7 CI: which e2e projects may run on Phaser's Canvas renderer instead of WebGL.
 *
 * Firefox blocklists software WebGL (llvmpipe) on Linux, and a CI runner has no GPU, so Phaser's
 * `AUTO` falls back to Canvas there. The game must still run (no post stack, no errors); tests
 * that measure WebGL-only behaviour (post stack, Auto's software-GL drop) assert that fallback on
 * these projects instead. Chromium and WebKit always get WebGL (SwiftShader / software GL), so a
 * Canvas fallback there is a failure.
 *
 *   const g = await page.evaluate(() => window.__breachlineTest.graphics());
 *   if (!canvasFallbackAllowed(testInfo.project.name)) expect(g.webgl).toBe(true);
 */
export function canvasFallbackAllowed(projectName: string): boolean {
  return projectName.includes('firefox');
}
