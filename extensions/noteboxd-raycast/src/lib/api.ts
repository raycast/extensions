import { authorizeNoteboxd } from './auth';

export type CabinetStatus = 'CURRENT' | 'TRIED' | 'FINISHED';

export interface ViewerState {
  cabinetStatus: CabinetStatus | null;
  wishlisted: boolean;
  liked: boolean;
  wornToday: boolean;
  collectionIds: string[];
}

export interface FragranceCard {
  id: string;
  name: string;
  slug: string;
  url: string;
  brand: { name: string; slug: string };
  concentration: string | null;
  launchYear: number | null;
  imageUrl: string | null;
  familyPrimary: string | null;
  communityScore: number | null;
  ratingCount: number;
  cabinetCount: number;
  wishlistCount: number;
  topNotes: Array<{ name: string; hexColor: string | null; family: string | null }>;
  accords: string[];
  viewerState?: ViewerState | null;
}

export interface ExtensionCollection {
  id: string;
  title: string;
  isPublic: boolean;
  itemCount: number;
}

export interface ExtensionMe {
  user: {
    id: string;
    username: string;
    displayName: string | null;
    avatarUrl: string | null;
    isPro: boolean;
  };
  collections: ExtensionCollection[];
}

export interface SavedEntryRow {
  id: string;
  fragranceId: string;
  status?: CabinetStatus;
  notes?: string | null;
  createdAt: string;
  fragrance: {
    id: string;
    name: string;
    slug: string;
    imageUrl: string | null;
    concentration: string | null;
    launchYear: number | null;
    brand: { name: string; slug: string };
  };
}

export interface WearingResponse {
  today: Array<{
    id: string;
    fragranceId: string;
    note: string | null;
    createdAt: string;
    fragrance: {
      id: string;
      name: string;
      slug: string;
      imageUrl: string | null;
      brand: { name: string };
    };
  }>;
  recent: Array<{
    id: string;
    fragranceId: string;
    createdAt: string;
    fragrance: {
      id: string;
      name: string;
      slug: string;
      imageUrl: string | null;
      brand: { name: string };
    };
  }>;
  cabinetPicks: Array<{
    id: string;
    name: string;
    slug: string;
    imageUrl: string | null;
    concentration: string | null;
    brand: { name: string };
  }>;
}

export class NoteboxdApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'NoteboxdApiError';
  }
}

async function apiRequest<T>(
  path: string,
  init: { method?: string; body?: unknown; interactive?: boolean } = {},
): Promise<T> {
  const { header, baseUrl } = await authorizeNoteboxd(init.interactive ?? true);
  const res = await fetch(`${baseUrl}${path}`, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: header,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });

  const json = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!res.ok) {
    throw new NoteboxdApiError(json.error || `Request failed (${res.status})`, res.status, json.code);
  }
  return json;
}

export async function getMe(interactive = true): Promise<ExtensionMe> {
  return apiRequest<ExtensionMe>('/api/extension/me', { interactive });
}

export async function searchFragrances(
  query: string,
  limit = 15,
): Promise<{ results: FragranceCard[] }> {
  const qs = new URLSearchParams({ q: query, limit: String(limit) });
  return apiRequest<{ results: FragranceCard[] }>(`/api/extension/search?${qs.toString()}`);
}

export async function listSavedFragrances(
  target: 'cabinet' | 'wishlist',
  status?: CabinetStatus,
  limit = 50,
): Promise<{ target: string; data: SavedEntryRow[] }> {
  const qs = new URLSearchParams({ target, limit: String(limit) });
  if (status) qs.set('status', status);
  return apiRequest<{ target: string; data: SavedEntryRow[] }>(`/api/extension/save?${qs.toString()}`);
}

export async function saveFragrance(
  payload:
    | { target: 'cabinet'; fragranceId: string; status: CabinetStatus; notes?: string }
    | { target: 'wishlist'; fragranceId: string }
    | { target: 'like'; fragranceId: string }
    | { target: 'collection'; fragranceId: string; collectionId?: string; createCollectionTitle?: string },
): Promise<{ ok: boolean; fragranceId: string; viewerState: ViewerState | null }> {
  return apiRequest('/api/extension/save', { method: 'POST', body: payload });
}

export async function removeFragrance(payload: {
  target: 'cabinet' | 'wishlist' | 'like' | 'collection';
  fragranceId: string;
  collectionId?: string;
}): Promise<{ ok: boolean; fragranceId: string; viewerState: ViewerState | null }> {
  return apiRequest('/api/extension/save', { method: 'DELETE', body: payload });
}

export async function getWearingToday(interactive = true): Promise<WearingResponse> {
  return apiRequest<WearingResponse>('/api/extension/wearing', { interactive });
}

export async function logWearing(payload: {
  fragranceId: string;
  note?: string;
}): Promise<{ data: { id: string } }> {
  return apiRequest('/api/extension/wearing', { method: 'POST', body: payload });
}
