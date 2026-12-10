import type { ListMediaData } from "@publishq/sdk";

export const ALL_MEDIA = "all";

export type MediaFilter = typeof ALL_MEDIA | `type:${"IMAGE" | "VIDEO"}` | `folder:${string}`;

/** Folders are listed with their subfolders, the way the web media library shows them. */
export function mediaFilterQuery(filter: MediaFilter): NonNullable<ListMediaData["query"]> {
  if (filter.startsWith("type:")) {
    return { mediaTypes: [filter.slice("type:".length) as "IMAGE" | "VIDEO"] };
  }
  if (filter.startsWith("folder:")) {
    return { folderPath: filter.slice("folder:".length), includeSubfolders: true };
  }
  return {};
}
