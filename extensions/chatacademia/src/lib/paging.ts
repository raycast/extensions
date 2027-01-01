// Result paging: remembers the offsets the user came from, so "Previous
// Results" returns to exactly the page they left, whatever its size.
export type Pager = { offset: number; history: number[] };

export const MAX_OFFSET = 100;
export const FIRST_PAGE: Pager = { offset: 0, history: [] };

export function nextPage(pager: Pager, pageSize: number): Pager {
  const offset = Math.min(pager.offset + pageSize, MAX_OFFSET);
  if (pageSize <= 0 || offset === pager.offset) return pager;
  return { offset, history: [...pager.history, pager.offset] };
}

export function previousPage(pager: Pager): Pager {
  if (pager.history.length === 0) return FIRST_PAGE;
  return { offset: pager.history[pager.history.length - 1], history: pager.history.slice(0, -1) };
}
