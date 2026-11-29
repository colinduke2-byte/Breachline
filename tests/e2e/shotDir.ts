/**
 * G5 F14: reviewed screenshots (`docs/screens/*.png`, tracked) are only rewritten when
 * `PW_SCREENSHOTS=1`; otherwise they go to `test-results/screens/` (git-ignored).
 */
export function shotDir(path: string): string {
  if (process.env.PW_SCREENSHOTS) return path;
  return path.replace(/^docs\/screens\//, 'test-results/screens/');
}
