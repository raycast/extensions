import { WIDGET_MAX_PAGES, WIDGET_PAGE_SIZE } from "@src/lib/widgets/constants";

/**
 * Bounded cursor pagination for widgets. No Raycast imports here, so this module is unit tested.
 */

export type ListPage<T> = { data: T[]; has_more: boolean };

export type CappedList<T> = {
  items: T[];
  /** True when Stripe has more items than were read: counts and sums are lower bounds ("300+"). */
  truncated: boolean;
};

/**
 * Reads up to `maxPages` pages of `pageSize` items. `fetchPage` gets the `limit` and the id to start after (none for
 * the first page) and returns Stripe's list response, e.g.
 * `(params) => stripe.charges.list({ ...params, created: { gte } })`.
 */
export const listCapped = async <T extends { id: string }>(
  fetchPage: (params: { limit: number; starting_after?: string }) => Promise<ListPage<T>>,
  { maxPages = WIDGET_MAX_PAGES, pageSize = WIDGET_PAGE_SIZE }: { maxPages?: number; pageSize?: number } = {},
): Promise<CappedList<T>> => {
  const items: T[] = [];
  let startingAfter: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const result = await fetchPage(
      startingAfter ? { limit: pageSize, starting_after: startingAfter } : { limit: pageSize },
    );
    items.push(...result.data);
    const last = result.data.at(-1);
    if (!result.has_more || !last) return { items, truncated: false };
    startingAfter = last.id;
  }
  return { items, truncated: true };
};

/** A count for a stat: "42", or "300+" when the list was truncated. */
export const formatCount = (count: number, truncated: boolean): string =>
  `${count.toLocaleString()}${truncated ? "+" : ""}`;
