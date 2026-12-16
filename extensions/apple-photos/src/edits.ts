import { useSyncExternalStore } from "react";

import type { Asset } from "./api/model";

/** An album an item was added to from Raycast. */
export type AddedAlbum = { uuid: string; title: string };

/**
 * What was changed from Raycast since the library was read: the list and the details apply it to
 * what they read, so every view shows it at once (Photos writes its database a moment later).
 */
export type Edit = { favorite?: boolean; albums?: AddedAlbum[] };

const NONE: Edit = {};
/** Replaced, never changed, so a view sees a new value only when something changed. */
let edits: ReadonlyMap<string, Edit> = new Map();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function publish(next: ReadonlyMap<string, Edit>) {
  edits = next;
  listeners.forEach((listener) => listener());
}

const change = (uuid: string, edit: Edit) => publish(new Map(edits).set(uuid, { ...edits.get(uuid), ...edit }));

/** Every item's changes, for a list. */
export const useEdits = () => useSyncExternalStore(subscribe, () => edits);

/** One item's changes; the same object until it changes again. */
export const useEdit = (uuid: string): Edit => useSyncExternalStore(subscribe, () => edits.get(uuid) ?? NONE);

/** The item as it is now: a favorite or not as last set from Raycast; the same object when that changes nothing. */
export function withEdit(asset: Asset, edit: Edit | undefined): Asset {
  const favorite = edit?.favorite;
  return favorite === undefined || favorite === asset.favorite ? asset : { ...asset, favorite };
}

export const recordFavorite = (uuid: string, favorite: boolean) => change(uuid, { favorite });

export function recordAlbum(uuid: string, album: AddedAlbum) {
  const albums = edits.get(uuid)?.albums ?? [];
  if (!albums.some((known) => known.uuid === album.uuid)) change(uuid, { albums: [...albums, album] });
}

/** Forgets them all once the library is read again, which then says the same. */
export function forgetEdits() {
  if (edits.size > 0) publish(new Map());
}
