/** Pure slider math for the settings panel (no Phaser). */
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Pointer x → value in 0..1, snapped to `step` (0 = continuous). */
export function sliderValueFromX(x: number, trackX: number, trackW: number, step: number): number {
  const raw = clamp01((x - trackX) / trackW);
  if (step <= 0) return raw;
  return clamp01(Math.round(raw / step) * step);
}

/** Value → handle x. */
export function sliderXFromValue(value: number, trackX: number, trackW: number): number {
  return trackX + clamp01(value) * trackW;
}

export function formatVolume(v: number): string {
  return `${Math.round(clamp01(v) * 100)}%`;
}
