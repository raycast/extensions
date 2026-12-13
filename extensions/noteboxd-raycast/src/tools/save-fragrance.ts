import type { Tool } from '@raycast/api';
import { saveFragrance } from '../lib/api';
import { resolveFragrance, toolError } from '../lib/tool-helpers';

type Input = {
  /** Fragrance name to save, e.g. "Aventus by Creed". Use this or fragranceId. */
  fragranceName?: string;
  /** Fragrance id from search-fragrances. Preferred when known. */
  fragranceId?: string;
  /** Where to save: cabinet (owned) or wishlist. */
  target: 'cabinet' | 'wishlist';
  /** Cabinet status when target is cabinet: CURRENT, TRIED, or FINISHED. Defaults to CURRENT. */
  status?: 'CURRENT' | 'TRIED' | 'FINISHED';
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const resolved = await resolveFragrance(input).catch(() => null);
  const label =
    resolved && !('error' in resolved)
      ? `${resolved.name}${resolved.brand ? ` by ${resolved.brand}` : ''}`
      : (input.fragranceName ?? input.fragranceId ?? 'this fragrance');
  const where = input.target === 'wishlist' ? 'Wishlist' : `Cabinet (${input.status ?? 'CURRENT'})`;
  return { message: `Save ${label} to your Noteboxd ${where}?` };
};

/** Save a fragrance to the user's Noteboxd Cabinet or Wishlist. Asks the user to confirm first. */
export default async function tool(input: Input) {
  try {
    const resolved = await resolveFragrance(input);
    if ('error' in resolved) return resolved;
    if (input.target === 'wishlist') {
      await saveFragrance({ target: 'wishlist', fragranceId: resolved.id });
    } else {
      await saveFragrance({
        target: 'cabinet',
        fragranceId: resolved.id,
        status: input.status ?? 'CURRENT',
      });
    }
    return {
      ok: true,
      saved: { id: resolved.id, name: resolved.name, brand: resolved.brand },
      target: input.target,
      status: input.target === 'cabinet' ? (input.status ?? 'CURRENT') : null,
    };
  } catch (err) {
    return toolError(err);
  }
}
