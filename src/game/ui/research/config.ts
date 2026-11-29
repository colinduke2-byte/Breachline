/** Presentation constants for the research scene (logical 1600x900). Not balance data. */
export const RESEARCH_UI = {
  header: { y: 20, h: 72 },
  backBtn: { x: 30, y: 20, w: 190, h: 72 },
  /** The Respec button (kept under its P3-21 name). */
  resetBtn: { x: 1370, y: 20, w: 200, h: 72 },
  /** Branch tabs: tab i sits at x + i * pitch. */
  tabs: { x: 40, y: 108, pitch: 211, w: 206, h: 64 },
  /** The pannable tree viewport (content is clipped to it and scrolls vertically). */
  viewport: { x: 40, y: 186, w: 1050, h: 694 },
  /** Node grid inside the viewport content: row y = firstRowY + row * rowPitch. */
  firstRowY: 70,
  rowPitch: 150,
  /** Siblings in a row sit 2 * pairDx apart, centred on the viewport. */
  pairDx: 95,
  nodeSize: 76,
  labelWidth: 150,
  labelFont: 22,
  /** Free space under the last row so its label can scroll fully into view. */
  bottomPad: 120,
  /** A pointer that moves more than this many px while down pans instead of selecting. */
  dragThreshold: 10,
  wheelStep: 1,
  /** Detail ("tooltip") panel on the right. */
  detail: { x: 1120, y: 108, w: 450, h: 772 },
  buyBtn: { h: 76 },
  minTouch: 44,
} as const;

/** Branch order, labels and accent colors (matches the `research-<branch>` icons). */
export const BRANCHES = [
  { id: 'kinetic', label: 'Kinetic', color: 0xff9a3c, text: '#ffb15c' },
  { id: 'ordnance', label: 'Ordnance', color: 0xff5d5d, text: '#ff6b6b' },
  { id: 'tech', label: 'Tech', color: 0x4fd6ff, text: '#7fe6ff' },
  { id: 'logistics', label: 'Logistics', color: 0x3ddc84, text: '#4dff88' },
  { id: 'command', label: 'Command', color: 0xc78bff, text: '#d9aaff' },
] as const;
export type BranchId = (typeof BRANCHES)[number]['id'];
