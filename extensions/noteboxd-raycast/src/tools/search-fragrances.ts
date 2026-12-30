import { searchFragrances } from '../lib/api';
import { summarizeFragrance, toolError } from '../lib/tool-helpers';

type Input = {
  /** Fragrance, brand, or note to search for, e.g. "Aventus", "Creed", or "vanilla". */
  query: string;
  /** Maximum results to return, 1 to 15. Defaults to 8. */
  limit?: number;
};

/** Search the Noteboxd fragrance encyclopedia by fragrance name, brand, or note. Returns ids that other tools accept. */
export default async function tool(input: Input) {
  try {
    const limit = Math.min(15, Math.max(1, input.limit ?? 8));
    const { results } = await searchFragrances(input.query, limit);
    return { count: results.length, fragrances: results.map(summarizeFragrance) };
  } catch (err) {
    return toolError(err);
  }
}
