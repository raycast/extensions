import { Color, List } from "@raycast/api";
import {
  abbreviatePath,
  formatBytes,
  formatFileKind,
  formatTimestamp,
  parentDir,
} from "../lib/format";
import { SearchResultItem } from "../lib/protocol";

interface FileDetailMetadataProps {
  item: SearchResultItem;
}

export function FileDetailMetadata({ item }: FileDetailMetadataProps) {
  const folder = abbreviatePath(parentDir(item.path));

  return (
    <List.Item.Detail
      metadata={
        <List.Item.Detail.Metadata>
          <List.Item.Detail.Metadata.Label title="Name" text={item.name} />
          {item.displayName ? (
            <List.Item.Detail.Metadata.Label
              title="Localized Name"
              text={item.displayName}
            />
          ) : null}
          <List.Item.Detail.Metadata.Label
            title="Path"
            text={abbreviatePath(item.path)}
          />
          <List.Item.Detail.Metadata.Label title="Folder" text={folder} />
          <List.Item.Detail.Metadata.Separator />
          <List.Item.Detail.Metadata.Label
            title="Kind"
            text={formatFileKind(item)}
          />
          <List.Item.Detail.Metadata.Label
            title="Size"
            text={item.isDir ? "Folder" : formatBytes(item.size)}
          />
          <List.Item.Detail.Metadata.Label
            title="Modified"
            text={formatTimestamp(item.modified)}
          />
          <List.Item.Detail.Metadata.Label
            title="Created"
            text={formatTimestamp(item.createdAt)}
          />
          <List.Item.Detail.Metadata.TagList title="Status">
            <List.Item.Detail.Metadata.TagList.Item
              text={item.isOffline ? "Offline Cache" : "Online"}
              color={item.isOffline ? Color.Orange : Color.Green}
            />
          </List.Item.Detail.Metadata.TagList>
        </List.Item.Detail.Metadata>
      }
    />
  );
}
