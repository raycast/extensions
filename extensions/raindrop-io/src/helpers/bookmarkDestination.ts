import type { CollectionItem, CreateBookmarksResponse } from "../types";

export function bookmarkDestination(collections: CollectionItem[], remembered?: string, explicit?: string) {
  if (explicit !== undefined) return explicit;
  return remembered && Number(remembered) > 0 && collections.some(({ value }) => String(value) === remembered)
    ? remembered
    : "-1";
}

export async function savedDestination(response: Response, selected?: string) {
  if (!response.ok) throw new Error(response.statusText);
  const data = (await response.json()) as CreateBookmarksResponse;
  if (!data.result) throw new Error("Could not save bookmark");
  const id = data.items?.[0]?.collection?.$id?.toString() ?? selected;
  return id === "-1" || Number(id) > 0 ? id : undefined;
}
