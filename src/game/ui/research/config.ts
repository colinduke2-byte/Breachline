/** Presentation constants for the research scene (logical 1600x900). Not balance data. */
export const RESEARCH_UI = {
  header: { y: 20, h: 72 },
  backBtn: { x: 30, y: 20, w: 190, h: 72 },
  resetBtn: { x: 1370, y: 20, w: 200, h: 72 },
  /** Branch columns. */
  columns: { x: 40, pitch: 262, headerY: 140 },
  /** Node grid: row y = firstRowY + row * rowPitch; a pair of siblings sits +-pairDx. */
  firstRowY: 300,
  rowPitch: 150,
  pairDx: 70,
  nodeSize: 76,
  labelWidth: 116,
  labelFont: 22,
  /** Detail ("tooltip") panel on the right. */
  detail: { x: 1120, y: 130, w: 450, h: 730 },
  buyBtn: { h: 76 },
  minTouch: 44,
} as const;

/** Branch order, labels and accent colors (matches the `research-<branch>` icons). */
export const BRANCHES = [
  { id: 'kinetic', label: 'Kinetic', color: 0xff9a3c, text: '#ffb15c' },
  { id: 'ordnance', label: 'Ordnance', color: 0xff5d5d, text: '#ff6b6b' },
  { id: 'tech', label: 'Tech', color: 0x4fd6ff, text: '#7fe6ff' },
  { id: 'logistics', label: 'Logistics', color: 0x3ddc84, text: '#4dff88' },
] as const;
export type BranchId = (typeof BRANCHES)[number]['id'];
