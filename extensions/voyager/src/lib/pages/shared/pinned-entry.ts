import type { EntryRowData } from "$lib/components/entry";
import type { CatalogItem } from "$lib/voyager/protocol";

export function pinnedEntry(item: CatalogItem): EntryRowData {
  return {
    id: `pinned:${item.targetToken}`,
    name: item.title,
    kind: "folder",
    path: item.path,
    icon: item.kind === "collection" ? "voycollFileIcon.png" : undefined,
    locationName: item.locationName,
  };
}
