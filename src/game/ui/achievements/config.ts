/** Achievements list layout on the Stats screen (logical 1600x900). Presentation only. */
export const ACH_UI = {
  panel: { x: 50, y: 110, w: 1500, h: 670 },
  /** Two columns of rows; 12 per page. */
  cols: 2,
  rowsPerPage: 6,
  firstY: 150,
  rowH: 100,
  colGap: 24,
  pad: 24,
  bar: { h: 18 },
  /** Bottom-row buttons (all >= 44 px tall). */
  toggleBtn: { x: 320, y: 806, w: 360, h: 76 },
  prevBtn: { x: 1150, y: 806, w: 180, h: 76 },
  nextBtn: { x: 1370, y: 806, w: 180, h: 76 },
} as const;

export const ACH_PAGE_SIZE = ACH_UI.cols * ACH_UI.rowsPerPage;
