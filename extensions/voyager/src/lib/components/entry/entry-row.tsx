import { Icon, List } from "@raycast/api";
import { pathToFileURL } from "node:url";
import type { ReactNode } from "react";
import { formatFileSize } from "$lib/utils";
import { homeDirectory } from "$lib/voyager/bridge";
import { trashLocation } from "$lib/voyager/browse";
import { tagColor } from "$lib/voyager/tag-colors";
import { gridThumbnailPixels, THUMBNAIL_PIXELS, useItemThumbnail } from "$lib/voyager/thumbnails";
import { useEntryListComponents, useEntryViewMode } from "./entry-list";
import type { EntryRowData, EntryRowProps } from "./types";
import type { ExtensionPreferences } from "$lib/preferences";

const systemTrashIcon = pathToFileURL(
  "/System/Library/CoreServices/CoreTypes.bundle/Contents/Resources/TrashIcon.icns",
).href;

/** Renders as either List.Item or Grid.Item depending on the view. */
type AnyItemComponent = (props: {
  id?: string;
  title: string;
  icon?: unknown;
  content?: unknown;
  keywords?: string[];
  accessories?: List.Item.Accessory[];
  actions?: ReactNode;
}) => ReactNode;

export const EntryRow = ({ entry, actions, viewMode, prefs }: EntryRowProps) => {
  const resolvedView = useEntryViewMode(viewMode);
  const { container } = useEntryListComponents();
  const isGrid = resolvedView === "grid";
  const isFolder = entry.kind === "folder";
  const isTrashRoot = isFolder && entry.path !== undefined && trashLocation(entry.path, homeDirectory()) === "root";
  const icon = entry.icon ?? (isTrashRoot ? systemTrashIcon : undefined);
  const thumbnail = useItemThumbnail(
    icon || (!isGrid && isFolder) ? undefined : entry.path,
    isGrid ? gridThumbnailPixels(prefs?.gridColumns ?? 6) : THUMBNAIL_PIXELS.list,
    { compact: isGrid, iconOnly: isFolder },
  );
  const image = icon ?? thumbnail;
  const Item = (isGrid ? (container as unknown as { Item: AnyItemComponent }).Item : List.Item) as AnyItemComponent;
  if (!isGrid) {
    return (
      <List.Item
        id={entry.id}
        title={entry.name}
        icon={image ?? (entry.path ? { fileIcon: entry.path } : undefined)}
        keywords={entry.locationName ? [entry.locationName] : undefined}
        accessories={createAccessories(entry, prefs)}
        actions={actions}
      />
    );
  }
  return (
    <Item
      id={entry.id}
      title={entry.name}
      content={image ?? { color: "transparent" }}
      keywords={entry.locationName ? [entry.locationName] : undefined}
      actions={actions}
    />
  );
};

const createAccessories = (entry: EntryRowData, prefs?: ExtensionPreferences): List.Item.Accessory[] => {
  const accessories: List.Item.Accessory[] = [];
  if (prefs?.showTags !== false) {
    for (const tag of entry.tags ?? []) {
      accessories.push({ tag: { value: tag.name, color: tagColor(tag.colorCode) } });
    }
  }
  if (entry.locationName) {
    accessories.push({ text: entry.locationName });
  }
  if (entry.isHidden) {
    accessories.push({ icon: Icon.EyeDisabled, tooltip: "Hidden" });
  }
  if (prefs?.showSize !== false) {
    const size = entry.kind === "folder" ? undefined : formatFileSize(entry.size);
    if (size) {
      accessories.push({ text: size, tooltip: `Size: ${size}` });
    }
  }
  if (prefs?.showModified !== false && entry.modifiedAt) {
    accessories.push({ date: entry.modifiedAt, tooltip: `Modified: ${entry.modifiedAt.toLocaleString()}` });
  }
  return accessories;
};
