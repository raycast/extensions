import { listSavedFragrances, type CabinetStatus } from '../lib/api';
import { toolError } from '../lib/tool-helpers';

type Input = {
  /** Which list to read: CURRENT (owned), TRIED, FINISHED, or WISHLIST. Defaults to CURRENT. */
  status?: 'CURRENT' | 'TRIED' | 'FINISHED' | 'WISHLIST';
  /** Maximum entries to return, 1 to 50. Defaults to 25. */
  limit?: number;
};

/** List fragrances in the user's Noteboxd Cabinet or Wishlist. */
export default async function tool(input: Input) {
  try {
    const status = input.status ?? 'CURRENT';
    const limit = Math.min(50, Math.max(1, input.limit ?? 25));
    const res =
      status === 'WISHLIST'
        ? await listSavedFragrances('wishlist', undefined, limit)
        : await listSavedFragrances('cabinet', status as CabinetStatus, limit);
    return {
      status,
      count: res.data.length,
      fragrances: res.data.map((row) => ({
        id: row.fragranceId,
        name: row.fragrance.name,
        brand: row.fragrance.brand.name,
        concentration: row.fragrance.concentration,
        launchYear: row.fragrance.launchYear,
        notes: row.notes ?? null,
      })),
    };
  } catch (err) {
    return toolError(err);
  }
}
