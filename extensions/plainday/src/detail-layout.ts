/**
 * The tallest the month grid may be when the detail pane also shows metadata (the day's events).
 *
 * Raycast 2.5.2 gives a detail that has metadata a markdown box of a fixed height: 216 pt (its
 * `details__preview` rule), padded 16 pt at the top and bottom, with 8 pt of margin under an image.
 * Content taller than that scrolls, and Raycast then fades the box's bottom 72 pt, which is what
 * faded the grid's last row (RAY-27). Raycast's larger interface sizes only make the box taller.
 * 4 pt are left spare so rounding can't tip it over.
 */
export const GRID_MAX_HEIGHT_WITH_METADATA = 216 - 16 * 2 - 8 - 4;

/**
 * The detail pane is 465 pt wide (`master-detail-layout__detail[data-size=large]`), and both the
 * markdown and the metadata rows are inset 16 pt on each side, so a 433 pt grid lines up with them.
 */
export const DETAIL_CONTENT_WIDTH = 465 - 16 * 2;

/**
 * Grid geometry in points; MUST match `renderMonth` in swift/Sources/CalendarHelper/MonthGrid.swift. The grid
 * always shows six weeks, so every month is the same size, and leaves out the month title (the
 * date row under it names the month) to keep full-size numbers in the height it has.
 */
export const GRID_GEOMETRY = {
  weekColW: 18,
  cellW: (DETAIL_CONTENT_WIDTH - 18) / 7,
  headerH: 14,
  cellH: 26,
  bottomPad: 2,
} as const;

/** Weeks the grid always shows, padded with the next month's days. */
export const GRID_WEEKS = 6;

export interface GridSize {
  width: number;
  height: number;
}

export function gridSize(): GridSize {
  const g = GRID_GEOMETRY;
  return { width: g.weekColW + g.cellW * 7, height: g.headerH + g.cellH * GRID_WEEKS + g.bottomPad };
}
