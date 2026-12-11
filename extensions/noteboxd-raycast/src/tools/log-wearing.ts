import type { Tool } from '@raycast/api';
import { logWearing } from '../lib/api';
import { resolveFragrance, toolError } from '../lib/tool-helpers';

type Input = {
  /** Fragrance name to log, e.g. "Aventus by Creed". Use this or fragranceId. */
  fragranceName?: string;
  /** Fragrance id from search-fragrances or get-cabinet. Preferred when known. */
  fragranceId?: string;
  /** Optional note about today's wear. */
  note?: string;
};

export const confirmation: Tool.Confirmation<Input> = async (input) => {
  const resolved = await resolveFragrance(input).catch(() => null);
  const label =
    resolved && !('error' in resolved)
      ? `${resolved.name}${resolved.brand ? ` by ${resolved.brand}` : ''}`
      : (input.fragranceName ?? input.fragranceId ?? 'this fragrance');
  return {
    message: `Log ${label} as Wearing Today on Noteboxd?`,
    info: input.note ? [{ name: 'Note', value: input.note }] : undefined,
  };
};

/** Log a fragrance as Wearing Today (Scent of the Day) on Noteboxd. Asks the user to confirm first. */
export default async function tool(input: Input) {
  try {
    const resolved = await resolveFragrance(input);
    if ('error' in resolved) return resolved;
    await logWearing({ fragranceId: resolved.id, note: input.note?.trim() || undefined });
    return { ok: true, logged: { id: resolved.id, name: resolved.name, brand: resolved.brand } };
  } catch (err) {
    return toolError(err);
  }
}
