/**
 * P8-01: the chip hover / tap hook. The HUD's buff chips (P8-02) call `highlightSource(id)` on
 * hover or tap and `highlightSource(null)` when the pointer leaves; `BuffOverlay` reads
 * `highlightedSource()` every frame and pulses that tower's outline (steady with Reduce motion).
 * Research / global sources (id -1) highlight nothing. Pure module state, no Phaser.
 */
let current: number | null = null;

/** Pulse the outline of the source tower / hero `id`, or clear the highlight (`null`). */
export function highlightSource(id: number | null): void {
  current = id === null || id < 0 ? null : id;
}

/** The highlighted source id, or null. */
export function highlightedSource(): number | null {
  return current;
}
