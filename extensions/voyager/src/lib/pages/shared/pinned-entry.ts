import { Icon, type Image } from "@raycast/api";
import type { EntryRowData } from "$lib/components/entry";
import { homeDirectory } from "$lib/voyager/bridge";
import type { CatalogItem } from "$lib/voyager/protocol";

/** Folders without a custom icon fall back to the Finder icon of their path. Home and chat tabs have no path. */
function pinnedIcon(item: CatalogItem): Image.ImageLike | undefined {
  switch (item.kind) {
    case "collection":
      return "voycollFileIcon.png";
    case "home":
      return { fileIcon: homeDirectory() };
    case "chat":
      return Icon.SpeechBubble;
    default:
      return undefined;
  }
}

export function pinnedEntry(item: CatalogItem): EntryRowData {
  return {
    id: `pinned:${item.targetToken}`,
    name: item.title,
    kind: "folder",
    path: item.path,
    icon: pinnedIcon(item),
    locationName: item.locationName,
  };
}
