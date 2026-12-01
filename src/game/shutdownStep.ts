/**
 * 1.3.1 hotfix: run one scene-shutdown step and log (don't rethrow) a failure, so the remaining
 * steps (and the scene manager's queue, i.e. the next scene) still run. Logged with
 * console.error so e2e specs, which fail on console errors, still catch the underlying bug.
 */
export function safely(label: string, fn: () => void): void {
  try {
    fn();
  } catch (err) {
    console.error(`[shutdown] ${label}`, err);
  }
}
