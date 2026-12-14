import { NoteboxdApiError, searchFragrances, type FragranceCard } from './api';

export function toolError(err: unknown): { error: string } {
  if (err instanceof NoteboxdApiError && (err.status === 401 || err.status === 403)) {
    return {
      error:
        'Not signed in to Noteboxd, or the saved API key was rejected. Ask the user to run any Noteboxd command in Raycast to sign in, or check the API key in extension preferences.',
    };
  }
  const message = err instanceof Error ? err.message : 'Unknown error';
  if (/not signed in/i.test(message)) {
    return {
      error:
        'Not signed in to Noteboxd. Ask the user to run any Noteboxd command in Raycast to sign in first.',
    };
  }
  return { error: message };
}

export function summarizeFragrance(f: FragranceCard) {
  return {
    id: f.id,
    name: f.name,
    brand: f.brand.name,
    concentration: f.concentration,
    launchYear: f.launchYear,
    communityScore: f.communityScore,
    ratingCount: f.ratingCount,
    family: f.familyPrimary,
    topNotes: f.topNotes.map((n) => n.name),
    accords: f.accords,
    url: f.url,
    inCabinet: f.viewerState?.cabinetStatus ?? null,
    wishlisted: f.viewerState?.wishlisted ?? false,
    wornToday: f.viewerState?.wornToday ?? false,
  };
}

export async function resolveFragrance(input: {
  fragranceId?: string;
  fragranceName?: string;
}): Promise<{ id: string; name: string; brand: string } | { error: string }> {
  if (input.fragranceId?.trim()) {
    return { id: input.fragranceId.trim(), name: input.fragranceName?.trim() || 'Selected fragrance', brand: '' };
  }
  const name = input.fragranceName?.trim();
  if (!name) return { error: 'Provide a fragrance name or a fragrance id from search-fragrances.' };
  const { results } = await searchFragrances(name, 5);
  if (results.length === 0) return { error: `No fragrance found matching "${name}".` };
  const top = results[0];
  return { id: top.id, name: top.name, brand: top.brand.name };
}
