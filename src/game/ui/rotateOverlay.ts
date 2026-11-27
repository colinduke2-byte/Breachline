/**
 * "Rotate your device" overlay for portrait orientation (PLAN §2.5). The game is landscape only.
 * Shows the DOM overlay and notifies subscribers (the Game scene pauses the sim while portrait).
 */
type Listener = (portrait: boolean) => void;

const query = (): MediaQueryList => window.matchMedia('(orientation: portrait)');

export function isPortrait(): boolean {
  return query().matches;
}

export function installRotateOverlay(onChange?: Listener): () => void {
  const el = document.getElementById('rotate-overlay');
  const mq = query();
  const apply = (): void => {
    el?.classList.toggle('visible', mq.matches);
    onChange?.(mq.matches);
  };
  apply();
  mq.addEventListener('change', apply);
  return () => mq.removeEventListener('change', apply);
}
