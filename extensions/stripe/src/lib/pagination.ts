/**
 * Cursor pagination helpers for Stripe list endpoints, shaped for Raycast's `useCachedPromise` pagination.
 * No Raycast imports here, so this module is unit tested.
 */

/** Items requested per page. Stripe's default is 10; never treat one page as "everything". */
export const STRIPE_PAGE_SIZE = 25;

export type StripeListParams = { limit: number; starting_after?: string };

/** One page in the shape `useCachedPromise` expects from a paginated function. */
export type CursorPage<T> = { data: T[]; hasMore: boolean; cursor?: string };

/** Builds `list()` params for the page after `cursor` (the last item id of the previous page), if any. */
export const buildListParams = (cursor: unknown, limit: number = STRIPE_PAGE_SIZE): StripeListParams =>
  typeof cursor === "string" && cursor.length > 0 ? { limit, starting_after: cursor } : { limit };

/** Converts a Stripe list response to a page whose cursor is the id of its last item. */
export const toCursorPage = <T extends { id: string }>(list: { data: T[]; has_more: boolean }): CursorPage<T> => {
  const last = list.data.at(-1);
  return { data: list.data, hasMore: list.has_more && last !== undefined, cursor: last?.id };
};
